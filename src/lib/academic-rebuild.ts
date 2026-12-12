import { addDays, monthRange, isoDate } from "./domain";
import { type AnnualPlan, type AcademicDay } from "./academic";
import type { Context } from "./models";

export function datePeriod(
  year: number,
  from: string,
  to: string,
  plan: AnnualPlan,
) {
  if (!isoDate.safeParse(from).success || !isoDate.safeParse(to).success || from < `${year}-03-01` ||
      to > monthRange(`${year + 1}-02`).end || from > to) return [];
  const days: { date: string; conflict: string | null }[] = [];
  for (let date = from; date <= to; date = addDays(date, 1)) {
    const entry = plan.days[date];
    const holiday = plan.holidays[date] || (date.endsWith("-03-01") ? "삼일절" : "");
    const vacation = plan.vacations.find((v) => v.start <= date && date <= v.end);
    days.push({ date, conflict: entry?.name || (entry ? "개별 설정" : "") ||
      holiday || vacation?.name || null });
  }
  return days;
}

export type PeriodAssignment = Pick<AnnualPlan["allocations"][number],
  "eventId" | "date" | "title" | "department">;

export function applyEventPeriods(
  allocations: AnnualPlan["allocations"],
  event: PeriodAssignment,
  grade: number,
  slots: number[],
  area: AnnualPlan["allocations"][number]["areas"][string],
  makeId: () => string,
  classId?: string,
) {
  const selected = new Set(slots);
  const relevant = (row: AnnualPlan["allocations"][number]) =>
    row.eventId === event.eventId && row.date === event.date && row.classId === classId &&
    [...selected].some((period) => row.start <= period && period <= row.end);
  const rows = allocations.flatMap((row) => {
    if (!relevant(row) || !row.areas[grade]) return [row];
    const pieces: AnnualPlan["allocations"] = [];
    for (let period = row.start; period <= row.end; period++) {
      const fields = { ...row.areas };
      if (selected.has(period)) delete fields[grade];
      if (Object.values(fields).some((value) => value !== "없음")) {
        const last = pieces.at(-1);
        if (last?.end === period - 1 &&
            Object.entries(last.areas).length === Object.entries(fields).length &&
            Object.entries(fields).every(([key, value]) => last.areas[key] === value)) {
          last.end = period;
        } else {
          pieces.push({ ...row, id: pieces.length ? makeId() : row.id,
            start: period, end: period, areas: fields });
        }
      }
    }
    return pieces;
  });
  if (area === "없음") return rows;
  let last: AnnualPlan["allocations"][number] | undefined;
  for (const period of [...selected].sort((a, b) => a - b)) {
    if (last?.end === period - 1) {
      last.end = period;
    } else {
      last = { ...event, id: makeId(), classId, start: period, end: period, areas: { [grade]: area } };
      rows.push(last);
    }
  }
  return rows;
}

type CurriculumInput = Pick<Context, "plans" | "hours" | "subjects" | "groups" | "grades">;

export function hoursRange(values: number[]) {
  const min = Math.min(...values), max = Math.max(...values);
  return min === max ? min : `${min}~${max}`;
}

export const creativeTargetAreas = ["자율·자치", "동아리", "진로", "봉사"] as const;
export type CreativeTargetArea = typeof creativeTargetAreas[number];
export type HourTargetArea = "교과" | "창체" | CreativeTargetArea | "학교자율시간";

function curriculumCreativeArea(name: string): CreativeTargetArea | undefined {
  const key = name.replace(/\s/g, "");
  if (/^(자율|자치|자율[·ㆍ]자치)(활동)?$/.test(key)) return "자율·자치";
  if (/^(동아리|(?:학교)?스포츠클럽)(활동)?$/.test(key)) return "동아리";
  if (/^진로(활동)?$/.test(key)) return "진로";
  if (/^봉사(활동)?$/.test(key)) return "봉사";
}

