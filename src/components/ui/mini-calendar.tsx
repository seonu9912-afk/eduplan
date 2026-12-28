"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { monthRange } from "@/lib/domain";
import { scheduleDates, shiftScheduleDate } from "@/lib/schedule-dates";
import "./mini-calendar.css";

const WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"] as const;

export function MiniCalendar({
  month,
  onMonthChange,
  today,
  selectedDate,
  onSelectDate,
  minDate,
  maxDate,
  inWeekDates,
  holidayDates,
  markedDates,
  ariaLabel = "월간 날짜 선택",
  compact = false,
  className = "",
}: {
  month: string;
  onMonthChange: (nextMonth: string) => void;
  today: string;
  selectedDate?: string | null;
  onSelectDate?: (day: string) => void;
  minDate?: string;
  maxDate?: string;
  inWeekDates?: readonly string[];
  holidayDates?: ReadonlySet<string>;
  markedDates?: ReadonlySet<string>;
  ariaLabel?: string;
  compact?: boolean;
  className?: string;
}) {
  const range = monthRange(month);
  const dates = scheduleDates(`${month}-01`, "month");
  const canPrev = !minDate || range.start > minDate;
  const canNext = !maxDate || range.end < maxDate;
  const inWeekSet = inWeekDates ? new Set(inWeekDates) : null;

  return (
    <section
      className={["official-work-mini ep-mini-calendar", compact ? "ep-mini-calendar--compact" : "", className]
        .filter(Boolean)
        .join(" ")}
      aria-label={ariaLabel}
    >
      <div className="official-work-mini-heading">
        <button
          type="button"
          aria-label="미니 달력 이전 달"
          disabled={!canPrev}
          onClick={() =>
            onMonthChange(shiftScheduleDate(`${month}-01`, "month", -1).slice(0, 7))
          }
        >
          <ChevronLeft size={16} />
        </button>
        <h3>
          {month.slice(0, 4)}년 {Number(month.slice(5))}월
        </h3>
        <button
          type="button"
          aria-label="미니 달력 다음 달"
          disabled={!canNext}
          onClick={() =>
            onMonthChange(shiftScheduleDate(`${month}-01`, "month", 1).slice(0, 7))
          }
        >
          <ChevronRight size={16} />
        </button>
      </div>
      <div className="official-work-mini-grid">
        {WEEKDAYS.map((day) => (
          <span key={day} className="mini-weekday">
            {day}
          </span>
        ))}
        {dates.map((day) => {
          const disabled = Boolean(
            (minDate && day < minDate) || (maxDate && day > maxDate),
          );
          const marked = markedDates?.has(day) ?? false;
          const isHoliday = holidayDates?.has(day) ?? false;
          const isSelected = Boolean(selectedDate && day === selectedDate);
          return (
            <button
              type="button"
              key={day}
              disabled={disabled || !onSelectDate}
              data-in-week={inWeekSet?.has(day) ? "" : undefined}
              data-day-kind={isHoliday ? "holiday" : undefined}
              data-adjacent={!day.startsWith(month) ? "" : undefined}
              data-marked={marked ? "true" : undefined}
              aria-current={day === today ? "date" : undefined}
              aria-pressed={onSelectDate ? isSelected : undefined}
              aria-label={`${day} 날짜 선택`}
              onClick={() => onSelectDate?.(day)}
            >
              <time dateTime={day}>{Number(day.slice(8))}</time>
            </button>
          );
        })}
      </div>
    </section>
  );
}
