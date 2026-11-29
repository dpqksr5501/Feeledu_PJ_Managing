import { test, expect } from "vitest";
import { randomUUID, createHash } from "node:crypto";
import { fixture } from "./helpers.ts";
import { openDb } from "../server/db.ts";
import {
  exportSnapshot,
  importSnapshotIntoEmptyDatabase,
} from "../server/snapshot.ts";
import { calendarPeriod, relativePeriodLabel } from "../shared/time.ts";
import { toShiftInstant } from "../src/admin/shift-form-time.ts";

test("relative week and month labels follow the selected period across year and leap-day boundaries", () => {
  const today = "2027-01-01";
  expect(relativePeriodLabel("2026-12-28", "week", 1, today)).toBe("이번 주");
  expect(relativePeriodLabel("2027-01-03", "week", 0, today)).toBe("다음 주");
  expect(relativePeriodLabel("2026-12-22", "week", 1, today)).toBe("지난주");
  expect(relativePeriodLabel("2026-12-14", "week", 1, today)).toBe("2주 전");
  expect(relativePeriodLabel("2027-01-11", "week", 1, today)).toBe("2주 후");
  expect(relativePeriodLabel("2026-12-31", "month", 1, today)).toBe("지난달");
  expect(relativePeriodLabel("2028-02-29", "month", 0, "2028-01-31")).toBe(
    "다음 달",
  );
  expect(relativePeriodLabel("2028-02-29", "month", 1, today)).toBe(
    "13개월 후",
  );
});

test("review evidence survives correction and restore; stale and concurrent approvals cannot close a different shift", async () => {
  const f = await fixture(),
    dest = openDb(":memory:"),
    old = openDb(":memory:");
  try {
    const id = await f.employee(),
      device = await f.device();
    const now = Date.now(),
      start = new Date(now - 25 * 3600000).toISOString(),
      at = new Date(now - 5000).toISOString();
    const shift = await f.request("/admin/records", {
      employee_id: id,
      started_at: start,
      ended_at: null,
      break_minutes: 0,
      note: "",
      reason: "야간 확인",
    });
    const event = {
      id: randomUUID(),
      employee_id: id,
      action: "out",
      captured_at: at,
      expected_shift_id: shift.data.id,
      offline: false,
    };
    const send = () => f.request("/kiosk/events", event, "POST", "", device);
    expect((await send()).data.status).toBe("pending");
    const detail = () => f.request("/admin/reviews/" + event.id);
    const first = (await detail()).data;
    expect(first.evidence).toMatchObject({
      reason_code: "over_24h",
      shift_start: start,
    });
    expect(first.blocked).toContain("24시간");
    expect(first.event).not.toHaveProperty("fingerprint");
    expect(
      (
        await f.request(
          "/admin/reviews/" + event.id,
          undefined,
          "GET",
          "",
          device,
        )
      ).status,
    ).toBe(401);
    const note = {
      ...first.open,
      started_at: new Date(now - 3600000).toISOString(),
      reason: "실제 출근 확인",
      review_id: event.id,
    };
    expect(
      (await f.request("/admin/records/" + shift.data.id, note, "PATCH"))
        .status,
    ).toBe(200);
    const second = (await detail()).data;
    expect(second.blocked).toBeNull();
    expect(second.evidence).toEqual(first.evidence);
    const approve = (version: string) =>
      f.request("/admin/reviews/" + event.id, {
        approve: true,
        reason: "직원 확인",
        version,
      });
    expect((await approve(first.version)).status).toBe(409);
    expect(
      (await Promise.all([approve(second.version), approve(second.version)]))
        .map((r) => r.status)
        .sort(),
    ).toEqual([200, 409]);
    expect((await send()).data.status).toBe("accepted");
    expect(
      f.db.prepare("SELECT ended_at FROM shifts WHERE id=?").get(shift.data.id)
        ?.ended_at,
    ).toBe(at);
    const snapshot = exportSnapshot(f.db);
    expect(
      importSnapshotIntoEmptyDatabase(dest, snapshot).review_evidence,
    ).toBe(1);
    const legacy = structuredClone(snapshot);
    legacy.schema = 6;
    delete legacy.tables.review_evidence;
    legacy.checksum = createHash("sha256")
      .update(JSON.stringify(legacy.tables))
      .digest("hex");
    expect(importSnapshotIntoEmptyDatabase(old, legacy).review_evidence).toBe(
      0,
    );
  } finally {
    dest.close();
    old.close();
    await f.close();
  }
});
test("employee calendar uses Seoul day boundaries, excludes others, distinguishes a pending punch and paginates across months", async () => {
  const f = await fixture();
  try {
    const id = await f.employee(),
      other = await f.employee("다른 사람", "0013");
    await f.shift(id, "2024-02-29T23:00:00+09:00", "2024-03-01T02:00:00+09:00");
    await f.shift(
      other,
      "2024-02-29T12:00:00+09:00",
      "2024-02-29T20:00:00+09:00",
    );
    const events = Array.from({ length: 22 }, (_, i) => ({
      id: randomUUID(),
      employee_id: id,
      action: "in",
      captured_at: new Date(
        Date.parse("2024-02-29T09:00:00+09:00") + i * 1000,
      ).toISOString(),
    }));
    await f.request("/admin/recover-events", { events });
    const page = (await f.request("/admin/reviews?page=1")).data;
    expect(page).toMatchObject({
      total: 22,
      offset: 20,
      oldest: events[0].captured_at,
    });
    expect(page.items).toHaveLength(2);
    const restored = openDb(":memory:");
    try {
      importSnapshotIntoEmptyDatabase(restored, exportSnapshot(f.db));
      expect(
        restored.prepare("SELECT pending FROM review_totals").get()?.pending,
      ).toBe(22);
    } finally {
      restored.close();
    }
    const prior = (await f.request("/admin/reviews/" + events[21].id)).data
      .prior;
    expect(prior.id).toBe(events[0].id);
    const path =
      "/admin/employees/" + id + "/attendance?mode=month&date=2024-02-29";
    const month = (await f.request(path)).data.person;
    expect(month.days).toHaveLength(29);
    expect(month).not.toHaveProperty("weeklyEligible");
    expect(month.days[28]).toMatchObject({
      completedSeconds: 3600,
      pendingCount: 22,
    });
    expect(month.completedSeconds).toBe(3600);
    expect((await f.request(path, undefined, "GET", "")).status).toBe(401);
    const rows = (
      await f.request(
        "/admin/records?from=2024-03-01&to=2024-03-01&employee=" + id,
      )
    ).data;
    expect(rows.map((s: { employee_id: string }) => s.employee_id)).toEqual([
      id,
    ]);
    expect((await f.request("/admin/reviews?page=-1")).status).toBe(400);
  } finally {
    await f.close();
  }
});
test("typed times retain original precision, reject invalid clock times and honor configured week boundaries", () => {
  expect(toShiftInstant("2024-02-29T930")).toBe("2024-02-29T00:30:00.000Z");
  expect(
    toShiftInstant("2024-02-29T09:30:33", "2024-02-29T00:30:33.875Z"),
  ).toBe("2024-02-29T00:30:33.875Z");
  for (const raw of ["24:00", "25:99", "1269", "9:3"])
    expect(toShiftInstant("2024-02-29T" + raw)).toBeNull();
  expect(calendarPeriod("2026-01-01", "week", 0)).toEqual({
    from: "2025-12-28",
    to: "2026-01-03",
  });
});

