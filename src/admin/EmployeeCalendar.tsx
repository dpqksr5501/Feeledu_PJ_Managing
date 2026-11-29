import { useState, useEffect } from "react";
import type { EmployeeCalendarResult } from "../../shared/types.ts";
import { DEFAULT_JOB_NAME } from "../../shared/jobs.ts";
import {
  duration,
  calendarPeriod,
  weekday,
  seoulDate,
  formatTime,
} from "../../shared/time.ts";
import { useAdmin } from "./context.tsx";
import { useAdminDetail } from "./useAdminDetail.ts";
import { Alert, Loading } from "../ui.tsx";

export default function EmployeeCalendar({
  id,
  anchor,
  onRecords,
}: {
  id: string;
  anchor: string;
  onRecords: (from: string, to: string) => void;
}) {
  const { data, revision } = useAdmin();
  const [mode, setMode] = useState<"week" | "month">("week"),
    [date, setDate] = useState(anchor),
    [selected, setSelected] = useState("");
  const path =
    "/admin/employees/" + id + "/attendance?mode=" + mode + "&date=" + date;
  const [tick, setTick] = useState(0);
  const { result, error, retry } = useAdminDetail<EmployeeCalendarResult>(
    path,
    revision + tick,
  );
  const startsOn = result?.weekStartsOn ?? data.policy.weekStartsOn;
  const period = result ?? calendarPeriod(date, mode, startsOn);
  useEffect(() => {
    const visible = () => {
      if (!document.hidden && navigator.onLine) setTick((n) => n + 1);
    };
    const timer = setInterval(() => {
      if (period.to >= seoulDate() && period.from <= seoulDate()) visible();
    }, 60000);
    document.addEventListener("visibilitychange", visible);
    window.addEventListener("online", visible);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", visible);
      window.removeEventListener("online", visible);
    };
  }, [period.from, period.to]);
  const days = result?.person.days ?? [],
    detail = days.find((day) => day.date === selected);
  function move(offset: number) {
    setDate(calendarPeriod(date, mode, startsOn, offset).from);
    setSelected("");
  }
  const weekdays = ["일", "월", "화", "수", "목", "금", "토"];
  return (
    <div className="form-body person-calendar">
      <div className="row">
        {(["week", "month"] as const).map((m) => (
          <button
            key={m}
            className={"button small " + (m === mode ? "primary" : "secondary")}
            aria-pressed={m === mode}
            onClick={() => {
              setMode(m);
              setSelected("");
            }}
          >
            {m === "week" ? "주간" : "월간"}
          </button>
        ))}
        <button
          className="text-button"
          onClick={() => {
            setDate(seoulDate());
            setSelected("");
          }}
        >
          {mode === "week" ? "이번 주" : "이번 달"}
        </button>
      </div>
      <div className="calendar-nav">
        <button
          className="icon-button"
          aria-label="이전 기간"
          onClick={() => move(-1)}
        >
          ‹
        </button>
        <strong>
          {mode === "week"
            ? period.from + " ~ " + period.to
            : period.from.slice(0, 7).replace("-", "년 ") + "월"}
        </strong>
        <button
          className="icon-button"
          aria-label="다음 기간"
          onClick={() => move(1)}
        >
          ›
        </button>
      </div>
      {error && (
        <Alert kind="error">
          {error}{" "}
          <button className="text-button" onClick={retry}>
            다시 조회
          </button>
        </Alert>
      )}
      {!result && !error && <Loading />}
      {result && (
        <>
          <div className="row">
            <b>완료 {duration(result.person.completedSeconds)}</b>
            <span>진행 {duration(result.person.liveSeconds)}</span>
            <span>확인 대기 {result.person.pendingCount}건</span>
          </div>
          {result.person.warnings.map((w) => (
            <Alert key={w}>{w}</Alert>
          ))}
          <div className={"person-days " + mode}>
            {Array.from({ length: 7 }, (_, i) => (
              <small key={i}>{weekdays[(startsOn + i) % 7]}</small>
            ))}
            {mode === "month" &&
              Array.from(
                {
                  length: (weekday(period.from) - startsOn + 7) % 7,
                },
                (_, i) => <span key={"pad" + i} />,
              )}
            {days.map((d) => (
              <button
                key={d.date}
                aria-label={
                  d.date +
                  " 완료 " +
                  duration(d.completedSeconds) +
                  (d.liveSeconds ? " 진행 " + duration(d.liveSeconds) : "") +
                  (d.pendingCount ? " 확인 " + d.pendingCount + "건" : "")
                }
                aria-pressed={selected === d.date}
                onClick={() => setSelected(d.date)}
                className="calendar-day"
              >
                <b>{Number(d.date.slice(8))}</b>
                <span>
                  {d.completedSeconds ? duration(d.completedSeconds) : "—"}
                </span>
                <i>
                  <em
                    style={{
                      [mode === "week" ? "height" : "width"]:
                        Math.min(
                          100,
                          (d.completedSeconds / (24 * 3600)) * 100,
                        ) + "%",
                    }}
                  />
                </i>
                {d.liveSeconds > 0 && <small>근무 중</small>}
                {!!d.pendingCount && <small>확인 {d.pendingCount}</small>}
              </button>
            ))}
          </div>
          {detail && (
            <section className="calendar-detail">
              <strong>
                {detail.date} ·{" "}
                {detail.holidayName || weekdays[weekday(detail.date)] + "요일"}
              </strong>
              {detail.segments.map((s) => (
                <p key={s.shiftId}>
                  {formatTime(s.startedAt)} –{" "}
                  {s.ongoing ? "근무 중" : formatTime(s.endedAt)} ·{" "}
                  {s.jobName ?? DEFAULT_JOB_NAME}
                  <br />
                  휴게 {duration(s.breakSeconds)} · 실근무 {duration(s.seconds)}
                </p>
              ))}
              {!detail.segments.length && <p>반영된 근무 구간이 없습니다.</p>}
              {!!detail.pendingCount && (
                <p>승인 대기 {detail.pendingCount}건</p>
              )}
            </section>
          )}
          <button
            className="button secondary"
            onClick={() =>
              onRecords(detail?.date ?? period.from, detail?.date ?? period.to)
            }
          >
            선택 기간 근무기록 열기
          </button>
        </>
      )}
    </div>
  );
}
