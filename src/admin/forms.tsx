import { useState, type FormEvent } from "react";
import {
  MIN_PASSWORD_LENGTH,
  PASSWORD_HINT,
  PASSWORD_INPUT_PATTERN,
  USERNAME_INPUT_PATTERN,
} from "../../shared/password-format.ts";
import type {
  Admin,
  Employee,
  Device,
  Shift,
  ShiftBreak,
} from "../../shared/types.ts";
import { TimeEntry } from "./TimeEntry.tsx";
import { addDays, seoulDate, money, hours } from "../../shared/time.ts";
import { Alert, Field, Help } from "../ui.tsx";
import { useAdmin } from "./context.tsx";
import { localDateTime, toShiftInstant } from "./shift-form-time.ts";
import { rateMonthVersion } from "../../shared/rate-month.ts";
import { DEFAULT_JOB_ID, DEFAULT_JOB_NAME } from "../../shared/jobs.ts";
export { localDateTime } from "./shift-form-time.ts";

export function ActionForm({
  children,
  submit,
  label = "저장하기",
  disabled = false,
  onDone,
  onCancel,
}: {
  children: React.ReactNode;
  submit: (form: FormData) => Promise<boolean>;
  label?: string;
  disabled?: boolean;
  onDone?: () => void;
  onCancel?: () => void;
}) {
  const { close } = useAdmin();
  const [busy, setBusy] = useState(false);
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (disabled || busy) return;
    setBusy(true);
    try {
      if (await submit(new FormData(event.currentTarget))) (onDone ?? close)();
    } finally {
      setBusy(false);
    }
  }
  return (
    <form onSubmit={save} className="form-body">
      {children}
      <div className="form-actions">
        <button
          type="button"
          className="button secondary"
          disabled={busy}
          onClick={onCancel ?? close}
        >
          취소
        </button>
        <button className="button primary" disabled={busy || disabled}>
          {busy ? "저장 중…" : label}
        </button>
      </div>
    </form>
  );
}
export function EmployeeForm({ employee }: { employee?: Employee }) {
  const { mutate, data } = useAdmin();
  const [last4, setLast4] = useState(employee?.phone_last4 || "");
  const [jobId, setJobId] = useState(DEFAULT_JOB_ID);
  const [rateMonth, setRateMonth] = useState(seoulDate().slice(0, 7));
  const commonRate = data.jobs
    .find((job) => job.id === jobId)
    ?.rates.find((rate) => rate.date <= rateMonth + "-01")?.hourly_rate;
  const duplicate = data.employees.some(
    (e) => e.id !== employee?.id && e.active && e.phone_last4 === last4,
  );
  return (
    <ActionForm
      submit={(form) =>
        mutate(
          employee ? `/admin/employees/${employee.id}` : "/admin/employees",
          {
            name: form.get("name"),
            phone_last4: form.get("phone_last4"),
            active: form.has("active"),
            note: form.get("note"),
            weekly_enabled: form.has("weekly_enabled"),
            holiday_multiplier:
              form.get("holiday_multiplier") === ""
                ? null
                : Number(form.get("holiday_multiplier")),
            ...(employee ? { revision: employee.revision } : {}),
            ...(!employee
              ? {
                  job_id: jobId,
                  ...(form.get("hourly_rate")
                    ? { hourly_rate: Number(form.get("hourly_rate")) }
                    : {}),
                  effective_from: rateMonth + "-01",
                }
              : {}),
          },
          employee ? "PATCH" : "POST",
        )
      }
    >
      <div className="form-grid">
        <Field label="이름">
          <input
            name="name"
            defaultValue={employee?.name}
            required
            maxLength={100}
          />
        </Field>
        <Field label="휴대전화 뒷자리">
          <input
            name="phone_last4"
            value={last4}
            onChange={(e) =>
              setLast4(e.target.value.replace(/\D/g, "").slice(0, 4))
            }
            inputMode="numeric"
            pattern="[0-9]{4}"
            required
          />
        </Field>
      </div>
      {duplicate && (
        <Alert>
          같은 뒷자리의 직원이 있습니다. 태블릿에서 본인 이름을 선택하게 됩니다.
          동명이인이라면 구분되는 표시 이름을 사용해 주세요.
        </Alert>
      )}
      {!employee && (
        <Field label="기본 직무">
          <select
            value={jobId}
            onChange={(event) => setJobId(event.target.value)}
            required
          >
            {data.jobs
              .filter((job) => job.active)
              .map((job) => (
                <option key={job.id} value={job.id}>
                  {job.name}
                </option>
              ))}
          </select>
        </Field>
      )}
      {!employee && (
        <div className="form-grid">
          <Field
            label="기본 시급 (원)"
            hint={
              commonRate
                ? `비우면 직무 공통 시급 ${money(commonRate)} 적용`
                : undefined
            }
          >
            <input
              name="hourly_rate"
              type="number"
              min="1"
              max="1000000"
              step="1"
              required={!commonRate}
              placeholder="예: 12000"
            />
          </Field>
          <Field label="최초 시급 적용 월">
            <input
              name="effective_month"
              type="month"
              value={rateMonth}
              onChange={(event) => setRateMonth(event.target.value)}
              required
            />
          </Field>
        </div>
      )}
      <Field label="개인별 휴일 근무 배율" hint="비워두면 공통 기준">
        <input
          name="holiday_multiplier"
          type="number"
          step="0.1"
          min="1"
          max="5"
          defaultValue={employee?.holiday_multiplier ?? ""}
          placeholder="공통 기준 사용"
        />
      </Field>
      <Field label="메모">
        <textarea
          name="note"
          defaultValue={employee?.note}
          maxLength={500}
          rows={3}
        />
      </Field>
      <label className="check">
        <input
          type="checkbox"
          name="weekly_enabled"
          defaultChecked={employee ? !!employee.weekly_enabled : true}
        />{" "}
        주휴수당 계산 대상
      </label>
      <label className="check">
        <input
          type="checkbox"
          name="active"
          defaultChecked={employee ? !!employee.active : true}
        />{" "}
        재직 중 · 태블릿에 표시
      </label>
      {employee && (
        <Help title="시급·퇴사 안내">
          <p className="muted small">
            ‘월 시급’에서 적용 월과 사유를 지정해 변경합니다. 하루 예외는 ‘하루
            시급’에서 관리합니다. 퇴사 처리해도 과거 기록은 보존됩니다.
          </p>
        </Help>
      )}
    </ActionForm>
  );
}
export function RateForm({ employee }: { employee: Employee }) {
  return <RateEditor employee={employee} isDay={false} />;
}
export function DayRateForm({ employee }: { employee: Employee }) {
  return <RateEditor employee={employee} isDay />;
}
function RateEditor({
  employee,
  isDay,
}: {
  employee: Employee;
  isDay: boolean;
}) {
  const { mutate, close } = useAdmin();
  const [selection, setSelection] = useState(
    isDay ? seoulDate() : seoulDate().slice(0, 7),
  );
  const effective = isDay ? selection : selection + "-01";
  const monthRates = (employee.rates ?? [])
    .filter((rate) => rate.effective_from.startsWith(selection + "-"))
    .sort((a, b) => b.effective_from.localeCompare(a.effective_from));
  const existing = isDay
    ? employee.day_rates?.find((r) => r.date === effective)
    : (monthRates.find((rate) => rate.effective_from === effective) ??
      monthRates[0]);
  const baseRate = employee.rates
    ?.filter((r) => r.effective_from <= effective)
    .sort((a, b) => a.effective_from.localeCompare(b.effective_from))
    .at(-1)?.hourly_rate;
  return (
    <ActionForm
      submit={(form) =>
        mutate(
          `/admin/employees/${employee.id}/${isDay ? "day-rates" : "month-rates"}`,
          {
            ...(isDay
              ? { date: effective, expectedRate: existing?.hourly_rate ?? null }
              : {
                  month: selection,
                  expected: rateMonthVersion(employee.rates ?? [], selection),
                }),
            hourly_rate: Number(form.get("hourly_rate")),
            reason: form.get("reason"),
          },
        )
      }
    >
      <Alert>
        {isDay
          ? "선택한 하루만 적용 · 다음 날은 기본 시급"
          : "선택 월 1일부터 다음 시급 변경 전까지 적용 · 하루 시급 우선"}{" "}
        · 기존 확정본 유지
      </Alert>
      {!isDay &&
        monthRates.some((rate) => !rate.effective_from.endsWith("-01")) && (
          <Alert>
            이달의 기존 기본 시급 {monthRates.length}건을 월 시급 하나로
            통합합니다. 하루 시급은 유지됩니다.
          </Alert>
        )}
      {isDay && (
        <Help title="하루 시급 계산">
          <p className="small muted">
            선택한 날짜의 기본 시급을 바꿉니다. 휴일 배율과 주휴 계산에도 이
            시급을 적용합니다. 자정을 넘으면 각 날짜의 시급으로 나눠 계산합니다.
          </p>
        </Help>
      )}
      <div className="form-grid">
        <Field label={isDay ? "적용 날짜" : "적용 월"}>
          <input
            type={isDay ? "date" : "month"}
            required
            value={selection}
            onChange={(e) => setSelection(e.target.value)}
          />
        </Field>
        <Field
          label={
            !isDay
              ? "월 시급 (원)"
              : existing
                ? "해당 일자 시급 정정 (원)"
                : "새 시급 (원)"
          }
        >
          <input
            key={String(isDay) + effective}
            name="hourly_rate"
            type="number"
            min="1"
            max="1000000"
            step="1"
            defaultValue={existing?.hourly_rate || baseRate || ""}
            required
          />
        </Field>
      </div>
      <Field label="변경 사유">
        <textarea
          name="reason"
          required
          minLength={2}
          maxLength={500}
          placeholder="예: 11월 1일자 시급 인상 소급 적용"
        />
      </Field>
      {isDay && existing && (
        <button
          type="button"
          className="button secondary danger"
          onClick={async (event) => {
            const form = event.currentTarget.form!;
            if (!form.reportValidity()) return;
            if (
              confirm(
                `${effective} 특별 시급을 해제하고 기본 시급으로 계산할까요?`,
              ) &&
              (await mutate(
                `/admin/employees/${employee.id}/day-rates/remove`,
                {
                  date: effective,
                  expectedRate: existing.hourly_rate,
                  reason: new FormData(form).get("reason"),
                },
              ))
            )
              close();
          }}
        >
          하루 시급 해제
        </button>
      )}
      <div className="rate-history">
        <strong>적용 이력</strong>
        {!isDay &&
          employee.rates?.map((rate) => (
            <div key={rate.id}>
              <span>
                {rate.effective_from.endsWith("-01")
                  ? rate.effective_from.slice(0, 7) + "월부터"
                  : rate.effective_from + "부터 (기존 이력)"}
              </span>
              <b>{money(rate.hourly_rate)}</b>
              <small>{rate.reason}</small>
            </div>
          ))}
        {isDay &&
          employee.day_rates?.map((rate) => (
            <div key={rate.id}>
              <span>{rate.date} 하루만</span>
              <b>{money(rate.hourly_rate)}</b>
              <small>{rate.reason}</small>
            </div>
          ))}
      </div>
    </ActionForm>
  );
}
export function ShiftForm({
  shift,
  employee,
  date,
  deviceEnd,
  onDone,
  reviewId,
  onResolved,
}: {
  shift?: Shift;
  employee?: string;
  date?: string;
  deviceEnd?: string;
  reviewId?: string;
  onDone?: () => void;
  onResolved?: () => void;
}) {
  const { data, mutate } = useAdmin();
  const [employeeId, setEmployeeId] = useState(
    shift?.employee_id ?? employee ?? "",
  );
  const jobs =
    data.employees.find((employee) => employee.id === employeeId)?.jobs ?? [];
  const defaultJob = jobs.find((job) => job.is_default);
  const [jobId, setJobId] = useState(
    shift
      ? (shift.job_id ?? DEFAULT_JOB_ID)
      : (defaultJob?.id ?? (jobs.length === 1 ? jobs[0].id : "")),
  );
  const [start, setStart] = useState(
    shift
      ? localDateTime(shift.started_at)
      : (date ?? seoulDate()) +
          localDateTime(new Date().toISOString()).slice(10),
  );
  const [end, setEnd] = useState(
    shift?.ended_at ? localDateTime(shift.ended_at) : "",
  );
  const [error, setError] = useState("");
  const [alsoApprove, setAlsoApprove] = useState(false);
  const [working, setWorking] = useState(!!shift && !shift.ended_at);
  const [offset, setOffset] = useState(
    shift?.ended_at && seoulDate(shift.ended_at) !== seoulDate(shift.started_at)
      ? 1
      : 0,
  );
  const [totalBreak, setTotalBreak] = useState(
    String(shift?.break_minutes ?? 0),
  );
  const combine =
    alsoApprove && !!deviceEnd && toShiftInstant(end, deviceEnd) === deviceEnd;
  const day = start.split("T")[0];
  const endDay =
    day && /^\d{4}-\d{2}-\d{2}$/.test(day)
      ? Number.isFinite(offset)
        ? addDays(day, offset)
        : day
      : "";
  const span =
    start && end
      ? Date.parse(toShiftInstant(end, shift?.ended_at ?? deviceEnd)!) -
        Date.parse(toShiftInstant(start, shift?.started_at)!)
      : null;
  const [preciseBreaks, setPreciseBreaks] = useState(!!shift?.breaks?.length);
  const [breaks, setBreaks] = useState<
    { start: string; end: string; original?: ShiftBreak }[]
  >(
    (shift?.breaks ?? []).map((item) => ({
      start: localDateTime(item.started_at),
      end: localDateTime(item.ended_at),
      original: item,
    })),
  );
  const breakMinutes = breaks.reduce(
    (sum, item) =>
      sum +
      (Date.parse(toShiftInstant(item.end, item.original?.ended_at) ?? "") -
        Date.parse(
          toShiftInstant(item.start, item.original?.started_at) ?? "",
        )) /
        60000,
    0,
  );
  return (
    <ActionForm
      onDone={combine ? onResolved : onDone}
      onCancel={onDone}
      label={combine ? "정정·퇴근 승인" : "저장하기"}
      submit={async (form) => {
        const startedAt = toShiftInstant(start, shift?.started_at)!;
        const endedAt = toShiftInstant(end, shift?.ended_at ?? deviceEnd);
        if (!startedAt || (!working && !endedAt)) {
          setError("근무 날짜와 시각을 확인해 주세요.");
          return false;
        }
        const minutes = preciseBreaks
          ? breakMinutes
          : Number(form.get("break_minutes"));
        if (!Number.isInteger(minutes) || minutes < 0) {
          setError(
            "휴게 구간의 시작·종료를 입력해 주세요. 합계는 1분 단위여야 합니다.",
          );
          return false;
        }
        if (
          endedAt &&
          (Date.parse(endedAt) <= Date.parse(startedAt) ||
            Date.parse(endedAt) - Date.parse(startedAt) > 86400000)
        ) {
          setError(
            "퇴근 날짜·시간을 확인해 주세요. 근무 구간은 0시간 초과 24시간 이내입니다.",
          );
          return false;
        }
        if (
          endedAt &&
          minutes * 60000 >= Date.parse(endedAt) - Date.parse(startedAt)
        ) {
          setError("휴게시간은 전체 근무시간보다 짧아야 합니다.");
          return false;
        }
        setError("");
        return mutate(
          shift ? `/admin/records/${shift.id}` : "/admin/records",
          {
            employee_id: employeeId,
            job_id: jobId,
            started_at: startedAt,
            ended_at: endedAt,
            break_minutes: minutes,
            breaks: preciseBreaks
              ? breaks.map((item) => ({
                  started_at: toShiftInstant(
                    item.start,
                    item.original?.started_at,
                  ),
                  ended_at: toShiftInstant(item.end, item.original?.ended_at),
                }))
              : [],
            note: form.get("note"),
            reason: form.get("reason"),
            ...(reviewId
              ? { review_id: reviewId, approve_review: combine }
              : {}),
            ...(shift ? { revision: shift.revision } : {}),
          },
          shift ? "PATCH" : "POST",
        );
      }}
    >
      <Field label="직원">
        <select
          name="employee_id"
          disabled={!!reviewId}
          value={employeeId}
          onChange={(event) => {
            setEmployeeId(event.target.value);
            const assignments =
              data.employees.find(
                (employee) => employee.id === event.target.value,
              )?.jobs ?? [];
            setJobId(
              assignments.find((job) => job.is_default)?.id ??
                (assignments.length === 1 ? assignments[0].id : ""),
            );
          }}
          required
        >
          <option value="" disabled>
            직원 선택
          </option>
          {data.employees.map((employee) => (
            <option key={employee.id} value={employee.id}>
              {employee.name}
              {!employee.active ? " (퇴사)" : ""}
            </option>
          ))}
        </select>
      </Field>
      {!!employeeId && (
        <Field label="근무 직무">
          <select
            value={jobId}
            onChange={(event) => setJobId(event.target.value)}
            required
          >
            <option value="" disabled>
              직무 선택
            </option>
            {jobs.map((job) => (
              <option key={job.id} value={job.id}>
                {job.name}
                {job.id === defaultJob?.id
                  ? " (기본)"
                  : !job.assigned
                    ? " (이전 배정)"
                    : ""}
              </option>
            ))}
            {shift &&
              jobId === DEFAULT_JOB_ID &&
              !jobs.some((job) => job.id === jobId) && (
                <option value={DEFAULT_JOB_ID}>{DEFAULT_JOB_NAME}</option>
              )}
          </select>
        </Field>
      )}
      <Field label="근무일 (한국 시간)">
        <input
          type="date"
          required
          value={day}
          onChange={(e) => {
            const d = e.target.value;
            setStart(d + "T" + (start.split("T")[1] ?? ""));
            if (d && end)
              setEnd(addDays(d, offset) + "T" + (end.split("T")[1] ?? ""));
          }}
        />
      </Field>
      <div className="form-grid">
        <TimeEntry
          label="출근 시각 (한국 시간)"
          date={day}
          value={start}
          onChange={setStart}
        />
        <div>
          <label className="check">
            <input
              type="checkbox"
              checked={working}
              onChange={(e) => {
                setWorking(e.target.checked);
                if (e.target.checked) setEnd("");
              }}
            />
            근무 중 (퇴근 미입력)
          </label>
          {!working && (
            <>
              <TimeEntry
                label="퇴근 시각 (한국 시간)"
                date={endDay}
                value={end}
                onChange={(v) => {
                  setEnd(v);
                  if (day && /^\d{4}-\d{2}-\d{2}$/.test(v.slice(0, 10)))
                    setOffset(
                      Math.round(
                        (Date.parse(v.slice(0, 10)) - Date.parse(day)) /
                          86400000,
                      ),
                    );
                }}
              />
              <Field label="퇴근 날짜">
                <select
                  value={offset}
                  onChange={(e) => {
                    const n = Number(e.target.value);
                    setOffset(n);
                    if (day && end)
                      setEnd(addDays(day, n) + "T" + (end.split("T")[1] ?? ""));
                  }}
                >
                  <option value={0}>당일</option>
                  <option value={1}>다음 날</option>
                  {offset !== 0 && offset !== 1 && (
                    <option value={offset}>{end.slice(0, 10)}</option>
                  )}
                </select>
              </Field>
            </>
          )}
          {deviceEnd && (
            <button
              type="button"
              className="text-button"
              onClick={() => {
                setWorking(false);
                setEnd(localDateTime(deviceEnd));
                setOffset(
                  Math.round(
                    (Date.parse(seoulDate(deviceEnd)) - Date.parse(day)) /
                      86400000,
                  ),
                );
              }}
            >
              기기 퇴근 {localDateTime(deviceEnd).replace("T", " ")} 적용
            </button>
          )}
        </div>
      </div>
      {span !== null && span > 0 && span <= 86400000 && (
        <p className="small muted">
          {day !== end.slice(0, 10) ? "다음 날 퇴근 · " : ""}총{" "}
          {hours(span / 1000)} − 휴게{" "}
          {preciseBreaks ? breakMinutes : Number(totalBreak)}분 = 실근무{" "}
          {hours(
            Math.max(
              0,
              span / 1000 -
                (preciseBreaks ? breakMinutes : Number(totalBreak)) * 60,
            ),
          )}
        </p>
      )}
      {span !== null &&
        span <= 0 &&
        span > -86400000 &&
        day === end.slice(0, 10) && (
          <button
            type="button"
            className="button secondary"
            onClick={() => {
              setOffset(1);
              setEnd(addDays(day, 1) + end.slice(10));
            }}
          >
            퇴근을 다음 날로 변경
          </button>
        )}
      {deviceEnd &&
        !working &&
        toShiftInstant(end, deviceEnd) === deviceEnd && (
          <label className="check">
            <input
              type="checkbox"
              checked={alsoApprove}
              onChange={(e) => setAlsoApprove(e.target.checked)}
            />
            이 근무를 정정하면서 같은 시각의 퇴근 요청도 승인
          </label>
        )}
      {error && <Alert kind="error">{error}</Alert>}
      <label className="check">
        <input
          type="checkbox"
          checked={preciseBreaks}
          onChange={(event) => setPreciseBreaks(event.target.checked)}
        />
        실제 휴게 구간 입력
      </label>
      {preciseBreaks ? (
        <div className="form-section">
          {breaks.map((item, index) => (
            <div className="form-grid" key={index}>
              {(["start", "end"] as const).map((key) => (
                <TimeEntry
                  key={key}
                  withDate
                  label={`휴게 ${index + 1} ${key === "start" ? "시작" : "종료"}`}
                  date={day}
                  value={item[key]}
                  onChange={(v) =>
                    setBreaks(
                      breaks.map((r, i) =>
                        i === index ? { ...r, [key]: v } : r,
                      ),
                    )
                  }
                />
              ))}
              <button
                type="button"
                className="text-button danger"
                onClick={() => setBreaks(breaks.filter((_, i) => i !== index))}
              >
                휴게 {index + 1} 삭제
              </button>
            </div>
          ))}
          <button
            type="button"
            className="button secondary"
            disabled={breaks.length >= 10}
            onClick={() =>
              setBreaks([
                ...breaks,
                { start: "", end: "", original: undefined },
              ])
            }
          >
            휴게 구간 추가
          </button>
          <p className="small muted">
            합계 {Number.isFinite(breakMinutes) ? breakMinutes : "—"}분 · 한국
            시간 · 최대 10구간
          </p>
        </div>
      ) : (
        <Field
          label="실제 휴게시간 (분)"
          hint="실제 휴게만 입력 · 자동 공제 없음"
        >
          <input
            name="break_minutes"
            type="number"
            min="0"
            max="1440"
            step="1"
            value={totalBreak}
            onChange={(e) => setTotalBreak(e.target.value)}
            required
          />
        </Field>
      )}
      <Help title="휴게·야간수당 계산">
        <p className="small muted">
          실제 휴게만 공제합니다. 야간 근무에 휴게가 있다면 구간을 입력해
          주세요. 합계만 입력한 기존 기록은 날짜·야간 경계에서 비례 추정하며,
          금액이 달라질 수 있는 기록은 정산 전 확인이 필요합니다.
        </p>
      </Help>
      <Field label="근무 메모">
        <input name="note" maxLength={500} defaultValue={shift?.note} />
      </Field>
      <Field label="등록·정정 사유">
        <textarea
          name="reason"
          minLength={2}
          maxLength={500}
          required
          placeholder="수정 이유를 남겨 주세요."
        />
      </Field>
    </ActionForm>
  );
}
export function VoidForm({ shift }: { shift: Shift }) {
  const { mutate } = useAdmin();
  return (
    <ActionForm
      label="기록 무효 처리"
      submit={(form) =>
        mutate(`/admin/records/${shift.id}/void`, {
          reason: form.get("reason"),
          revision: shift.revision,
        })
      }
    >
      <Alert>
        {shift.name}님의 {seoulDate(shift.started_at)} 기록을 계산에서
        제외합니다. 원본과 변경 이력은 보존됩니다.
      </Alert>
      <Field label="무효 사유">
        <textarea name="reason" minLength={2} maxLength={500} required />
      </Field>
    </ActionForm>
  );
}
export function AdjustmentForm() {
  const { data, mutate, to } = useAdmin();
  return (
    <ActionForm
      submit={(form) =>
        mutate("/admin/adjustments", {
          employee_id: form.get("employee_id"),
          date: form.get("date"),
          amount: Number(form.get("amount")),
          reason: form.get("reason"),
        })
      }
    >
      <Field label="직원">
        <select name="employee_id" required defaultValue="">
          <option value="" disabled>
            직원 선택
          </option>
          {data.employees.map((e) => (
            <option key={e.id} value={e.id}>
              {e.name}
            </option>
          ))}
        </select>
      </Field>
      <div className="form-grid">
        <Field label="귀속일">
          <input name="date" type="date" defaultValue={to} required />
        </Field>
        <Field label="수당·조정액 (원)" hint="추가 + / 차감 −">
          <input
            name="amount"
            type="number"
            min="-100000000"
            max="100000000"
            step="1"
            required
          />
        </Field>
      </div>
      <Field label="항목 및 사유">
        <textarea
          name="reason"
          minLength={2}
          maxLength={500}
          required
          placeholder="예: 시험기간 추가 업무 수당"
        />
      </Field>
    </ActionForm>
  );
}
export function SettlementForm() {
  const { data, mutate, from, to } = useAdmin();
  const p = data.payroll;
  return (
    <ActionForm
      label={p.settlement ? "차액 정산 확정" : "정산 확정"}
      submit={(form) =>
        mutate("/admin/settlements", {
          from,
          to,
          fingerprint: p.fingerprint,
          reason: form.get("reason"),
        })
      }
    >
      <Alert>
        {from} ~ {to}
        <br />
        현재 계산 합계 <strong>{money(p.total)}</strong>
        {p.settlement && (
          <>
            <br />
            이전 확정 {money(p.settlement.total)} · 차액{" "}
            {money(p.difference || 0)}
          </>
        )}
      </Alert>
      <p>확정본 보존 · 실제 이체는 별도</p>
      <Field label="확정 사유">
        <textarea
          name="reason"
          minLength={2}
          maxLength={500}
          required
          placeholder="예: 10월 근무내역 검토 완료"
        />
      </Field>
    </ActionForm>
  );
}
export function AccountForm({ account }: { account?: Admin }) {
  const { mutate } = useAdmin();
  return (
    <ActionForm
      submit={(form) =>
        mutate(
          account ? `/admin/accounts/${account.id}` : "/admin/accounts",
          {
            name: form.get("name"),
            current: form.get("current"),
            ...(account
              ? {
                  active: form.has("active"),
                  ...(form.get("password")
                    ? { password: form.get("password") }
                    : {}),
                }
              : {
                  username: form.get("username"),
                  password: form.get("password"),
                }),
          },
          account ? "PATCH" : "POST",
        )
      }
    >
      <Field label="이름">
        <input
          name="name"
          defaultValue={account?.name}
          maxLength={100}
          required
        />
      </Field>
      {!account && (
        <Field label="아이디" hint="영문·숫자·밑줄·마침표·하이픈, 3~40자">
          <input
            name="username"
            pattern={USERNAME_INPUT_PATTERN}
            required
            autoComplete="off"
          />
        </Field>
      )}
      <Field
        label={account ? "비밀번호 재설정 (선택)" : "비밀번호"}
        hint={PASSWORD_HINT}
      >
        <input
          name="password"
          type="password"
          minLength={MIN_PASSWORD_LENGTH}
          pattern={PASSWORD_INPUT_PATTERN}
          title={PASSWORD_HINT}
          maxLength={128}
          required={!account}
          autoComplete="new-password"
        />
      </Field>
      {account && (
        <label className="check">
          <input
            type="checkbox"
            name="active"
            defaultChecked={!!account.active}
          />{" "}
          계정 활성화
        </label>
      )}
      <Field label="내 현재 비밀번호">
        <input
          name="current"
          type="password"
          autoComplete="current-password"
          maxLength={128}
          required
        />
      </Field>
      <Help title="계정 권한·변경 안내">
        <p className="muted small">
          관리자는 직원·시급·근무·수당·정산을 수정할 수 있습니다. 계정
          관리·태블릿 연결·전체 백업은 개발자 전용입니다. 계정 수정 시 기존
          로그인은 해제됩니다.
        </p>
      </Help>
    </ActionForm>
  );
}
export function DeviceNameForm({ device }: { device: Device }) {
  const { mutate } = useAdmin();
  return (
    <ActionForm
      submit={(form) =>
        mutate(
          `/admin/devices/${device.id}`,
          { name: form.get("name"), expectedName: device.name },
          "PATCH",
        )
      }
    >
      <Field label="기기 이름">
        <input
          name="name"
          defaultValue={device.name}
          required
          maxLength={100}
        />
      </Field>
      <p className="small muted">연결·출퇴근 기록은 유지됩니다.</p>
    </ActionForm>
  );
}
export function ProfileForm() {
  const { admin, mutate } = useAdmin();
  return (
    <ActionForm
      submit={(form) =>
        mutate(
          "/admin/profile",
          { name: form.get("name"), expectedName: admin.name },
          "PATCH",
        )
      }
    >
      <Field label="표시 이름">
        <input
          name="name"
          defaultValue={admin.name}
          required
          maxLength={100}
          autoComplete="name"
        />
      </Field>
      <p className="small muted">아이디·권한·비밀번호·로그인은 유지됩니다.</p>
    </ActionForm>
  );
}
export function PasswordForm() {
  const { mutate } = useAdmin();
  return (
    <ActionForm
      submit={(form) =>
        mutate("/admin/password", {
          current: form.get("current"),
          password: form.get("password"),
        })
      }
    >
      <Field label="현재 비밀번호">
        <input
          name="current"
          type="password"
          required
          autoComplete="current-password"
        />
      </Field>
      <Field label="새 비밀번호" hint={PASSWORD_HINT}>
        <input
          name="password"
          type="password"
          minLength={MIN_PASSWORD_LENGTH}
          pattern={PASSWORD_INPUT_PATTERN}
          title={PASSWORD_HINT}
          maxLength={128}
          required
          autoComplete="new-password"
        />
      </Field>
    </ActionForm>
  );
}
