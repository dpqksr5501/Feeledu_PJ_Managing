export const localDateTime = (value: string) =>
  new Date(Date.parse(value) + 9 * 3600000).toISOString().slice(0, 19);

export function normalizeTime(raw: string) {
  const m =
    /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(raw) ??
    /^(\d{1,2})(\d{2})(\d{2})?$/.exec(raw);
  if (!m || Number(m[1]) > 23 || Number(m[2]) > 59 || Number(m[3] ?? 0) > 59)
    return null;
  return m[1].padStart(2, "0") + ":" + m[2] + (m[3] ? ":" + m[3] : "");
}

export function toShiftInstant(value: string, original?: string | null) {
  if (!value) return null;
  // Editing a note/break must not round an existing server timestamp.
  const [day, time] = value.split("T");
  const parsed = normalizeTime(time ?? "");
  if (!parsed) return null;
  const normalized =
    day + "T" + (parsed.length === 5 ? parsed + ":00" : parsed);
  if (original && normalized === localDateTime(original)) return original;
  if (!/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d$/.test(normalized))
    return null;
  const timestamp = Date.parse(normalized + "+09:00");
  return Number.isFinite(timestamp) ? new Date(timestamp).toISOString() : null;
}
