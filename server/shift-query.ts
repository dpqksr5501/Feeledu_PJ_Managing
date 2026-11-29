import type { Shift } from "../shared/types.ts";
import { addDays, dayStart } from "../shared/time.ts";
import type { Db } from "./database.ts";

// Split open and completed shifts so both branches seek by ended_at. A start-only
// index would scan all historical shifts for each recent-week/month request.
// Arguments: rangeEnd, rangeBegin, rangeEnd. Half-open interval [begin,end).
export function shiftRangeSql(withNames = false) {
  const select = `s.*,sj.job_id,j.name AS job_name${withNames ? ",e.name" : ""}`;
  const join = `${withNames ? "JOIN employees e ON e.id=s.employee_id" : ""}
    LEFT JOIN shift_jobs sj ON sj.shift_id=s.id LEFT JOIN job_roles j ON j.id=sj.job_id`;
  const valid = withNames ? "" : "AND s.voided=0";
  return `SELECT ${select} FROM shifts s INDEXED BY shifts_end ${join}
    WHERE s.ended_at IS NULL AND s.started_at<? ${valid}
    UNION ALL
    SELECT ${select} FROM shifts s INDEXED BY shifts_end ${join}
    WHERE s.ended_at>? AND s.started_at<? ${valid}
    ORDER BY started_at ${withNames ? "DESC" : "ASC"}`;
}

export function overlappingShift(
  db: Db,
  employee: string,
  begin: string,
  end: string | null,
  except = "",
) {
  const finish = end ?? "9999-12-31T00:00:00.000Z";
  return (
    db
      .prepare(
        "SELECT id FROM shifts WHERE employee_id=? AND id<>? AND voided=0 AND ended_at IS NULL AND started_at<? LIMIT 1",
      )
      .get(employee, except, finish) ??
    db
      .prepare(
        "SELECT id FROM shifts INDEXED BY shifts_employee_end WHERE employee_id=? AND id<>? AND voided=0 AND ended_at>? AND started_at<? LIMIT 1",
      )
      .get(employee, except, begin, finish)
  );
}

export function periodShifts(
  db: Db,
  from: string,
  to: string,
  employee?: string,
  withNames = false,
) {
  const begin = new Date(dayStart(from)).toISOString(),
    finish = new Date(dayStart(addDays(to, 1))).toISOString();
  if (!employee)
    return db
      .prepare(shiftRangeSql(withNames))
      .all(finish, begin, finish) as unknown as Shift[];
  const select =
    "SELECT s.*,e.name,sj.job_id,j.name AS job_name FROM shifts s JOIN employees e ON e.id=s.employee_id LEFT JOIN shift_jobs sj ON sj.shift_id=s.id LEFT JOIN job_roles j ON j.id=sj.job_id WHERE s.employee_id=? AND s.voided=0 AND ";
  return db
    .prepare(
      select +
        "s.ended_at IS NULL AND s.started_at<? UNION ALL " +
        select +
        "s.ended_at>? AND s.started_at<? ORDER BY started_at DESC",
    )
    .all(employee, finish, employee, begin, finish) as unknown as Shift[];
}
