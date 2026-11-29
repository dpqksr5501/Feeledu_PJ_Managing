import type { Db } from "./database.ts";
import type { ReviewPage, ReviewEvent } from "../shared/types.ts";
export const reviewSelect = `SELECT c.id,c.employee_id,c.action,c.captured_at,c.received_at,c.review_reason,c.status,e.name,d.name AS device_name,cj.job_id,j.name AS job_name FROM clock_events c JOIN employees e ON e.id=c.employee_id JOIN devices d ON d.id=c.device_id LEFT JOIN clock_event_jobs cj ON cj.event_id=c.id LEFT JOIN job_roles j ON j.id=cj.job_id`;
export const reviewOrder = " ORDER BY c.captured_at,c.received_at,c.rowid";

export function pendingPage(db: Db, page: number): ReviewPage {
  const size = 20;
  const total = Number(
    db.prepare("SELECT pending AS n FROM review_totals WHERE id=1").get()!.n,
  );
  const offset =
    Math.min(page, Math.max(0, Math.ceil(total / size) - 1)) * size;
  const items = db
    .prepare(
      reviewSelect +
        " WHERE c.status='pending'" +
        reviewOrder +
        " LIMIT ? OFFSET ?",
    )
    .all(size, offset) as unknown as ReviewEvent[];
  const oldest = offset
    ? String(
        db
          .prepare(
            "SELECT captured_at FROM clock_events WHERE status='pending' ORDER BY captured_at LIMIT 1",
          )
          .get()?.captured_at ?? "",
      )
    : items[0]?.captured_at;
  return { total, offset, items, oldest: oldest || null };
}