test("correcting and approving a matching punch is atomic, including rollback for a mismatched time", async () => {
  const f = await fixture();
  try {
    const employee_id = await f.employee(),
      captured_at = "2026-10-02T13:01:02.456Z";
    const input = await f.request("/admin/records", {
      employee_id,
      started_at: "2026-10-01T10:00:00.000Z",
      ended_at: null,
      break_minutes: 0,
      note: "",
      reason: "원본 등록",
    });
    const event = {
      id: randomUUID(),
      employee_id,
      action: "out",
      captured_at,
      expected_shift_id: input.data.id,
    };
    await f.request("/admin/recover-events", { events: [event] });
    const detail = (await f.request("/admin/reviews/" + event.id)).data;
    const patch = {
      ...detail.open,
      started_at: "2026-10-02T07:00:00.000Z",
      ended_at: captured_at,
      review_id: event.id,
      approve_review: true,
      reason: "출근 시각과 퇴근 요청 대조",
    };
    const edit = (body: unknown) =>
      f.request("/admin/records/" + input.data.id, body, "PATCH");
    expect(
      (await edit({ ...patch, ended_at: "2026-10-02T13:00:00.000Z" })).status,
    ).toBe(409);
    expect((await f.request("/admin/reviews/" + event.id)).data.version).toBe(
      detail.version,
    );
    expect((await edit(patch)).status).toBe(200);
    expect((await edit(patch)).status).toBe(409);
    expect(
      f.db
        .prepare("SELECT status,shift_id FROM clock_events WHERE id=?")
        .get(event.id),
    ).toEqual({ status: "accepted", shift_id: input.data.id });
  } finally {
    await f.close();
  }
});