export function curriculumTargets(year: number, context: CurriculumInput) {
  const groups = new Map(context.groups.map(({ id, name }) => [id, name]));
  const subjects = new Map(context.subjects.map((subject) => [subject.id, subject]));
  return context.grades.flatMap((grade) => {
    const plan = context.plans.find((item) => item.cohort_year === year - grade + 1 && item.unit === "hours");
    return [1, 2].map((semester) => {
      const rows = context.hours.filter((row) =>
        row.plan_id === plan?.id && row.grade === grade && row.semester === semester);
      let subject: number | null = null;
      let creative: number | null = null;
      let autonomous: number | null = null;
      const byArea: Partial<Record<CreativeTargetArea, number>> = {};
      let aggregate: number | null = null;
      for (const row of rows) {
        const item = subjects.get(row.subject_id);
        if (!item) continue;
        const group = groups.get(item.group_id) ?? "";
        const name = item.name.replace(/\s/g, "");
        const area = curriculumCreativeArea(item.name);
        if (name === "학교자율시간" || group.replace(/\s/g, "") === "학교자율시간") {
          // Autonomy courses are part of the subject subtotal, not an extra requirement.
          autonomous = (autonomous ?? 0) + row.hours;
          subject = (subject ?? 0) + row.hours;
        } else if (area || /창의적\s*체험\s*활동|^창체$/u.test(group) ||
            /^(창의적체험활동|창체)$/u.test(name)) {
          creative = (creative ?? 0) + row.hours;
          if (area) byArea[area] = (byArea[area] ?? 0) + row.hours;
          else if (/^(창의적체험활동|창체)$/.test(name)) aggregate = (aggregate ?? 0) + row.hours;
        } else {
          subject = (subject ?? 0) + row.hours;
        }
      }
      // An explicitly labelled total is not an additional creative activity.
      return { grade, semester, subject, creative: aggregate ?? creative, byArea, autonomous };
    });
  });
}

export function targetHours(target: ReturnType<typeof curriculumTargets>[number] | undefined, area: HourTargetArea): number | null {
  if (!target) return null;
  if (area === "교과") return target.subject;
  if (area === "창체") return target.creative;
  if (area === "학교자율시간") return null;
  return target.byArea[area] ?? null;
}

export function hourReviewStatus(target: number | null, actual: number,
  scope: { days: number; conflicts: number; unconfigured: number; missingTimetable: number }):
  "unregistered" | "pending" | "short" | "met" {
  if (target === null) return "unregistered";
  if (!scope.days || scope.conflicts || scope.unconfigured || scope.missingTimetable) return "pending";
  return actual < target ? "short" : "met";
}

/** A grade is represented by its classes where available, otherwise its common plan.
 * Never sum the common grade totals together with the class totals. */
export function academicLinkSummary(report: ReturnType<typeof import("./academic").calculateAcademic>,
  targets: ReturnType<typeof curriculumTargets>, semester: number) {
  return report.totals.filter(row => row.semester === semester).map(grade => {
    const classes = report.classTotals.filter(row => row.grade === grade.grade && row.semester === semester);
    const rows = classes.length ? classes : [grade];
    const target = targets.find(t => t.grade === grade.grade && t.semester === semester);
    const registered = [target?.subject, target?.creative].filter(value => value != null).length;
    const sum = (key: "hours" | "calendarPeriods" | "timetablePeriods" | "assumedSubjectPeriods" | "missingTimetable" | "conflicts" | "unconfigured") =>
      rows.reduce((total, row) => total + row[key], 0);
    const periods = sum("hours"), calendarPeriods = sum("calendarPeriods"), timetablePeriods = sum("timetablePeriods");
    const missing = sum("missingTimetable"), conflicts = sum("conflicts"), unconfigured = sum("unconfigured");
    return { grade: grade.grade, classes: classes.length, days: grade.days, registered,
      periods, calendarPeriods, timetablePeriods, assumedSubjectPeriods: sum("assumedSubjectPeriods"), missing, conflicts, unconfigured,
      ready: grade.days > 0 && registered === 2 && missing === 0 && conflicts === 0 && unconfigured === 0 };
  });
}

export function academicEventInTerm(
  event: { start_date: string; end_date: string },
  days: AcademicDay[],
  semester: number,
) {
  return !semester || days.some((day) =>
    day.semester === semester && event.start_date <= day.date && day.date <= event.end_date);
}
