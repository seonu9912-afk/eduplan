import { addDays, monthRange, isoDate } from "./domain";
import { type AnnualPlan, type AcademicDay } from "./academic";
import type { Context } from "./models";
import { catalogAcademicArea, type ActivityMetadata } from "./curriculum-activity-link";
import { curriculumPublicationForTerm } from "./school-publications";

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

type CurriculumInput = Pick<Context, "plans" | "hours" | "subjects" | "groups" | "grades" | "curriculumPublications"> & {
  semesters?: Pick<Context["semesters"][number],"number"|"end_date">[];
  operations?: {designs?: NonNullable<Context["operations"]>["designs"]};
};

export function hoursRange(values: number[]) {
  const min = Math.min(...values), max = Math.max(...values);
  return min === max ? min : `${min}~${max}`;
}

export const creativeTargetAreas = ["자율·자치", "동아리", "진로", "봉사"] as const;
export type CreativeTargetArea = typeof creativeTargetAreas[number];
export type HourTargetArea = "교과" | "창체" | CreativeTargetArea | "학교자율시간";

export type CurriculumHourTarget = {
  grade:number;semester:number;subject:number|null;creative:number|null;autonomous:number|null;
  byArea:Partial<Record<CreativeTargetArea,number>>;
  source?: "draft"|"published"|"none";
  unassignedCreativeHours?:number;
};
export function curriculumTargets(year: number, context: CurriculumInput):CurriculumHourTarget[] {
  return context.grades.flatMap(grade=>{
    const plan=context.plans.find(p=>p.cohort_year===year-grade+1&&p.unit==="hours");
    const doc=plan?context.operations?.designs?.[plan.id]:undefined;
    return [1,2].map(semester=>{
      const publication=curriculumPublicationForTerm(context.curriculumPublications??[],year,grade,context.semesters?.find(t=>t.number===semester)?.end_date);
      const draftRows=context.hours.filter(h=>h.plan_id===plan?.id&&h.grade===grade&&h.semester===semester);
      // A saved draft with its matching metadata may be used for planning.
      // Otherwise prefer an immutable publication, never mix its areas with draft hours.
      const published=!!publication&&!(doc&&draftRows.length);
      const rows=published?(publication!.unit==="credits"?[]:publication!.hours.filter(h=>h.grade===grade&&h.semester===semester)):draftRows;
      const metadata:ActivityMetadata|undefined|null=published?publication!.design:doc;
      let subject:number|null=null, creative:number|null=null, autonomous:number|null=null, aggregate:number|null=null;
      let unassignedCreativeHours=0;
      const byArea:Partial<Record<CreativeTargetArea,number>>={};
      for(const row of rows){
        const item=context.subjects.find(s=>s.id===row.subject_id);
        const name=(published?publication!.subject_names?.[row.subject_id]:undefined)??item?.name??"";
        const area=catalogAcademicArea(context,row.subject_id,metadata,name);
        if(/^(창의적체험활동|창체)$/.test(name.replace(/\s/g,""))&&area===null){
          aggregate=(aggregate??0)+row.hours;
          continue;
        }
        if(area==="학교자율시간")autonomous=(autonomous??0)+row.hours;
        else if(area===null||area==="자율"||area==="자율·자치"||area==="동아리"||area==="진로"||area==="봉사"){
          creative=(creative??0)+row.hours;
          if(area===null)unassignedCreativeHours+=row.hours;
          else {const key=area==="자율"?"자율·자치":area;byArea[key]=(byArea[key]??0)+row.hours;}
        }else if(area==="교과")subject=(subject??0)+row.hours;
      }
      return {grade,semester,subject,creative:aggregate??creative,byArea,autonomous,source:published?"published":draftRows.length?"draft":"none",unassignedCreativeHours};
    });
  });
}

export function targetHours(target: ReturnType<typeof curriculumTargets>[number] | undefined, area: HourTargetArea): number | null {
  if (!target) return null;
  if (area === "교과") return target.subject;
  if (area === "창체") return target.creative;
  if (area === "학교자율시간") return target.autonomous;
  // A known partial area sum is not a complete validation target.
  return target.unassignedCreativeHours ? null : target.byArea[area] ?? null;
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
