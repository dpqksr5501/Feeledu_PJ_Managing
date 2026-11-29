import { randomUUID } from "node:crypto";
import type { Policy } from "../shared/types.ts";
import { DEFAULT_JOB_ID, DEFAULT_JOB_NAME } from "../shared/jobs.ts";
export type SqlValue = string | number | null;
export interface Db {
  prepare(sql: string): {
    get(...args: SqlValue[]): Record<string, unknown> | undefined;
    all(...args: SqlValue[]): Record<string, unknown>[];
    run(...args: SqlValue[]): unknown;
  };
  exec(sql: string): unknown;
  close(): void;
  transactionSync?<T>(fn: () => T): T;
}
export const defaultPolicy: Policy = {
  academyName: "필에듀",
  weeklyEnabled: true,
  weeklyThresholdHours: 15,
  weeklyCapHours: 40,
  weeklyDivisor: 5,
  weekStartsOn: 1,
  holidayMultiplier: 1.5,
  holidayWeekdays: [],
  nightEnabled: true,
  nightPremiumRate: 0.5,
  confirmed: false,
};
export function initializeDb(db: Db) {
  const versionTable = db
    .prepare(
      "SELECT name FROM sqlite_master WHERE type='table' AND name='schema_version'",
    )
    .get();
  if (versionTable) {
    const version = db
      .prepare("SELECT MAX(version) AS n FROM schema_version")
      .get() as { n: number };
    if (version.n > 7) {
      db.close();
      throw new Error(
        "이 데이터베이스는 더 최신 앱 버전으로 생성됐습니다. 앱을 업데이트해 주세요.",
      );
    }
  }
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_version (version INTEGER PRIMARY KEY);
    INSERT OR IGNORE INTO schema_version VALUES(1);
    CREATE TABLE IF NOT EXISTS admins (
      id TEXT PRIMARY KEY, username TEXT UNIQUE NOT NULL, name TEXT NOT NULL,
      password_hash TEXT NOT NULL, role TEXT NOT NULL CHECK(role IN ('owner','manager')),
      active INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS sessions (token_hash TEXT PRIMARY KEY, admin_id TEXT NOT NULL REFERENCES admins(id), expires_at TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS employees (
      id TEXT PRIMARY KEY, name TEXT NOT NULL, phone_last4 TEXT NOT NULL,
      active INTEGER NOT NULL DEFAULT 1, note TEXT NOT NULL DEFAULT '',
      weekly_enabled INTEGER NOT NULL DEFAULT 1, holiday_multiplier REAL,
      created_at TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS rates (
      id TEXT PRIMARY KEY, employee_id TEXT NOT NULL REFERENCES employees(id),
      effective_from TEXT NOT NULL, hourly_rate INTEGER NOT NULL CHECK(hourly_rate > 0),
      reason TEXT NOT NULL, created_at TEXT NOT NULL,
      UNIQUE(employee_id,effective_from));
    CREATE TABLE IF NOT EXISTS devices (
      id TEXT PRIMARY KEY, name TEXT NOT NULL, token_hash TEXT UNIQUE NOT NULL,
      active INTEGER NOT NULL DEFAULT 1, last_seen TEXT, created_at TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS pairing_codes (code_hash TEXT PRIMARY KEY, name TEXT NOT NULL, expires_at TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS shifts (
      id TEXT PRIMARY KEY, employee_id TEXT NOT NULL REFERENCES employees(id),
      started_at TEXT NOT NULL, ended_at TEXT, break_minutes INTEGER NOT NULL DEFAULT 0,
      source TEXT NOT NULL, note TEXT NOT NULL DEFAULT '', revision INTEGER NOT NULL DEFAULT 1,
      voided INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL);
    CREATE UNIQUE INDEX IF NOT EXISTS one_open_shift ON shifts(employee_id) WHERE ended_at IS NULL AND voided=0;
    CREATE INDEX IF NOT EXISTS shifts_dates ON shifts(started_at,ended_at);
    CREATE TABLE IF NOT EXISTS clock_events (
      id TEXT PRIMARY KEY, device_id TEXT NOT NULL REFERENCES devices(id),
      employee_id TEXT NOT NULL REFERENCES employees(id), action TEXT NOT NULL,
      captured_at TEXT NOT NULL, received_at TEXT NOT NULL,
      status TEXT NOT NULL, review_reason TEXT NOT NULL DEFAULT '',
      fingerprint TEXT NOT NULL, shift_id TEXT REFERENCES shifts(id));
    CREATE TABLE IF NOT EXISTS settings (id INTEGER PRIMARY KEY CHECK(id=1), json TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS holidays (id TEXT PRIMARY KEY, date TEXT UNIQUE NOT NULL, name TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS adjustments (
      id TEXT PRIMARY KEY, employee_id TEXT NOT NULL REFERENCES employees(id), date TEXT NOT NULL,
      amount INTEGER NOT NULL, reason TEXT NOT NULL, created_at TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS settlements (
      id TEXT PRIMARY KEY, date_from TEXT NOT NULL, date_to TEXT NOT NULL, version INTEGER NOT NULL,
      total INTEGER NOT NULL, snapshot TEXT NOT NULL, fingerprint TEXT NOT NULL,
      created_at TEXT NOT NULL, created_by TEXT NOT NULL REFERENCES admins(id), reason TEXT NOT NULL,
      UNIQUE(date_from,date_to,version));
    CREATE TABLE IF NOT EXISTS audit (
      id TEXT PRIMARY KEY, actor TEXT NOT NULL, action TEXT NOT NULL, target TEXT NOT NULL,
      detail TEXT NOT NULL, created_at TEXT NOT NULL);
  `);
  db.prepare("INSERT OR IGNORE INTO settings VALUES(1,?)").run(
    JSON.stringify(defaultPolicy),
  );
  transaction(db, () => {
    const columns = db.prepare("PRAGMA table_info(employees)").all();
    if (
      !db
        .prepare("PRAGMA table_info(sessions)")
        .all()
        .some((column) => column.name === "shared_tablet")
    )
      db.exec(
        "ALTER TABLE sessions ADD COLUMN shared_tablet INTEGER NOT NULL DEFAULT 0",
      );
    if (!columns.some((column) => column.name === "revision"))
      db.exec(
        "ALTER TABLE employees ADD COLUMN revision INTEGER NOT NULL DEFAULT 1",
      );
    db.prepare("INSERT OR IGNORE INTO schema_version VALUES(2)").run();
  });
  transaction(db, () => {
    db.exec(`CREATE TABLE IF NOT EXISTS day_rates (
      id TEXT PRIMARY KEY, employee_id TEXT NOT NULL REFERENCES employees(id),
      date TEXT NOT NULL, hourly_rate INTEGER NOT NULL CHECK(hourly_rate > 0),
      reason TEXT NOT NULL, created_at TEXT NOT NULL, UNIQUE(employee_id,date));`);
    db.prepare("INSERT OR IGNORE INTO schema_version VALUES(3)").run();
  });
  transaction(db, () => {
    db.exec(`CREATE TABLE IF NOT EXISTS holiday_calendars (
      year INTEGER PRIMARY KEY, synced_at TEXT, attempted_at TEXT, checked_at TEXT,
      error TEXT NOT NULL DEFAULT '', fingerprint TEXT NOT NULL DEFAULT '',
      pending_json TEXT, pending_hash TEXT);
      CREATE TABLE IF NOT EXISTS official_holidays (
      date TEXT PRIMARY KEY, name TEXT NOT NULL, year INTEGER NOT NULL REFERENCES holiday_calendars(year));`);
    db.prepare("INSERT OR IGNORE INTO schema_version VALUES(4)").run();
  });
  // Additive indexes are safe to recreate when restoring an older backup.
  transaction(db, () => {
    db.exec(`CREATE TABLE IF NOT EXISTS shift_breaks (
      shift_id TEXT NOT NULL REFERENCES shifts(id) ON DELETE CASCADE,
      started_at TEXT NOT NULL, ended_at TEXT NOT NULL,
      PRIMARY KEY(shift_id,started_at), CHECK(ended_at>started_at));`);
    db.prepare("INSERT OR IGNORE INTO schema_version VALUES(5)").run();
  });
  transaction(db, () => {
    db.exec(`
      CREATE TABLE IF NOT EXISTS job_roles (
        id TEXT PRIMARY KEY, name TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1)),
        revision INTEGER NOT NULL DEFAULT 1);
      CREATE UNIQUE INDEX IF NOT EXISTS active_job_name ON job_roles(name COLLATE NOCASE) WHERE active=1;
      CREATE TABLE IF NOT EXISTS employee_jobs (
        employee_id TEXT NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
        job_id TEXT NOT NULL REFERENCES job_roles(id), active INTEGER NOT NULL CHECK(active IN (0,1)),
        is_default INTEGER NOT NULL CHECK(is_default IN (0,1) AND is_default<=active),
        PRIMARY KEY(employee_id,job_id));
      CREATE UNIQUE INDEX IF NOT EXISTS employee_default_job ON employee_jobs(employee_id) WHERE is_default=1;
      CREATE INDEX IF NOT EXISTS employee_jobs_by_role ON employee_jobs(job_id,active);
      CREATE TABLE IF NOT EXISTS job_rates (
        id TEXT PRIMARY KEY, job_id TEXT NOT NULL REFERENCES job_roles(id),
        employee_id TEXT,
        kind TEXT NOT NULL CHECK(kind IN ('monthly','day')), date TEXT NOT NULL,
        hourly_rate INTEGER CHECK(hourly_rate BETWEEN 1 AND 1000000),
        reason TEXT NOT NULL, revision INTEGER NOT NULL DEFAULT 1,
        CHECK(employee_id IS NOT NULL OR kind='monthly'),
        CHECK(hourly_rate IS NOT NULL OR (employee_id IS NOT NULL AND kind='monthly')),
        FOREIGN KEY(employee_id,job_id) REFERENCES employee_jobs(employee_id,job_id) ON DELETE CASCADE);
      CREATE UNIQUE INDEX IF NOT EXISTS job_default_rates ON job_rates(job_id,date) WHERE employee_id IS NULL;
      CREATE UNIQUE INDEX IF NOT EXISTS job_person_rates ON job_rates(employee_id,job_id,kind,date) WHERE employee_id IS NOT NULL;
      CREATE INDEX IF NOT EXISTS job_rates_by_date ON job_rates(date,kind);
      CREATE INDEX IF NOT EXISTS job_rate_history ON job_rates(job_id,employee_id,kind,date);
      CREATE TABLE IF NOT EXISTS shift_jobs (
        shift_id TEXT PRIMARY KEY REFERENCES shifts(id) ON DELETE CASCADE,
        job_id TEXT NOT NULL REFERENCES job_roles(id));
      CREATE TABLE IF NOT EXISTS clock_event_jobs (
        event_id TEXT PRIMARY KEY REFERENCES clock_events(id) ON DELETE CASCADE,
        job_id TEXT, expected_shift_id TEXT);
      CREATE INDEX IF NOT EXISTS clock_pending_by_employee ON clock_events(employee_id,captured_at,received_at) WHERE status='pending';
      CREATE INDEX IF NOT EXISTS clock_pending_by_device ON clock_events(device_id,captured_at,received_at) WHERE status='pending';
    `);
    seedDefaultJob(db);
    db.prepare("INSERT OR IGNORE INTO schema_version VALUES(6)").run();
    db.exec(
      "CREATE TABLE IF NOT EXISTS review_evidence (event_id TEXT PRIMARY KEY REFERENCES clock_events(id) ON DELETE CASCADE, reason_code TEXT NOT NULL, shift_id TEXT, shift_start TEXT, predecessor_id TEXT)",
    );
    // Derived locally, including during snapshot restore. Normal accepted punches do not write this counter.
    db.exec(`CREATE TABLE IF NOT EXISTS review_totals (id INTEGER PRIMARY KEY CHECK(id=1), pending INTEGER NOT NULL CHECK(pending>=0));
      CREATE TRIGGER IF NOT EXISTS review_pending_insert AFTER INSERT ON clock_events WHEN NEW.status='pending'
        BEGIN UPDATE review_totals SET pending=pending+1 WHERE id=1; END;
      CREATE TRIGGER IF NOT EXISTS review_pending_delete AFTER DELETE ON clock_events WHEN OLD.status='pending'
        BEGIN UPDATE review_totals SET pending=pending-1 WHERE id=1; END;
      CREATE TRIGGER IF NOT EXISTS review_pending_update AFTER UPDATE OF status ON clock_events
        WHEN OLD.status<>NEW.status AND (OLD.status='pending' OR NEW.status='pending')
        BEGIN UPDATE review_totals SET pending=pending+CASE WHEN NEW.status='pending' THEN 1 ELSE -1 END WHERE id=1; END;`);
    if (!db.prepare("SELECT id FROM review_totals WHERE id=1").get())
      db.exec(
        "INSERT INTO review_totals SELECT 1,COUNT(*) FROM clock_events WHERE status='pending'",
      );
    db.prepare("INSERT OR IGNORE INTO schema_version VALUES(7)").run();
  });
  // Only pending events enter this index; accepted history costs no index writes.
  db.exec(`
    CREATE INDEX IF NOT EXISTS shifts_end ON shifts(ended_at,started_at);
    CREATE INDEX IF NOT EXISTS shifts_employee_end ON shifts(employee_id,ended_at,started_at) WHERE voided=0;
    CREATE INDEX IF NOT EXISTS clock_pending ON clock_events(captured_at,received_at,employee_id) WHERE status='pending';
    CREATE INDEX IF NOT EXISTS audit_recent ON audit(created_at DESC);
    CREATE INDEX IF NOT EXISTS audit_action_recent ON audit(action,created_at DESC);
    CREATE INDEX IF NOT EXISTS adjustments_date ON adjustments(date);
    CREATE INDEX IF NOT EXISTS day_rates_date ON day_rates(date);
    CREATE INDEX IF NOT EXISTS rates_effective ON rates(effective_from);
  `);
  return db;
}

export function seedDefaultJob(db: Db) {
  db.prepare("INSERT OR IGNORE INTO job_roles(id,name) VALUES(?,?)").run(
    DEFAULT_JOB_ID,
    DEFAULT_JOB_NAME,
  );
}

export function transaction<T>(db: Db, fn: () => T): T {
  if (db.transactionSync) return db.transactionSync(fn);
  db.exec("BEGIN IMMEDIATE");
  try {
    const result = fn();
    db.exec("COMMIT");
    return result;
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}
export function audit(
  db: Db,
  actor: string,
  action: string,
  target: string,
  detail: unknown,
) {
  db.prepare("INSERT INTO audit VALUES(?,?,?,?,?,?)").run(
    randomUUID(),
    actor,
    action,
    target,
    JSON.stringify(detail),
    new Date().toISOString(),
  );
}
export function getPolicy(db: Db): Policy {
  return {
    ...defaultPolicy,
    ...JSON.parse(
      (
        db.prepare("SELECT json FROM settings WHERE id=1").get() as {
          json: string;
        }
      ).json,
    ),
  };
}
