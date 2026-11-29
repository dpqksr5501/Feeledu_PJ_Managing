import { getPolicy, type Db } from "./database.ts";
import { periodShifts } from "./shift-query.ts";
import {
  addDays,
  dayStart,
  seoulDate,
  calendarPeriod,
} from "../shared/time.ts";
import { paidMillisecondsInRange } from "../shared/shift-duration.ts";
import { holidayName } from "../shared/workdays.ts";
import { getHolidays } from "./holidays.ts";
import { attachShiftBreaks } from "./shift-breaks.ts";
import { groupRows } from "./group-rows.ts";
import type {
  AttendanceDay,
  Employee,
  EmployeeAttendance,
  EmployeeCalendarResult,
  WeeklyAttendance,
} from "../shared/types.ts";

function attendancePeriod(
  db: Db,
  anchor = seoulDate(),
  now = Date.now(),
  employeeId?: string,
  mode: "week" | "month" = "week",
): WeeklyAttendance {
  const policy = getPolicy(db);
  const { from, to } = calendarPeriod(anchor, mode, policy.weekStartsOn);
  const begin = dayStart(from),
    finish = dayStart(addDays(to, 1));
  const holidays = getHolidays(db, from, to);
  const newDays = (): AttendanceDay[] =>
    Array.from({ length: (finish - begin) / 86400000 }, (_, i) => {
      const date = addDays(from, i);
      return {
        date,
        completedSeconds: 0,
        liveSeconds: 0,
        holidayName: holidayName(date, holidays, policy),
        segments: [],
      };
    });
  const shifts = attachShiftBreaks(db, periodShifts(db, from, to, employeeId));
  const pending = db
    .prepare(
      "SELECT employee_id," +
        (employeeId ? "substr(datetime(captured_at,'+9 hours'),1,10)" : "''") +
        " AS date,COUNT(*) AS n FROM clock_events WHERE status='pending' AND captured_at>=? AND captured_at<? " +
        (employeeId
          ? "AND employee_id=? GROUP BY employee_id,date"
          : "GROUP BY employee_id"),
    )
    .all(
      new Date(begin).toISOString(),
      new Date(finish).toISOString(),
      ...(employeeId ? [employeeId] : []),
    );
  const counts = new Map<string, number>();
  const dailyCounts = new Map<string, number>();
  for (const row of pending) {
    const id = String(row.employee_id);
    counts.set(id, (counts.get(id) ?? 0) + Number(row.n));
    if (employeeId) dailyCounts.set(String(row.date), Number(row.n));
  }
  const shiftsByEmployee = groupRows(shifts, (shift) => shift.employee_id);
  const employees = (
    db
      .prepare(
        "SELECT id,name,active,weekly_enabled FROM employees " +
          (employeeId ? "WHERE id=? " : "") +
          "ORDER BY name,id",
      )
      .all(...(employeeId ? [employeeId] : [])) as unknown as Employee[]
  )
    .map((employee): EmployeeAttendance => {
      const days = newDays(),
        warnings: string[] = [];
      if (employeeId)
        for (const day of days)
          day.pendingCount = dailyCounts.get(day.date) ?? 0;
      let workingSince: string | null = null;
      for (const shift of shiftsByEmployee.get(employee.id) ?? []) {
        const start = Date.parse(shift.started_at),
          end = shift.ended_at ? Date.parse(shift.ended_at) : now;
        if (!shift.ended_at) workingSince = shift.started_at;
        if (!shift.ended_at && end === start) continue;
        if (
          !Number.isFinite(start) ||
          !Number.isFinite(end) ||
          start > now ||
          end <= start
        ) {
          warnings.push("근무 시각 확인");
          continue;
        }
        if (end - start > 24 * 3600000) {
          warnings.push(shift.ended_at ? "근무시간 확인" : "퇴근 확인 필요");
          continue;
        }
        if (
          !Number.isInteger(shift.break_minutes) ||
          shift.break_minutes < 0 ||
          shift.break_minutes * 60000 >= end - start
        ) {
          warnings.push("휴게시간 확인");
          continue;
        }
        const first = Math.max(0, Math.floor((start - begin) / 86400000));
        const until = Math.min(
          days.length,
          Math.ceil((Math.min(end, now) - begin) / 86400000),
        );
        for (let index = first; index < until; index++) {
          const day = days[index];
          const midnight = begin + index * 86400000;
          const left = Math.max(start, midnight),
            right = Math.min(end, now, midnight + 86400000);
          if (right <= left) continue;
          const seconds =
            paidMillisecondsInRange(shift, left, right, now) / 1000;
          if (shift.ended_at) day.completedSeconds += seconds;
          else day.liveSeconds += seconds;
          day.segments.push({
            shiftId: shift.id,
            ...(shift.job_name ? { jobName: shift.job_name } : {}),
            startedAt: new Date(left).toISOString(),
            endedAt: new Date(right).toISOString(),
            seconds,
            breakSeconds: (right - left) / 1000 - seconds,
            ongoing: !shift.ended_at,
          });
        }
      }
      const completedSeconds = days.reduce(
          (sum, d) => sum + d.completedSeconds,
          0,
        ),
        liveSeconds = days.reduce((sum, d) => sum + d.liveSeconds, 0);
      const threshold =
        mode === "week" && policy.weeklyEnabled && employee.weekly_enabled
          ? policy.weeklyThresholdHours * 3600
          : null;
      return {
        id: employee.id,
        name: employee.name,
        active: !!employee.active,
        days,
        completedSeconds,
        liveSeconds,
        workedDays: days.filter((d) => d.completedSeconds + d.liveSeconds > 0)
          .length,
        pendingCount: counts.get(employee.id) ?? 0,
        warnings: [...new Set(warnings)],
        workingSince,
        weeklyEligible: !!(
          policy.confirmed &&
          threshold &&
          completedSeconds >= threshold
        ),
        weeklyThresholdSeconds: threshold,
      };
    })
    .filter(
      (e) =>
        employeeId ||
        e.active ||
        e.completedSeconds ||
        e.liveSeconds ||
        e.pendingCount ||
        e.workingSince,
    );
  const days = newDays();
  for (const employee of employees)
    employee.days.forEach((day, i) => {
      days[i].completedSeconds += day.completedSeconds;
      days[i].liveSeconds += day.liveSeconds;
    });
  return {
    from,
    to,
    generatedAt: new Date(now).toISOString(),
    weekStartsOn: policy.weekStartsOn,
    policyConfirmed: policy.confirmed,
    employees,
    days,
    completedSeconds: employees.reduce((sum, e) => sum + e.completedSeconds, 0),
    liveSeconds: employees.reduce((sum, e) => sum + e.liveSeconds, 0),
    workingCount: employees.filter((e) => e.workingSince && !e.warnings.length)
      .length,
    attentionCount: employees.reduce(
      (sum, e) => sum + e.pendingCount + e.warnings.length,
      0,
    ),
  };
}

export function attendanceWeek(
  db: Db,
  anchor = seoulDate(),
  now = Date.now(),
): WeeklyAttendance {
  return attendancePeriod(db, anchor, now);
}
export function employeeCalendar(
  db: Db,
  id: string,
  anchor: string,
  mode: "week" | "month",
  now = Date.now(),
): EmployeeCalendarResult | null {
  const result = attendancePeriod(db, anchor, now, id, mode);
  const person = result.employees[0];
  if (!person) return null;
  const { days, completedSeconds, liveSeconds, pendingCount, warnings } =
    person;
  return {
    from: result.from,
    to: result.to,
    weekStartsOn: result.weekStartsOn,
    person: { days, completedSeconds, liveSeconds, pendingCount, warnings },
  };
}
