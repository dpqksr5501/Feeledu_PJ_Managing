import { ChevronLeft, ChevronRight } from "lucide-react";
import { relativePeriodLabel, seoulDate } from "../../shared/time.ts";

export default function PeriodNavigation({
  mode,
  from,
  to,
  startsOn,
  onMove,
  onCurrent,
}: {
  mode: "week" | "month";
  from: string;
  to: string;
  startsOn: number;
  onMove: (offset: number) => void;
  onCurrent: () => void;
}) {
  const today = seoulDate();
  return (
    <div className="period-navigation" role="group" aria-label="조회 기간 이동">
      <button
        className="icon-button"
        aria-label="이전 기간"
        onClick={() => onMove(-1)}
      >
        <ChevronLeft size={18} />
      </button>
      <strong aria-live="polite" aria-atomic="true">
        {relativePeriodLabel(from, mode, startsOn, today)}
      </strong>
      <button
        className="icon-button"
        aria-label="다음 기간"
        onClick={() => onMove(1)}
      >
        <ChevronRight size={18} />
      </button>
      {(today < from || to < today) && (
        <button className="text-button" onClick={onCurrent}>
          {mode === "week" ? "이번 주로" : "이번 달로"}
        </button>
      )}
    </div>
  );
}
