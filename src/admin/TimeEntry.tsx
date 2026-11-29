import { useState } from "react";
import { Field } from "../ui.tsx";
import { localDateTime, normalizeTime } from "./shift-form-time.ts";
export function TimeEntry({
  label,
  value,
  date,
  onChange,
  withDate = false,
}: {
  label: string;
  value: string;
  date: string;
  onChange: (v: string) => void;
  withDate?: boolean;
}) {
  const day = value.includes("T") ? value.split("T")[0] : date,
    time = value.split("T")[1] ?? "";
  const [picker, setPicker] = useState(false);
  return (
    <div className="time-editor">
      {withDate && (
        <Field label={label + " 날짜"}>
          <input
            type="date"
            required
            value={day}
            onChange={(e) => onChange(e.target.value + "T" + time)}
          />
        </Field>
      )}
      <Field label={label}>
        <input
          type={picker ? "time" : "text"}
          inputMode={picker ? undefined : "numeric"}
          step={picker ? 1 : undefined}
          placeholder="18:30"
          value={time}
          required
          pattern={
            picker
              ? undefined
              : "([01]?[0-9]|2[0-3]):?[0-5][0-9](:?[0-5][0-9])?"
          }
          onChange={(e) => onChange(day + "T" + e.target.value)}
          onBlur={() => {
            const t = normalizeTime(time);
            if (t && t !== time) onChange(day + "T" + t);
          }}
        />
      </Field>
      <div className="time-tools">
        <button
          type="button"
          className="text-button"
          onClick={() => {
            const t = normalizeTime(time);
            if (t) onChange(day + "T" + t);
            setPicker(!picker);
          }}
        >
          {picker ? "직접 입력" : "시간 선택"}
        </button>
        <button
          type="button"
          className="text-button"
          onClick={() => onChange(localDateTime(new Date().toISOString()))}
        >
          현재 시각 입력
        </button>
      </div>
    </div>
  );
}
