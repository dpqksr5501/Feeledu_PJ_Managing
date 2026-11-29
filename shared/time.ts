const OFFSET = 9 * 60 * 60 * 1000;
export function seoulDate(value: string | number | Date = Date.now()): string {
  return new Date(new Date(value).getTime() + OFFSET)
    .toISOString()
    .slice(0, 10);
}
export function dayStart(date: string): number {
  return Date.parse(`${date}T00:00:00+09:00`);
}
export function addDays(date: string, count: number): string {
  return seoulDate(dayStart(date) + count * 86400000);
}
export function weekStart(date: string, startsOn = 1): string {
  const weekday = new Date(`${date}T12:00:00Z`).getUTCDay();
  return addDays(date, -((weekday - startsOn + 7) % 7));
}
export function weekday(date: string): number {
  return new Date(`${date}T12:00:00Z`).getUTCDay();
}
export function formatTime(value: string | null): string {
  return value
    ? new Intl.DateTimeFormat("ko-KR", {
        timeZone: "Asia/Seoul",
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
      }).format(new Date(value))
    : "근무 중";
}
export function money(value: number): string {
  return Math.round(value).toLocaleString("ko-KR") + "원";
}
export function hours(seconds: number): string {
  return (
    (seconds / 3600).toLocaleString("ko-KR", { maximumFractionDigits: 2 }) +
    "시간"
  );
}

export function calendarPeriod(
  anchor: string,
  mode: "week" | "month",
  startsOn: number,
  offset = 0,
) {
  if (mode === "week") {
    const from = addDays(weekStart(anchor, startsOn), offset * 7);
    return { from, to: addDays(from, 6) };
  }
  const first = new Date(anchor.slice(0, 7) + "-01T12:00:00Z");
  first.setUTCMonth(first.getUTCMonth() + offset);
  const from = first.toISOString().slice(0, 10);
  first.setUTCMonth(first.getUTCMonth() + 1);
  return { from, to: addDays(first.toISOString().slice(0, 10), -1) };
}

export function relativePeriodLabel(
  date: string,
  mode: "week" | "month",
  startsOn: number,
  today: string,
) {
  const monthIndex = (value: string) =>
    Number(value.slice(0, 4)) * 12 + Number(value.slice(5, 7));
  const offset =
    mode === "week"
      ? (dayStart(weekStart(date, startsOn)) -
          dayStart(weekStart(today, startsOn))) /
        (7 * 86400000)
      : monthIndex(date) - monthIndex(today);
  if (offset === 0) return mode === "week" ? "이번 주" : "이번 달";
  if (offset === -1) return mode === "week" ? "지난주" : "지난달";
  if (offset === 1) return mode === "week" ? "다음 주" : "다음 달";
  return `${Math.abs(offset)}${mode === "week" ? "주" : "개월"} ${offset < 0 ? "전" : "후"}`;
}

export function duration(seconds: number) {
  if (seconds > 0 && seconds < 60) return "1분 미만";
  const minutes = Math.floor(seconds / 60),
    h = Math.floor(minutes / 60),
    m = minutes % 60;
  return h ? `${h}시간${m ? ` ${m}분` : ""}` : `${m}분`;
}
