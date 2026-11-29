import { useState } from "react";
import { useAdmin } from "./context.tsx";
import { useAdminDetail } from "./useAdminDetail.ts";
import { ActionForm, ShiftForm } from "./forms.tsx";
import { Alert, Field } from "../ui.tsx";
import { localDateTime } from "./shift-form-time.ts";
import type { ReviewEvent, ReviewDetail } from "../../shared/types.ts";
import { seoulDate, addDays } from "../../shared/time.ts";
import { clockActionLabel } from "../../shared/jobs.ts";
const stamp = (value: string) => localDateTime(value).replace("T", " ");
function intervalLabel(ms: number) {
  const seconds = Math.floor(Math.abs(ms) / 1000);
  return (
    (ms < 0 ? "−" : "") +
    Math.floor(seconds / 3600) +
    "시간 " +
    Math.floor((seconds % 3600) / 60) +
    "분 " +
    (seconds % 60) +
    "초"
  );
}
export function ReviewForm({
  event,
  approve,
}: {
  event: ReviewEvent;
  approve: boolean;
}) {
  const { close } = useAdmin();
  const [stack, setStack] = useState([event]);
  const current = stack[stack.length - 1];
  function back() {
    if (stack.length === 1) close();
    else setStack(stack.slice(0, -1));
  }
  return (
    <ReviewItem
      key={current.id}
      event={current}
      initialApprove={stack.length > 1 || approve}
      back={back}
      earlier={(e) => setStack([...stack, e])}
    />
  );
}
function ReviewItem({
  event,
  initialApprove,
  back,
  earlier,
}: {
  event: ReviewEvent;
  initialApprove: boolean;
  back: () => void;
  earlier: (event: ReviewEvent) => void;
}) {
  const { data, mutate, revision, viewRecords } = useAdmin();
  const [approve, setApprove] = useState(initialApprove),
    [editing, setEditing] = useState(false);
  const jobs =
    data.employees.find((e) => e.id === event.employee_id)?.jobs ?? [];
  const [job, setJob] = useState(
    jobs.some((j) => j.id === event.job_id)
      ? event.job_id!
      : jobs.length === 1
        ? jobs[0].id
        : "",
  );
  const chooseJob = approve && event.action !== "out" && jobs.length > 0;
  const { result, error, retry } = useAdminDetail<ReviewDetail>(
    "/admin/reviews/" +
      event.id +
      (chooseJob && job ? "?job=" + encodeURIComponent(job) : ""),
    revision,
  );
  const queue =
    result?.evidence?.reason_code === "device_queue" ||
    event.review_reason.includes("인터넷 연결 중단");
  if (editing && result?.open)
    return (
      <ShiftForm
        shift={result.open}
        reviewId={event.id}
        onResolved={back}
        deviceEnd={event.action === "out" ? event.captured_at : undefined}
        onDone={() => {
          setEditing(false);
          retry();
        }}
      />
    );
  const delta = result?.open
    ? Date.parse(event.captured_at) - Date.parse(result.open.started_at)
    : null;
  return (
    <ActionForm
      onCancel={back}
      onDone={back}
      disabled={
        !result || (approve && (!!result.blocked || (chooseJob && !job)))
      }
      label={approve ? "기록 승인" : "기록 반려"}
      submit={async (form) => {
        if (!result) return false;
        const saved = await mutate("/admin/reviews/" + event.id, {
          approve,
          reason: form.get("reason"),
          version: result.version,
          ...(chooseJob ? { job_id: job } : {}),
        });
        if (!saved) retry();
        return saved;
      }}
    >
      <strong>
        {event.name} · {clockActionLabel[event.action]} {event.job_name}
      </strong>
      <Alert>
        접수 당시 대기 사유 ·{" "}
        {queue
          ? "태블릿에서 전송을 확인하기 전에 저장했습니다."
          : event.review_reason}
      </Alert>
      <dl className="review-facts">
        <dt>기기 · 동작 시각</dt>
        <dd>
          {event.device_name} · {stamp(event.captured_at)}
        </dd>
        <dt>서버 접수</dt>
        <dd>{stamp(event.received_at)}</dd>
        <dt>접수 − 기기 시각</dt>
        <dd>
          {intervalLabel(
            Date.parse(event.received_at) - Date.parse(event.captured_at),
          )}
        </dd>
        {result?.evidence?.prior_at && result.evidence.prior_action && (
          <>
            <dt>접수 당시 앞선 기록</dt>
            <dd>
              {stamp(result.evidence.prior_at)} ·{" "}
              {clockActionLabel[result.evidence.prior_action]} ·{" "}
              {result.evidence.prior_status === "pending"
                ? "대기 중"
                : result.evidence.prior_status === "accepted"
                  ? "승인됨"
                  : "반려됨"}
            </dd>
          </>
        )}
        {result?.evidence?.shift_start && (
          <>
            <dt>접수 당시 열린 출근</dt>
            <dd>{stamp(result.evidence.shift_start)}</dd>
          </>
        )}
        {result?.evidence?.shift_start &&
          ["over_24h", "end_before_start"].includes(
            result.evidence.reason_code,
          ) && (
            <>
              <dt>접수 당시 판정 간격</dt>
              <dd>
                {intervalLabel(
                  Date.parse(event.received_at) -
                    Date.parse(result.evidence.shift_start),
                )}
              </dd>
            </>
          )}
        {result?.original?.ended_at && (
          <>
            <dt>연결됐던 근무</dt>
            <dd>
              {stamp(result.original.started_at)} →{" "}
              {stamp(result.original.ended_at)}{" "}
              {result.original.voided ? "(무효)" : "(퇴근 반영됨)"}
            </dd>
          </>
        )}
        {result && (
          <>
            <dt>현재 열린 출근</dt>
            <dd>{result.open ? stamp(result.open.started_at) : "없음"}</dd>
          </>
        )}
        {delta !== null && event.action !== "in" && (
          <>
            <dt>승인 시 근무 간격</dt>
            <dd>
              {intervalLabel(delta)}{" "}
              {delta > 86400000
                ? " · 24시간보다 " + intervalLabel(delta - 86400000) + " 초과"
                : delta <= 0
                  ? " · 출근과 같거나 앞선 시각"
                  : ""}
            </dd>
          </>
        )}
      </dl>
      {queue && (
        <p className="small muted">
          기기 시각은 버튼을 누른 시각입니다. 인터넷이 끊긴 시점은 기록되지
          않습니다.
        </p>
      )}
      {error && (
        <Alert kind="error">
          {error}{" "}
          <button type="button" className="text-button" onClick={retry}>
            다시 조회
          </button>
        </Alert>
      )}
      {!result && !error && <p role="status">관련 기록 확인 중…</p>}
      {result?.prior && (
        <button
          className="button secondary"
          type="button"
          onClick={() => earlier(result.prior!)}
        >
          앞선 기록 열기 · {stamp(result.prior.captured_at)}{" "}
          {clockActionLabel[result.prior.action]}
        </button>
      )}
      {chooseJob && (
        <Field label="근무 직무">
          <select value={job} required onChange={(e) => setJob(e.target.value)}>
            <option disabled value="">
              직무 확인
            </option>
            {jobs.map((j) => (
              <option key={j.id} value={j.id}>
                {j.name}
                {j.assigned ? "" : " (이전 배정)"}
              </option>
            ))}
          </select>
        </Field>
      )}
      {result &&
        (approve && result.blocked ? (
          <Alert>{result.blocked}</Alert>
        ) : (
          <p>
            {approve
              ? stamp(event.captured_at) +
                "에 " +
                clockActionLabel[event.action] +
                " 처리합니다."
              : "이번 이벤트를 근무시간 계산에서 제외하고 사유를 보관합니다."}
          </p>
        ))}
      {result?.blocked && !result.prior && (
        <button
          type="button"
          className="text-button"
          onClick={() => {
            const day = seoulDate(event.captured_at);
            viewRecords(addDays(day, -1), day, event.employee_id);
          }}
        >
          전날·당일 근무기록 열기
        </button>
      )}
      {result?.settled && (
        <Alert>
          이미 확정한 정산 기간과 겹칩니다. 처리 후 급여 화면에서 기존 확정액과
          차이를 확인하세요.
        </Alert>
      )}
      {result?.open &&
        approve &&
        result.blocked &&
        !result.prior &&
        (!result.original || result.original.id === result.open.id) && (
          <button
            type="button"
            className="button secondary"
            onClick={() => setEditing(true)}
          >
            연결된 근무 확인·정정
          </button>
        )}
      {result && (
        <button
          type="button"
          className="text-button"
          onClick={() => setApprove(!approve)}
        >
          {approve ? "반려로 전환" : "승인 검토로 전환"}
        </button>
      )}
      <Field label="확인 사유">
        <textarea name="reason" required minLength={2} maxLength={500} />
      </Field>
    </ActionForm>
  );
}
