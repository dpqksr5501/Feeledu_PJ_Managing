import { test, expect } from "@playwright/test";
import { mkdirSync, readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";

test("operator administration, paired tablet, offline reload and manager access", async ({
  browser,
}) => {
  test.setTimeout(105000);
  mkdirSync(".tmp", { recursive: true });
  const errors: string[] = [];
  const adminContext = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
  });
  const admin = await adminContext.newPage();
  const dataReads: string[] = [];
  admin.on("request", (request) => {
    const path = new URL(request.url()).pathname;
    if (
      request.method() === "GET" &&
      /^\/api\/admin\/(settings|employees|records|reviews|payroll|holidays|adjustments|accounts|devices|audit|settlements|attendance-week)$/.test(
        path,
      )
    )
      dataReads.push(path);
  });
  admin.on("pageerror", (error) => errors.push(error.message));
  await admin.goto("/");
  await admin.getByLabel("초기 설정 코드").fill("test-only-setup-token");
  await admin.getByLabel("개발자 이름").fill("테스트 운영자");
  const initialUsername = admin.getByLabel("아이디", { exact: true });
  await initialUsername.fill("qa owner");
  expect(
    await initialUsername.evaluate(
      (input: HTMLInputElement) => input.validity.patternMismatch,
    ),
  ).toBe(true);
  await initialUsername.fill("qa-owner");
  const initialPassword = admin.getByLabel("비밀번호", { exact: true });
  await initialPassword.fill("abcdefghij");
  expect(
    await initialPassword.evaluate(
      (field: HTMLInputElement) => field.validity.patternMismatch,
    ),
  ).toBe(true);
  await admin.getByLabel("비밀번호", { exact: true }).fill("Qa_owner1!");
  const initialWeek = admin.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === "/api/admin/attendance-week",
  );
  await admin.getByRole("button", { name: "개발자 계정 만들기" }).click();
  await expect(
    admin.getByRole("heading", { name: "대시보드", exact: true }),
  ).toBeVisible();
  await initialWeek;
  await expect(admin.locator(".brand")).toHaveCSS(
    "background-color",
    "rgba(0, 0, 0, 0)",
  );
  expect(dataReads).toEqual([
    "/api/admin/settings",
    "/api/admin/attendance-week",
  ]);
  await admin.getByRole("button", { name: "직원·시급", exact: true }).click();
  await admin.getByRole("button", { name: "직원 등록", exact: true }).click();
  let dialog = admin.getByRole("dialog");
  await dialog.getByLabel("이름", { exact: true }).fill("김조교");
  await dialog.getByLabel("휴대전화 뒷자리").fill("0012");
  await dialog.getByLabel("기본 시급 (원)").fill("12000");
  await dialog.getByLabel("최초 시급 적용 월").fill("2026-01");
  await dialog.getByRole("button", { name: "저장하기" }).click();
  await expect(dialog).not.toBeVisible();
  await expect(admin.getByText("0012", { exact: true })).toBeVisible();
  const staffReads = dataReads.filter(
    (path) => path === "/api/admin/employees",
  ).length;
  await admin.getByRole("button", { name: "대시보드", exact: true }).click();
  await admin.getByRole("button", { name: "직원·시급", exact: true }).click();
  await expect(admin.getByText("0012", { exact: true })).toBeVisible();
  expect(
    dataReads.filter((path) => path === "/api/admin/employees").length,
  ).toBe(staffReads);
  await admin.getByRole("button", { name: "정보 수정", exact: true }).click();
  dialog = admin.getByRole("dialog");
  await dialog.getByLabel("메모").fill("데스크 조교");
  await dialog.getByRole("button", { name: "저장하기" }).click();
  await expect(dialog).not.toBeVisible();
  await expect(admin.getByText("데스크 조교", { exact: true })).toBeVisible();
  await admin.getByRole("button", { name: "월 시급", exact: true }).click();
  dialog = admin.getByRole("dialog");
  await expect(dialog.getByText("최초 등록", { exact: true })).toBeVisible();
  await dialog.getByRole("button", { name: "닫기" }).click();
  // A stale holiday cache must cause one reconciliation, never a request loop.
  let calendarReads = 0,
    holidayReads = 0;
  await admin.route("**/api/admin/holiday-calendar", async (route) => {
    calendarReads++;
    const response = await route.fetch();
    const body = await response.json();
    body.years = [
      {
        year: 2026,
        count: 1,
        fingerprint: "qa-calendar-version",
        synced_at: null,
        attempted_at: null,
        checked_at: null,
        error: "",
        pending: null,
      },
    ];
    await route.fulfill({ response, json: body });
  });
  await admin.route("**/api/admin/holidays", async (route) => {
    holidayReads++;
    await new Promise((resolve) => setTimeout(resolve, 150));
    await route.continue();
  });
  await admin.getByRole("button", { name: "설정", exact: true }).click();
  await expect.poll(() => calendarReads).toBe(2);
  await expect.poll(() => holidayReads).toBe(2);
  await expect(admin.getByText("인증키 미등록", { exact: true })).toBeVisible();
  expect(calendarReads).toBe(2);
  await admin.unrouteAll({ behavior: "wait" });
  await expect(admin.getByText("인증키 미등록", { exact: true })).toBeVisible();
  await expect(
    admin.getByRole("button", { name: "공휴일 동기화", exact: true }),
  ).toBeDisabled();
  await expect(admin.getByLabel("공휴일 조회 연도")).toHaveValue(
    String(new Date(Date.now() + 9 * 3600000).getUTCFullYear()),
  );
  await admin.getByLabel("위 산식과 적용 조건을 확인했습니다.").check();
  await admin.getByRole("button", { name: "계산 기준 저장" }).click();
  await expect(admin.getByText("확인 완료", { exact: true })).toBeVisible();
  await admin.getByRole("button", { name: "관리자 추가" }).click();
  dialog = admin.getByRole("dialog");
  await dialog.getByLabel("이름", { exact: true }).fill("테스트 부장님");
  await dialog.getByLabel("아이디").fill("qa-manager");
  await dialog
    .getByLabel("비밀번호", { exact: true })
    .fill("qa-manager-password-123");
  await dialog.getByLabel("내 현재 비밀번호").fill("Qa_owner1!");
  await dialog.getByRole("button", { name: "저장하기" }).click();
  await expect(dialog).not.toBeVisible();
  await expect(admin.getByText("qa-manager", { exact: true })).toBeVisible();
  await admin.getByLabel("태블릿 이름").fill("데스크 태블릿");
  await admin
    .getByLabel("내 현재 비밀번호", { exact: true })
    .fill("Qa_owner1!");
  await admin.getByRole("button", { name: "연결 코드 발급" }).click();
  const code = (
    await admin.locator(".pairing-code strong").innerText()
  ).replaceAll(" ", "");
  const kioskContext = await browser.newContext({
    viewport: { width: 1280, height: 800 },
    hasTouch: true,
    isMobile: true,
    serviceWorkers: "allow",
  });
  const kiosk = await kioskContext.newPage();
  kiosk.on("pageerror", (error) => errors.push(error.message));
  await kiosk.goto("/kiosk");
  await kiosk.getByLabel("태블릿 연결 코드").fill(code);
  await kiosk.getByRole("button", { name: "연결" }).click();
  await expect(
    kiosk.getByRole("heading", { name: "휴대전화 뒷자리" }),
  ).toBeVisible();
  async function selectPerson() {
    for (const digit of "0012")
      await kiosk.getByRole("button", { name: digit, exact: true }).click();
    await kiosk.getByRole("button", { name: "김조교" }).click();
  }
  await expect
    .poll(async () =>
      (await adminContext.request.get("/api/admin/devices"))
        .json()
        .then((d) => d.length),
    )
    .toBe(1);
  await expect
    .poll(async () =>
      kiosk.evaluate(() => navigator.serviceWorker.controller !== null),
    )
    .toBe(true);
  await selectPerson();
  const orphanId = randomUUID();
  let orphanAttempts = 0;
  const burstIds = new Set<string>();
  const trackClock = (request: import("@playwright/test").Request) => {
    if (request.url().endsWith("/api/kiosk/events")) {
      if (request.postDataJSON().id === orphanId) orphanAttempts++;
      else burstIds.add(request.postDataJSON().id);
    }
  };
  kiosk.on("request", trackClock);
  await kiosk.evaluate(
    async ({ id, employeeId }) => {
      const db = await new Promise<IDBDatabase>((resolve) => {
        const req = indexedDB.open("feeledu-kiosk-v1", 1);
        req.onsuccess = () => resolve(req.result);
      });
      const tx = db.transaction(["queue", "meta"], "readwrite");
      const sequence = await new Promise<number>((resolve) => {
        const req = tx.objectStore("meta").get("sequence");
        req.onsuccess = () => resolve(Number(req.result || 0) + 1);
      });
      tx.objectStore("queue").put({
        id,
        employee_id: employeeId,
        action: "in",
        captured_at: new Date().toISOString(),
        offline: false,
        seq: sequence,
      });
      tx.objectStore("meta").put(sequence, "sequence");
      await new Promise<void>((resolve) => {
        tx.oncomplete = () => resolve();
      });
      db.close();
    },
    { id: orphanId, employeeId: randomUUID() },
  );
  await kiosk
    .getByRole("button", { name: "출근" })
    .evaluate((button: HTMLButtonElement) => {
      for (let i = 0; i < 20; i++) button.click();
    });
  await expect(kiosk.getByText("출근 완료", { exact: true })).toBeVisible();
  expect(burstIds.size).toBe(1);
  expect(orphanAttempts).toBe(1);
  await expect(kiosk.getByText("전송 대기 1건", { exact: true })).toBeVisible();
  await kiosk.getByRole("button", { name: "다시 전송", exact: true }).click();
  expect(orphanAttempts).toBe(1);
  await kiosk.evaluate(async (id) => {
    const db = await new Promise<IDBDatabase>((resolve) => {
      const req = indexedDB.open("feeledu-kiosk-v1", 1);
      req.onsuccess = () => resolve(req.result);
    });
    const tx = db.transaction("queue", "readwrite");
    // Test fixture cleanup, after proving the application kept the orphan intact.
    const read = tx.objectStore("queue").get(id);
    await new Promise<void>((resolve, reject) => {
      read.onsuccess = () => {
        if (!read.result?.retry_after)
          reject(Error("Orphan was not preserved/deferred"));
        else {
          tx.objectStore("queue").delete(id);
          resolve();
        }
      };
    });
    await new Promise<void>((resolve) => {
      tx.oncomplete = () => resolve();
    });
    db.close();
  }, orphanId);
  await expect
    .poll(async () => {
      // The fixture cleared IndexedDB outside React. A prior drain may already
      // have observed it and hidden the retry button before the next click.
      await kiosk.evaluate(() => window.dispatchEvent(new Event("online")));
      return kiosk.getByText("전송 대기 0건", { exact: true }).count();
    })
    .toBe(1);
  kiosk.off("request", trackClock);
  await expect(kiosk.getByText("전송 대기 0건", { exact: true })).toBeVisible();
  await selectPerson();
  await kiosk.getByRole("button", { name: "퇴근" }).click();
  await expect(kiosk.getByText("퇴근 완료", { exact: true })).toBeVisible();
  await expect(kiosk.getByText("전송 대기 0건", { exact: true })).toBeVisible();
  await kiosk.screenshot({
    path: ".tmp/qa-kiosk-landscape.png",
    fullPage: true,
  });
  await kiosk.setViewportSize({ width: 800, height: 1280 });
  expect(
    await kiosk.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await kiosk.screenshot({
    path: ".tmp/qa-kiosk-portrait.png",
    fullPage: true,
  });
  await kioskContext.setOffline(true);
  await kiosk.reload();
  await expect(kiosk.getByText("오프라인", { exact: true })).toBeVisible();
  await selectPerson();
  await kiosk.getByRole("button", { name: "출근" }).click();
  await expect(kiosk.getByText("전송 대기 1건", { exact: true })).toBeVisible();
  await kiosk.reload();
  await expect(kiosk.getByText("전송 대기 1건", { exact: true })).toBeVisible();
  await selectPerson();
  await kiosk.getByRole("button", { name: "퇴근" }).click();
  await expect(kiosk.getByText("전송 대기 2건", { exact: true })).toBeVisible();
  const twin = await kioskContext.newPage();
  await twin.goto("/kiosk");
  await expect(twin.getByText("전송 대기 2건", { exact: true })).toBeVisible();
  await kioskContext.setOffline(false);
  await expect(kiosk.getByText("전송 대기 0건", { exact: true })).toBeVisible({
    timeout: 20000,
  });
  await expect(twin.getByText("전송 대기 0건", { exact: true })).toBeVisible({
    timeout: 20000,
  });
  await twin.close();
  await admin.getByRole("button", { name: "근무기록", exact: true }).click();
  const periodNav = admin.getByRole("group", { name: "조회 기간 이동" });
  const periodLabel = periodNav.locator("strong");
  const nextPeriod = periodNav.getByRole("button", { name: "다음 기간" });
  const prevPeriod = periodNav.getByRole("button", { name: "이전 기간" });
  await expect(periodLabel).toHaveText("이번 주");
  const initialFrom = await admin.getByLabel("조회 시작일").inputValue();
  await nextPeriod.click();
  await expect(periodLabel).toHaveText("다음 주");
  await expect(admin.getByLabel("조회 시작일")).not.toHaveValue(initialFrom);
  await nextPeriod.click();
  await expect(periodLabel).toHaveText("2주 후");
  await periodNav.getByRole("button", { name: "이번 주로" }).click();
  await expect(admin.getByLabel("조회 시작일")).toHaveValue(initialFrom);
  await prevPeriod.click();
  await expect(periodLabel).toHaveText("지난주");
  await periodNav.getByRole("button", { name: "이번 주로" }).click();
  await admin.getByRole("button", { name: "월간", exact: true }).click();
  await expect(periodLabel).toHaveText("이번 달");
  await prevPeriod.click();
  await expect(periodLabel).toHaveText("지난달");
  await periodNav.getByRole("button", { name: "이번 달로" }).click();
  await nextPeriod.click();
  await expect(periodLabel).toHaveText("다음 달");
  await admin.setViewportSize({ width: 375, height: 812 });
  await expect(periodLabel).toBeInViewport({ ratio: 1 });
  await expect(admin.getByLabel("조회 종료일")).toBeInViewport({ ratio: 1 });
  await expect(
    periodNav.getByRole("button", { name: "이번 달로" }),
  ).toBeInViewport({ ratio: 1 });
  await admin.screenshot({ path: ".tmp/qa-record-period-mobile.png" });
  await admin.setViewportSize({ width: 1440, height: 1000 });
  await periodNav.getByRole("button", { name: "이번 달로" }).click();
  await admin.getByRole("button", { name: "직접 선택", exact: true }).click();
  await expect(periodNav).toHaveCount(0);
  await admin.getByRole("button", { name: "주간", exact: true }).click();
  await expect(periodLabel).toHaveText("이번 주");
  await admin.getByRole("button", { name: "새로고침", exact: true }).click();
  await expect(admin.locator(".review-row")).toHaveCount(2);
  await admin.locator(".review-panel summary").click();
  await admin
    .locator(".review-row")
    .last()
    .getByRole("button", { name: "확인·승인" })
    .click();
  dialog = admin.getByRole("dialog");
  await expect(dialog.getByText("서버 접수", { exact: true })).toBeVisible();
  await expect(
    dialog.getByRole("button", { name: "기록 승인", exact: true }),
  ).toBeDisabled();
  await dialog.getByRole("button", { name: /앞선 기록 열기/ }).click();
  for (let left = 1; left >= 0; left--) {
    await dialog.getByLabel("확인 사유").fill("기기 시각과 연결 근무 대조");
    await dialog
      .getByRole("button", { name: "기록 승인", exact: true })
      .click();
    await expect(admin.locator(".review-row")).toHaveCount(left);
  }
  await expect(dialog).not.toBeVisible();
  await expect(admin.locator("tbody tr")).toHaveCount(2);
  await admin
    .getByRole("button", { name: "출퇴근 직접 입력", exact: true })
    .click();
  dialog = admin.getByRole("dialog");
  await dialog
    .getByLabel("직원", { exact: true })
    .selectOption({ label: "김조교" });
  await dialog.getByLabel("근무일 (한국 시간)").fill("2026-10-26");
  await dialog.getByLabel("출근 시각 (한국 시간)").fill("0900");
  await dialog.getByLabel("퇴근 시각 (한국 시간)").fill("1400");
  await dialog.getByLabel("등록·정정 사유").fill("이전 근무 누락 등록");
  await dialog.getByRole("button", { name: "저장하기" }).click();
  await expect(dialog).not.toBeVisible();
  await admin.getByRole("button", { name: "급여·수당", exact: true }).click();
  await admin.getByLabel("조회 시작일").fill("2026-10-26");
  await admin.getByLabel("조회 종료일").fill("2026-11-01");
  await expect(admin.locator(".payroll-summary strong")).toHaveText("60,000원");
  await admin.getByRole("button", { name: "수당 추가", exact: true }).click();
  dialog = admin.getByRole("dialog");
  await dialog
    .getByLabel("직원", { exact: true })
    .selectOption({ label: "김조교" });
  await dialog.getByLabel("수당·조정액 (원)").fill("10000");
  await dialog.getByLabel("항목 및 사유").fill("시험기간 추가 업무");
  await dialog.getByRole("button", { name: "저장하기" }).click();
  await expect(dialog).not.toBeVisible();
  await expect(admin.locator(".payroll-summary strong")).toHaveText("70,000원");
  await admin.getByRole("button", { name: "정산 확정", exact: true }).click();
  dialog = admin.getByRole("dialog");
  await dialog.getByLabel("확정 사유").fill("최초 정산 검토 완료");
  await dialog.getByRole("button", { name: "정산 확정", exact: true }).click();
  await expect(dialog).not.toBeVisible();
  await expect(
    admin.getByText("확정본 v1 보존 중", { exact: true }),
  ).toBeVisible();
  await admin.getByRole("button", { name: "직원·시급", exact: true }).click();
  await admin.getByRole("button", { name: "월 시급", exact: true }).click();
  dialog = admin.getByRole("dialog");
  await dialog.getByLabel("적용 월").fill("2026-10");
  await dialog.getByLabel("월 시급 (원)").fill("13000");
  await dialog.getByLabel("변경 사유").fill("지난주 시급 인상 소급");
  await dialog.getByRole("button", { name: "저장하기" }).click();
  await expect(dialog).not.toBeVisible();
  await admin.getByRole("button", { name: "급여·수당", exact: true }).click();
  await expect(admin.locator(".payroll-summary strong")).toHaveText("75,000원");
  await expect(
    admin.getByText("재계산 차액 5,000원", { exact: true }),
  ).toBeVisible();
  await admin.getByRole("button", { name: "정산 확정", exact: true }).click();
  dialog = admin.getByRole("dialog");
  await dialog.getByLabel("확정 사유").fill("시급 인상 차액 정산");
  await dialog
    .getByRole("button", { name: "차액 정산 확정", exact: true })
    .click();
  await expect(dialog).not.toBeVisible();
  await expect(
    admin.getByText("확정본 v2 보존 중", { exact: true }),
  ).toBeVisible();
  await admin
    .getByRole("button", { name: "확정본", exact: true })
    .last()
    .click();
  dialog = admin.getByRole("dialog");
  await expect(dialog.getByText(/확정 합계 70,000원/)).toBeVisible();
  await dialog.getByRole("button", { name: "닫기" }).click();
  const downloading = admin.waitForEvent("download");
  await admin.getByRole("button", { name: "CSV 내보내기" }).click();
  expect((await downloading).suggestedFilename()).toContain(
    "2026-10-26-2026-11-01",
  );
  await admin.evaluate(() => scrollTo(0, 0));
  await admin.screenshot({ path: ".tmp/qa-payroll.png", fullPage: true });
  await admin.getByRole("button", { name: "대시보드", exact: true }).click();
  await admin.screenshot({ path: ".tmp/qa-admin.png", fullPage: true });
  const managerContext = await browser.newContext();
  const manager = await managerContext.newPage();
  await manager.goto("/");
  await manager.getByLabel("아이디", { exact: true }).fill("qa-manager");
  await manager
    .getByLabel("비밀번호", { exact: true })
    .fill("qa-manager-password-123");
  await manager.getByRole("button", { name: "로그인", exact: true }).click();
  await manager.getByRole("button", { name: "설정", exact: true }).click();
  await expect(
    manager.getByRole("heading", { name: "학원 공통 계산 기준" }),
  ).toBeVisible();
  await expect(
    manager.getByRole("button", { name: "관리자 추가" }),
  ).toHaveCount(0);
  expect(
    (await managerContext.request.get("/api/admin/accounts")).status(),
  ).toBe(403);
  // The server commits the event, but its response never reaches the tablet.
  const today = new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);
  const recordsUrl = `/api/admin/records?from=${today}&to=${today}`;
  const countBefore = (
    await (await adminContext.request.get(recordsUrl)).json()
  ).length;
  await kiosk.route(
    "**/api/kiosk/events",
    async (route) => {
      const committed = await route.fetch();
      expect(committed.status()).toBe(200);
      await route.abort("connectionreset");
    },
    { times: 1 },
  );
  // A rate-limit response must preserve the queued ID and block online-event storms.
  await kiosk.route(
    "**/api/kiosk/events",
    async (route) => {
      const committed = await route.fetch();
      expect(committed.status()).toBe(200);
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: "{}",
      });
    },
    { times: 1 },
  );
  await kiosk.route(
    "**/api/kiosk/events",
    (route) =>
      route.fulfill({
        status: 429,
        contentType: "application/json",
        headers: { "Retry-After": "120" },
        body: JSON.stringify({ error: "잠시 후 다시 시도해 주세요." }),
      }),
    { times: 1 },
  );
  let attempted = 0;
  const countAttempt = (request: import("@playwright/test").Request) => {
    if (request.url().endsWith("/api/kiosk/events")) attempted++;
  };
  kiosk.on("request", countAttempt);
  await selectPerson();
  await kiosk.getByRole("button", { name: "출근" }).click();
  await expect(kiosk.getByText("전송 대기 1건", { exact: true })).toBeVisible();
  await expect(
    kiosk.getByText("잠시 후 다시 시도해 주세요.", { exact: true }),
  ).toBeVisible();
  await kiosk.evaluate(() => {
    for (let i = 0; i < 30; i++) window.dispatchEvent(new Event("online"));
  });
  expect(attempted).toBe(1);
  kiosk.off("request", countAttempt);
  await kiosk.reload();
  await expect(kiosk.getByText("오프라인", { exact: true })).toBeVisible();
  await expect(kiosk.getByText("전송 대기 1건", { exact: true })).toBeVisible();
  expect(
    (await (await adminContext.request.get(recordsUrl)).json()).length,
  ).toBe(countBefore + 1);
  await kiosk.reload();
  await expect(kiosk.getByText("오프라인", { exact: true })).toBeVisible();
  await expect
    .poll(
      async () =>
        (await (await adminContext.request.get(recordsUrl)).json()).length,
    )
    .toBe(countBefore + 1);
  await kiosk.reload();
  await expect(kiosk.getByText("전송 대기 0건", { exact: true })).toBeVisible();
  expect(
    (await (await adminContext.request.get(recordsUrl)).json()).length,
  ).toBe(countBefore + 1);
  expect(
    await (await adminContext.request.get("/api/admin/reviews")).json(),
  ).toHaveLength(0);
  await selectPerson();
  await kiosk.getByRole("button", { name: "퇴근" }).click();
  await expect(kiosk.getByText("퇴근 완료", { exact: true })).toBeVisible();
  await expect(kiosk.getByText("전송 대기 0건", { exact: true })).toBeVisible();
  expect(
    (await (await adminContext.request.get(recordsUrl)).json()).filter(
      (record: { ended_at: string | null }) => !record.ended_at,
    ),
  ).toHaveLength(0);
  const cachedUrls = await kiosk.evaluate(async () => {
    const urls: string[] = [];
    for (const key of await caches.keys())
      for (const request of await (await caches.open(key)).keys())
        urls.push(request.url);
    return urls;
  });
  expect(cachedUrls.length).toBeGreaterThan(0);
  expect(
    cachedUrls.some((url) => new URL(url).pathname.startsWith("/api/")),
  ).toBe(false);
  // Daily overrides are separate from effective-from raises and remain visible
  // alongside holiday work on both desktop and a shared administration tablet.
  await admin.getByRole("button", { name: "직원·시급", exact: true }).click();
  await admin.getByRole("button", { name: "하루 시급", exact: true }).click();
  dialog = admin.getByRole("dialog");
  await dialog.getByLabel("적용 날짜").fill("2026-10-26");
  await dialog.getByLabel("새 시급 (원)").fill("20000");
  await dialog.getByLabel("변경 사유").fill("하루 특별 근무 시급");
  await dialog.getByRole("button", { name: "저장하기" }).click();
  await expect(dialog).not.toBeVisible();
  await admin.getByRole("button", { name: "설정", exact: true }).click();
  await admin.getByLabel("날짜", { exact: true }).fill("2026-10-26");
  await admin.getByLabel("휴일 이름").fill("학원 지정 휴일");
  await admin.getByRole("button", { name: "휴일 등록", exact: true }).click();
  await expect(
    admin.getByText("학원 지정 휴일", { exact: true }),
  ).toBeVisible();
  await admin.getByRole("button", { name: "근무기록", exact: true }).click();
  await admin.getByLabel("조회 시작일").fill("2026-10-26");
  await admin.getByLabel("조회 종료일").fill("2026-11-01");
  await admin.getByLabel("근무기록 필터").selectOption("holiday");
  await expect(admin.locator("tbody tr")).toHaveCount(1);
  await expect(admin.locator("tbody tr")).toContainText("하루 시급");
  await admin.getByLabel("근무기록 필터").selectOption("special");
  await expect(admin.locator("tbody tr")).toHaveCount(1);
  await admin.getByRole("button", { name: "급여·수당", exact: true }).click();
  await expect(admin.locator(".payroll-summary strong")).toHaveText(
    "160,000원",
  );
  await admin
    .getByRole("button", { name: "계산 내역", exact: true })
    .first()
    .click();
  dialog = admin.getByRole("dialog");
  await expect(dialog.getByText("하루 시급", { exact: true })).toBeVisible();
  await expect(
    dialog.getByText("학원 지정 휴일", { exact: true }),
  ).toBeVisible();
  await dialog.getByRole("button", { name: "닫기" }).click();
  const tabletAdminContext = await browser.newContext({
    viewport: { width: 800, height: 1280 },
    hasTouch: true,
    isMobile: true,
  });
  const tabletAdmin = await tabletAdminContext.newPage();
  tabletAdmin.on("pageerror", (error) => errors.push(error.message));
  await tabletAdmin.clock.install();
  await tabletAdmin.goto("/admin");
  await tabletAdmin.getByLabel("아이디", { exact: true }).fill("qa-manager");
  await tabletAdmin
    .getByLabel("비밀번호", { exact: true })
    .fill("qa-manager-password-123");
  await expect(tabletAdmin.getByRole("checkbox")).toHaveCount(0);
  await tabletAdmin
    .getByRole("button", { name: "로그인", exact: true })
    .click();
  await expect(
    tabletAdmin.getByRole("heading", { name: "대시보드", exact: true }),
  ).toBeVisible();
  expect(
    (await (await tabletAdminContext.request.get("/api/admin/me")).json())
      .shared_tablet,
  ).toBe(1);
  await tabletAdmin
    .getByRole("button", { name: "근무기록", exact: true })
    .click();
  await tabletAdmin.getByLabel("조회 시작일").fill("2026-10-26");
  await tabletAdmin.getByLabel("조회 종료일").fill("2026-11-01");
  await tabletAdmin.getByLabel("근무기록 필터").selectOption("holiday");
  await expect(tabletAdmin.locator("tbody tr")).toHaveCount(1);
  expect(
    await tabletAdmin.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await tabletAdmin.screenshot({
    path: ".tmp/qa-tablet-admin.png",
    fullPage: true,
  });
  await tabletAdmin.clock.fastForward(121000);
  await expect(
    tabletAdmin.getByRole("heading", { name: "근무기록", exact: true }),
  ).toBeVisible();
  await tabletAdmin.clock.fastForward(30 * 60000);
  await tabletAdmin.bringToFront();
  const retainedCheck = tabletAdmin.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === "/api/admin/me" &&
      response.request().method() === "GET",
  );
  await tabletAdmin.clock.fastForward(25 * 3600000);
  expect((await retainedCheck).status()).toBe(200);
  await expect(
    tabletAdmin.getByRole("heading", { name: "근무기록", exact: true }),
  ).toBeVisible();
  await tabletAdmin.evaluate(() => {
    Object.defineProperty(document, "hidden", {
      configurable: true,
      value: true,
    });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await expect(
    tabletAdmin.getByRole("heading", { name: "근무기록", exact: true }),
  ).toBeVisible();
  await tabletAdmin.evaluate(() => {
    Reflect.deleteProperty(document, "hidden");
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await tabletAdmin
    .getByRole("button", { name: "로그아웃", exact: true })
    .click();
  await expect(
    tabletAdmin.getByRole("heading", { name: "관리자 로그인", exact: true }),
  ).toBeVisible();
  await expect
    .poll(async () =>
      (await tabletAdminContext.request.get("/api/admin/me")).status(),
    )
    .toBe(401);
  expect((await adminContext.request.get("/api/admin/me")).status()).toBe(200);
  await tabletAdminContext.close();
  async function demoEmployee(name: string, last4: string) {
    const response = await adminContext.request.post("/api/admin/employees", {
      data: {
        name,
        phone_last4: last4,
        active: true,
        note: "브라우저 테스트",
        weekly_enabled: true,
        holiday_multiplier: null,
        hourly_rate: 12000,
        effective_from: "2026-01-01",
      },
      headers: { "X-Requested-With": "Feeledu" },
    });
    expect(response.status()).toBe(201);
    return (await response.json()).id as string;
  }
  const demo2 = await demoEmployee("이조교", "0022"),
    demo3 = await demoEmployee("박조교", "0033");
  const primary = (
    await (await adminContext.request.get("/api/admin/employees")).json()
  ).find((e: { name: string }) => e.name === "김조교").id;
  for (const [id, date, start, end] of [
    [primary, "02", "09:00", "14:30"],
    [primary, "04", "09:00", "13:00"],
    [demo2, "02", "11:00", "15:00"],
    [demo2, "04", "11:00", "15:00"],
    [demo2, "06", "11:00", "16:00"],
    [demo3, "03", "14:00", "19:00"],
    [demo3, "05", "14:00", "20:00"],
    [demo3, "07", "14:00", "18:00"],
  ]) {
    const saved = await adminContext.request.post("/api/admin/records", {
      headers: { "X-Requested-With": "Feeledu" },
      data: {
        employee_id: id,
        started_at: `2026-11-${date}T${start}:00+09:00`,
        ended_at: `2026-11-${date}T${end}:00+09:00`,
        break_minutes: 0,
        note: "",
        reason: "주간 시각화 테스트",
      },
    });
    expect(saved.status()).toBe(201);
  }
  await admin.getByRole("button", { name: "대시보드", exact: true }).click();
  await admin.getByLabel("주간 기준 날짜").fill("2026-11-04");
  await admin
    .locator(".attendance-ranks button")
    .filter({ hasText: "이조교" })
    .click();
  dialog = admin.getByRole("dialog");
  await expect(dialog.locator(".calendar-day")).toHaveCount(7);
  await dialog.getByRole("button", { name: "월간", exact: true }).click();
  await expect(dialog.locator(".calendar-day")).toHaveCount(30);
  await dialog.getByRole("button", { name: /2026-11-02 완료/ }).click();
  await expect(dialog.locator(".calendar-detail")).toContainText("11:00");
  await admin.setViewportSize({ width: 375, height: 812 });
  expect(
    await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
  ).toBe(true);
  await dialog.screenshot({ path: ".tmp/qa-employee-month.png" });
  await admin.setViewportSize({ width: 1440, height: 1000 });
  await dialog.getByRole("button", { name: "닫기", exact: true }).click();
  await admin.locator(".dashboard-details summary").click();
  await expect(
    admin.getByRole("article", { name: "김조교 주간 근무" }),
  ).toContainText("9시간 30분");
  await expect(
    admin.getByRole("article", { name: "이조교 주간 근무" }),
  ).toContainText("13시간");
  await expect(
    admin.getByRole("article", { name: "박조교 주간 근무" }),
  ).toContainText("시간 기준 충족");
  await admin
    .getByRole("article", { name: "이조교 주간 근무" })
    .getByRole("button", { name: /2026-11-02 근무/ })
    .click();
  dialog = admin.getByRole("dialog");
  await expect(dialog.getByText("11:00:00", { exact: true })).toBeVisible();
  await expect(dialog.getByText("15:00:00", { exact: true })).toBeVisible();
  await dialog.getByRole("button", { name: "닫기" }).click();
  await admin.getByRole("button", { name: "주간 표 보기" }).click();
  await expect(admin.locator(".attendance-week-table tbody tr")).toHaveCount(3);
  const weeklyDownload = admin.waitForEvent("download");
  await admin.getByRole("button", { name: "CSV", exact: true }).click();
  expect((await weeklyDownload).suggestedFilename()).toBe(
    "주간근무-2026-11-02-2026-11-08.csv",
  );
  await admin.getByRole("button", { name: "직원별 카드 보기" }).click();
  await admin.getByLabel("주간 직원 검색").fill("이조교");
  await expect(admin.locator(".attendance-person-card")).toHaveCount(1);
  await admin.getByLabel("주간 직원 검색").fill("");
  await admin.screenshot({
    path: ".tmp/qa-weekly-dashboard.png",
    fullPage: true,
  });
  await admin.setViewportSize({ width: 800, height: 1280 });
  await expect(admin.locator(".brand-compact")).toBeVisible();
  await expect(admin.locator(".brand-compact")).toHaveCSS(
    "background-color",
    "rgba(0, 0, 0, 0)",
  );
  await expect(admin.locator(".brand-compact img")).toHaveAttribute(
    "src",
    "/brand/feeledu-logo.png",
  );
  expect(
    await admin.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await admin.screenshot({ path: ".tmp/qa-weekly-tablet.png", fullPage: true });
  await admin
    .getByRole("article", { name: "이조교 주간 근무" })
    .getByRole("button", { name: "기록", exact: true })
    .click();
  await expect(admin.getByLabel("근무 직원 필터")).toHaveValue(demo2);
  await expect(admin.locator("tbody tr")).toHaveCount(3);
  await admin.getByRole("button", { name: "설정", exact: true }).click();
  await admin
    .getByRole("button", { name: "전체 백업 받기", exact: true })
    .click();
  dialog = admin.getByRole("dialog");
  await dialog.getByLabel("현재 비밀번호").fill("incorrect-password");
  await dialog.getByRole("button", { name: "백업 받기", exact: true }).click();
  await expect(
    dialog.getByText("현재 비밀번호가 일치하지 않습니다."),
  ).toBeVisible();
  await dialog.getByLabel("현재 비밀번호").fill("Qa_owner1!");
  const backupDownload = admin.waitForEvent("download");
  await dialog.getByRole("button", { name: "백업 받기", exact: true }).click();
  const backup = await backupDownload;
  expect(await backup.failure()).toBeNull();
  expect(backup.suggestedFilename()).toMatch(
    /^feeledu-\d{4}-\d{2}-\d{2}\.(db|json)$/,
  );
  await expect(dialog).not.toBeVisible();
  await expect(admin.getByText(/최근 생성 · \d{4}-/)).toBeVisible();
  await admin.screenshot({ path: ".tmp/qa-backup.png", fullPage: true });
  if (backup.suggestedFilename().endsWith(".json")) {
    const backupPath = await backup.path();
    expect(backupPath).not.toBeNull();
    await admin.getByLabel("백업 파일 검사 (JSON)").setInputFiles(backupPath!);
    await expect(admin.getByText(/검사값 정상 ·/)).toBeVisible();
    const damaged = JSON.parse(readFileSync(backupPath!, "utf8"));
    damaged.tables.employees[0].name = "손상 검증";
    await admin.getByLabel("백업 파일 검사 (JSON)").setInputFiles({
      name: "damaged.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(damaged)),
    });
    await expect(
      admin.getByText("백업의 검사값이 일치하지 않습니다."),
    ).toBeVisible();
  }
  // A record-page timer should not reload all employee, salary and audit history.
  await admin.bringToFront();
  await admin.clock.install();
  await admin.getByRole("button", { name: "근무기록", exact: true }).click();
  await expect(admin.getByLabel("근무 직원 필터")).toBeVisible();
  const reads: string[] = [];
  admin.on("request", (request) => {
    if (request.method() === "GET" && request.url().includes("/api/admin/"))
      reads.push(new URL(request.url()).pathname);
  });
  await admin.clock.pauseAt(new Date(Date.now() + 1000));
  await admin.getByLabel("조회 시작일").fill("2026-11-01");
  await admin.getByLabel("조회 종료일").fill("2026-11-09");
  const changedPeriod = admin.waitForResponse(
    (response) =>
      response.url().includes("/api/admin/records?") &&
      response.url().includes("from=2026-11-01") &&
      response.url().includes("to=2026-11-09"),
  );
  await admin.clock.runFor(250);
  await changedPeriod;
  await expect(admin.getByLabel("근무 직원 필터")).toBeVisible();
  expect(reads).toEqual(["/api/admin/records"]);
  reads.length = 0;
  await admin.clock.runFor(61000);
  await expect
    .poll(() => reads.filter((path) => path === "/api/admin/reviews").length)
    .toBeGreaterThan(0);
  expect(reads).not.toContain("/api/admin/records");
  expect(reads).not.toContain("/api/admin/employees");
  expect(reads).not.toContain("/api/admin/payroll");
  expect(reads).not.toContain("/api/admin/audit");
  // A manager can supply a missed overnight punch and correct its note without
  // rounding the seconds/milliseconds stored by the server.
  const nightId = await demoEmployee("야간 검증", "0099");
  let freshRecords = admin.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === "/api/admin/records" &&
      response.request().method() === "GET",
  );
  await admin.getByRole("button", { name: "새로고침", exact: true }).click();
  await freshRecords;
  await admin
    .getByRole("button", { name: "출퇴근 직접 입력", exact: true })
    .click();
  dialog = admin.getByRole("dialog");
  await dialog.getByLabel("직원", { exact: true }).selectOption(nightId);
  await dialog.getByLabel("근무일 (한국 시간)").fill("2026-10-31");
  await dialog.getByLabel("출근 시각 (한국 시간)").fill("220027");
  await dialog.getByLabel("퇴근 시각 (한국 시간)").fill("040027");
  await dialog
    .getByRole("button", { name: "퇴근을 다음 날로 변경", exact: true })
    .click();
  await expect(
    dialog.getByText("다음 날 퇴근 · 총 6시간 − 휴게 0분 = 실근무 6시간", {
      exact: true,
    }),
  ).toBeVisible();
  await dialog.getByLabel("실제 휴게시간 (분)").fill("30");
  await dialog
    .getByLabel("등록·정정 사유")
    .fill("출퇴근 누락 관리자 직접 입력");
  await admin.screenshot({
    path: ".tmp/qa-night-shift-form.png",
    fullPage: true,
  });
  const manualResponse = admin.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === "/api/admin/records" &&
      response.request().method() === "POST",
  );
  await dialog.getByRole("button", { name: "저장하기", exact: true }).click();
  const manualId = (await (await manualResponse).json()).id;
  await expect(dialog).not.toBeVisible();
  const recorded = async () =>
    (
      await (
        await adminContext.request.get(
          "/api/admin/records?from=2026-10-31&to=2026-11-01",
        )
      ).json()
    ).find((row: { id: string }) => row.id === manualId);
  const manual = await recorded();
  expect(manual.started_at).toBe("2026-10-31T13:00:27.000Z");
  expect(manual.ended_at).toBe("2026-10-31T19:00:27.000Z");
  const precise = {
    ...manual,
    started_at: "2026-10-31T13:00:27.321Z",
    ended_at: "2026-10-31T19:00:27.789Z",
    reason: "원본 초 단위 보존 검증",
  };
  expect(
    (
      await adminContext.request.patch(`/api/admin/records/${manualId}`, {
        headers: { "X-Requested-With": "Feeledu" },
        data: precise,
      })
    ).status(),
  ).toBe(200);
  freshRecords = admin.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === "/api/admin/records" &&
      response.request().method() === "GET",
  );
  await admin.getByRole("button", { name: "새로고침", exact: true }).click();
  await freshRecords;
  await admin
    .getByRole("row")
    .filter({ hasText: "야간 검증" })
    .getByRole("button", { name: "정정", exact: true })
    .click();
  dialog = admin.getByRole("dialog");
  await dialog.getByLabel("근무 메모").fill("시각은 그대로 두고 메모만 수정");
  await dialog.getByLabel("등록·정정 사유").fill("누락 기록 메모 정정");
  await dialog.getByRole("button", { name: "저장하기", exact: true }).click();
  await expect(dialog).not.toBeVisible();
  const corrected = await recorded();
  expect(corrected.started_at).toBe(precise.started_at);
  expect(corrected.ended_at).toBe(precise.ended_at);
  await admin
    .getByRole("row")
    .filter({ hasText: "야간 검증" })
    .getByRole("button", { name: "정정", exact: true })
    .click();
  dialog = admin.getByRole("dialog");
  await dialog.getByLabel("실제 휴게 구간 입력", { exact: true }).check();
  await dialog
    .getByRole("button", { name: "휴게 구간 추가", exact: true })
    .click();
  await dialog.getByLabel("휴게 1 시작 날짜").fill("2026-11-01");
  await dialog.getByLabel("휴게 1 종료 날짜").fill("2026-11-01");
  await dialog.getByLabel("휴게 1 시작", { exact: true }).fill("0100");
  await dialog.getByLabel("휴게 1 종료", { exact: true }).fill("0130");
  await expect(
    dialog.getByText("합계 30분 · 한국 시간 · 최대 10구간", { exact: true }),
  ).toBeVisible();
  await dialog.getByLabel("등록·정정 사유").fill("야간 실제 휴게 구간 확인");
  await admin.screenshot({ path: ".tmp/qa-night-breaks.png", fullPage: true });
  await dialog.getByRole("button", { name: "저장하기", exact: true }).click();
  await expect(dialog).not.toBeVisible();
  expect((await recorded()).breaks).toEqual([
    {
      started_at: "2026-10-31T16:00:00.000Z",
      ended_at: "2026-10-31T16:30:00.000Z",
    },
  ]);
  await admin.getByRole("button", { name: "급여·수당", exact: true }).click();
  await admin.getByLabel("조회 시작일").fill("2026-11-01");
  await admin.getByLabel("조회 종료일").fill("2026-11-09");
  const nightRow = admin.getByRole("row").filter({ hasText: "야간 검증" });
  await expect(nightRow).toContainText("21,046원");
  await nightRow
    .getByRole("button", { name: "계산 내역", exact: true })
    .click();
  dialog = admin.getByRole("dialog");
  await expect(
    dialog.getByRole("columnheader", { name: "야간시간", exact: true }),
  ).toBeVisible();
  await expect(
    dialog.getByRole("cell", { name: "21,046원", exact: true }),
  ).toBeVisible();
  await admin.screenshot({ path: ".tmp/qa-night-payroll.png", fullPage: true });
  await dialog.getByRole("button", { name: "닫기", exact: true }).click();
  const nightCsv = admin.waitForEvent("download");
  await admin.getByRole("button", { name: "CSV 내보내기" }).click();
  const csvContent = readFileSync((await (await nightCsv).path())!, "utf8");
  expect(csvContent).toContain("야간시간");
  expect(csvContent).toContain("야간가산");
  expect(csvContent).toContain("21046");
  // Calendar colours use official/manual dates, independent of payroll weekday multipliers.
  for (const date of ["2026-11-02", "2026-11-07", "2026-11-08"]) {
    expect(
      (
        await adminContext.request.post("/api/admin/records", {
          headers: { "X-Requested-With": "Feeledu" },
          data: {
            employee_id: nightId,
            started_at: date + "T09:00:00+09:00",
            ended_at: date + "T10:00:00+09:00",
            break_minutes: 0,
            note: "",
            reason: "달력 색상 검증",
          },
        })
      ).status(),
    ).toBe(201);
  }
  await admin.route("**/api/admin/holidays", async (route) => {
    const response = await route.fetch(),
      holidays = await response.json();
    await route.fulfill({
      response,
      json: [
        ...holidays,
        {
          id: "kasi:2026-11-02",
          date: "2026-11-02",
          name: "임시공휴일",
          source: "official",
        },
        {
          id: "kasi:2026-11-07",
          date: "2026-11-07",
          name: "대체공휴일",
          source: "official",
        },
      ],
    });
  });
  await admin.getByRole("button", { name: "근무기록", exact: true }).click();
  await admin.getByRole("button", { name: "새로고침", exact: true }).click();
  const calendarRows = admin.getByRole("row").filter({ hasText: "야간 검증" });
  await expect(calendarRows.locator('time[datetime="2026-10-31"]')).toHaveCSS(
    "color",
    "rgb(21, 95, 192)",
  );
  for (const date of ["2026-11-01", "2026-11-02", "2026-11-07", "2026-11-08"])
    await expect(calendarRows.locator(`time[datetime="${date}"]`)).toHaveCSS(
      "color",
      "rgb(197, 22, 35)",
    );
  await expect(
    calendarRows.locator('time[datetime="2026-11-07"]'),
  ).toHaveAttribute("title", /대체공휴일/);
  await expect(
    calendarRows.locator('time[datetime="2026-11-02"]'),
  ).toHaveAttribute("title", /임시공휴일/);
  await admin.screenshot({
    path: ".tmp/qa-calendar-record-colors.png",
    fullPage: true,
  });
  const accountsBefore = await (
    await adminContext.request.get("/api/admin/accounts")
  ).json();
  await admin.getByRole("button", { name: "설정", exact: true }).click();
  await expect(admin.locator(".sidebar-user small")).toHaveText("개발자");
  await admin.getByRole("button", { name: "이름 변경", exact: true }).click();
  dialog = admin.getByRole("dialog");
  await dialog.getByLabel("표시 이름", { exact: true }).fill("개발자_QA");
  await dialog.getByRole("button", { name: "저장하기", exact: true }).click();
  await expect(dialog).not.toBeVisible();
  await expect(admin.locator(".sidebar-user strong")).toHaveText("개발자_QA");
  const currentProfile = await (
    await adminContext.request.get("/api/admin/me")
  ).json();
  expect(currentProfile).toMatchObject({
    name: "개발자_QA",
    role: "owner",
    persistent_login: 1,
  });
  const accountsAfter = await (
    await adminContext.request.get("/api/admin/accounts")
  ).json();
  expect(
    accountsAfter.filter((row: { role: string }) => row.role === "manager"),
  ).toEqual(
    accountsBefore.filter((row: { role: string }) => row.role === "manager"),
  );
  await admin.screenshot({
    path: ".tmp/qa-developer-profile.png",
    fullPage: true,
  });
  const deviceBefore = (
    await (await adminContext.request.get("/api/admin/devices")).json()
  )[0];
  await admin
    .getByRole("button", { name: "기기 이름 변경", exact: true })
    .first()
    .click();
  dialog = admin.getByRole("dialog");
  await dialog.getByLabel("기기 이름", { exact: true }).fill("연결 유지 검증");
  await dialog.getByRole("button", { name: "저장하기", exact: true }).click();
  await expect(dialog).not.toBeVisible();
  await expect(
    admin.getByRole("cell", { name: "연결 유지 검증", exact: true }),
  ).toBeVisible();
  const deviceAfter = (
    await (await adminContext.request.get("/api/admin/devices")).json()
  ).find((row: { id: string }) => row.id === deviceBefore.id);
  expect(deviceAfter).toMatchObject({
    id: deviceBefore.id,
    name: "연결 유지 검증",
    active: deviceBefore.active,
    created_at: deviceBefore.created_at,
  });
  await test.step("manages allowed jobs and switches an offline shift", async () => {
    for (const [name, rate] of [
      ["데스크", "12000"],
      ["필스터디", "14000"],
    ]) {
      await admin.getByRole("button", { name: "직무 추가" }).click();
      const jobDialog = admin.getByRole("dialog");
      await jobDialog.getByLabel("직무 이름").fill(name);
      await jobDialog.getByLabel("공통 시급 (원)").fill(rate);
      await jobDialog.getByLabel("적용 월").fill("2026-01");
      await jobDialog.getByRole("button", { name: "저장하기" }).click();
      await expect(jobDialog).toBeHidden();
      await expect(
        admin.getByRole("row").filter({ hasText: name }),
      ).toBeVisible();
    }
    const multi = await demoEmployee("겸직 검증", "0037");
    await demoEmployee("데스크 전담 검증", "0038");
    await admin.getByRole("button", { name: "직원·시급", exact: true }).click();
    for (const name of ["겸직 검증", "데스크 전담 검증"]) {
      await admin
        .getByRole("row")
        .filter({ hasText: name })
        .getByRole("button", { name: "직무 배정" })
        .click();
      const assignment = admin.getByRole("dialog");
      await assignment
        .getByRole("checkbox", { name: "데스크", exact: true })
        .check();
      if (name === "겸직 검증")
        await assignment
          .getByRole("checkbox", { name: "필스터디", exact: true })
          .check();
      await assignment
        .getByRole("checkbox", { name: "조교", exact: true })
        .uncheck();
      await expect(
        assignment.getByLabel("기본 직무").locator("option:checked"),
      ).toHaveText("데스크");
      await assignment.getByRole("button", { name: "저장하기" }).click();
      await expect(assignment).toBeHidden();
    }
    async function selectJobTester(digits: string, name: string) {
      for (const digit of digits)
        await kiosk.getByRole("button", { name: digit, exact: true }).click();
      await kiosk.getByRole("button", { name }).click();
    }
    const synced = kiosk.waitForResponse(
      (res) => res.url().endsWith("/api/kiosk/roster") && res.ok(),
    );
    await kiosk.reload();
    await synced;
    await selectJobTester("0038", "데스크 전담 검증");
    await expect(
      kiosk.getByRole("button", { name: "데스크 출근" }),
    ).toBeVisible();
    await expect(
      kiosk.getByRole("button", { name: "필스터디 출근" }),
    ).toHaveCount(0);
    await kiosk.getByRole("button", { name: "다시 입력" }).click();
    await selectJobTester("0037", "겸직 검증");
    await expect(
      kiosk.getByRole("button", { name: "필스터디 출근" }),
    ).toBeVisible();
    await kiosk.getByRole("button", { name: "데스크 출근" }).click();
    await expect(kiosk.getByText("출근 완료", { exact: true })).toBeVisible();
    await kioskContext.setOffline(true);
    await selectJobTester("0037", "겸직 검증");
    await kiosk
      .getByRole("button", { name: "직무 전환 · 필스터디", exact: true })
      .click();
    await expect(
      kiosk.getByText("전송 대기 1건", { exact: true }),
    ).toBeVisible();
    const queuedSwitch = await kiosk.evaluate(async () => {
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const open = indexedDB.open("feeledu-kiosk-v1", 1);
        open.onsuccess = () => resolve(open.result);
        open.onerror = () => reject(open.error);
      });
      try {
        return await new Promise<{ action: string; offline: boolean }[]>(
          (resolve, reject) => {
            const read = db.transaction("queue").objectStore("queue").getAll();
            read.onsuccess = () => resolve(read.result);
            read.onerror = () => reject(read.error);
          },
        );
      } finally {
        db.close();
      }
    });
    expect(queuedSwitch).toMatchObject([{ action: "switch", offline: true }]);
    await kiosk.reload();
    await selectJobTester("0037", "겸직 검증");
    await expect(
      kiosk.getByText("필스터디 · 근무 중", { exact: true }),
    ).toBeVisible();
    await kiosk.getByRole("button", { name: "퇴근", exact: true }).click();
    await expect(
      kiosk.getByText("전송 대기 2건", { exact: true }),
    ).toBeVisible();
    await kioskContext.setOffline(false);
    await expect(
      kiosk.getByText("전송 대기 0건", { exact: true }),
    ).toBeVisible();
    const reviews: {
      id: string;
      action: string;
      employee_id: string;
      job_name?: string;
    }[] = await (await adminContext.request.get("/api/admin/reviews")).json();
    const pending = reviews.filter((review) => review.employee_id === multi);
    expect(pending.map((review) => [review.action, review.job_name])).toEqual([
      ["switch", "필스터디"],
      ["out", null],
    ]);
    for (const review of pending) {
      const response = await adminContext.request.post(
        `/api/admin/reviews/${review.id}`,
        {
          data: { approve: true, reason: "오프라인 직무 전환 확인" },
          headers: { "X-Requested-With": "Feeledu" },
        },
      );
      expect(response.status(), await response.text()).toBe(200);
    }
  });
  // Leave the shared kiosk rate-limiter saturated only after kiosk interactions.
  const burst = await Promise.all(
    Array.from({ length: 185 }, () =>
      kioskContext.request.get("/api/kiosk/roster"),
    ),
  );
  const limited = burst.filter((response) => response.status() === 429);
  expect(limited.length).toBeGreaterThan(0);
  expect(Number(limited[0].headers()["retry-after"])).toBeGreaterThan(0);
  expect(errors).toEqual([]);
  await managerContext.close();
  await kioskContext.close();
  await adminContext.close();
});
