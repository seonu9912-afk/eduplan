import type { AssessmentItem, TeachingDocument, TeachingUnit } from "./teaching";
import type { AuthoringIssue } from "./teaching-authoring";

type Period = Pick<AssessmentItem, "period" | "start" | "end">;
const monthNumber = "(1[0-2]|0?[1-9])";
const rangePattern = new RegExp("^" + monthNumber + "\\s*월?\\s*[~～〜–—-]\\s*" + monthNumber + "\\s*월(?:\\s*중)?$");
const singlePattern = new RegExp("^" + monthNumber + "\\s*월(?:\\s*(?:중|초|말|[1-5]\\s*주(?:차)?))?$");
const flexible = /수시|상시|학기\s*중|연중|미정|추후|협의/;

function monthSpan(first: number, last: number): number[] {
  const result = [first];
  while (result.at(-1) !== last && result.length < 12)
    result.push(result.at(-1)! % 12 + 1);
  return result;
}

/** Recognise only clear monthly plans. Do not infer a month from open-ended prose. */
export function parsePlannedMonths(value: string): number[] | null {
  const text = value.normalize("NFKC").trim();
  const range = rangePattern.exec(text);
  if (range) return monthSpan(Number(range[1]), Number(range[2]));
  const single = singlePattern.exec(text);
  if (single) return [Number(single[1])];
  if (/[、,·]/.test(text)) {
    const parts = text.split(/[、,·]/).map(part => singlePattern.exec(part.trim()));
    if (parts.every(part => part !== null))
      return [...new Set(parts.map(part => Number(part![1])))];
  }
  return null;
}

function datedMonths(start: string, end: string): number[] | null {
  if (!/^\d{4}-(0[1-9]|1[0-2])-\d{2}$/.test(start)) return null;
  const last = end || start;
  if (!/^\d{4}-(0[1-9]|1[0-2])-\d{2}$/.test(last) || last < start) return null;
  const span = (Number(last.slice(0, 4)) - Number(start.slice(0, 4))) * 12
    + Number(last.slice(5, 7)) - Number(start.slice(5, 7));
  if (span < 0 || span >= 12) return null;
  return monthSpan(Number(start.slice(5, 7)), Number(last.slice(5, 7)));
}

/** Written assessment period takes precedence over optional legacy dates. */
export function assessmentPlannedMonths(item: Period): number[] | null {
  return item.period.trim() ? parsePlannedMonths(item.period) : datedMonths(item.start, item.end);
}

/** A long unit can cover several months; it is not an exact assessment date. */
export function lessonPlannedMonths(unit: Pick<TeachingUnit, "period" | "start" | "end" | "month">): number[] | null {
  if (flexible.test(unit.period)) return null;
  const written = parsePlannedMonths(unit.period);
  const dated = datedMonths(unit.start, unit.end);
  // A generated week may straddle two months. Keep both possible months.
  if (written && /\d\s*주(?:차)?\s*$/.test(unit.period) && dated?.includes(written[0]))
    return [...new Set([...written, ...dated])];
  if (written) return written;
  if (dated) return dated;
  return unit.month ? parsePlannedMonths(/^\d{1,2}$/.test(unit.month.trim()) ? unit.month.trim() + "월" : unit.month) : null;
}

export type MonthRelation = "within" | "overlap" | "outside" | "unknown";
export function comparePlannedMonths(planned: number[] | null, lesson: number[] | null): MonthRelation {
  if (!planned?.length || !lesson?.length) return "unknown";
  if (lesson.every(month => planned.includes(month))) return "within";
  return lesson.some(month => planned.includes(month)) ? "overlap" : "outside";
}
export const monthLabels = (months: number[]) => months.map(month => month + "월").join(", ");

/** Only a performance assessment's implementation links are compared.
 * Broad periods with any overlap, unclear periods and prep/feedback are not
 * treated as a definite mismatch. No timetable or class-hour data is used. */
export function assessmentPlanTimingIssues(doc: TeachingDocument): AuthoringIssue[] {
  const issues: AuthoringIssue[] = [];
  for (const evaluation of doc.evaluations) {
    for (const item of evaluation.items.filter(item => item.type === "수행평가")) {
      const add = (message: string, unitId?: string) => issues.push({
        level: "확인 필요", section: "평가계획", assessment_id: item.id,
        semester: evaluation.semester, ...(unitId ? { unit_id: unitId } : {}),
        message: `${item.name || "이름 없는 평가"}: ${message}`,
      });
      const implementation = doc.units.filter(unit =>
        unit.assessment_links?.some(link => link.assessment_id === item.id && link.phase === "실시"));
      if (!implementation.length) {
        const anyLink=doc.units.some(unit=>unit.assessment_links?.some(link=>link.assessment_id===item.id));
        add(anyLink?"교수학습계획에 평가 실시가 연결되지 않았습니다.":"연결된 수업이 없습니다. 교수학습계획에 평가 실시를 연결하세요.");
        continue;
      }
      const planned = assessmentPlannedMonths(item);
      if (!planned) continue;
      for (const unit of implementation) {
        const months = lessonPlannedMonths(unit);
        if (comparePlannedMonths(planned, months) === "outside" && months)
          add(`평가 예정 시기 ${monthLabels(planned)}와 교수학습계획 실시 시기 ${monthLabels(months)}가 일치하지 않습니다. 두 계획의 시기를 확인하세요.`, unit.id);
      }
    }
  }
  return issues;
}

export type AssessmentMonthRange={first:number;last:number|null};
const validMonth=(value:number)=>Number.isInteger(value)&&value>=1&&value<=12;

/** The structured picker writes text only; it never invents exact dates. */
export function assessmentMonthRangeText({first,last}:AssessmentMonthRange): string | null {
  if(!validMonth(first)||(last!==null&&!validMonth(last)))return null;
  return last===null||first===last?first+"월":first+"~"+last+"월";
}

/** Only preload values that the picker can reproduce without losing prose. */
export function exactAssessmentMonthRange(value:string):AssessmentMonthRange|null {
  const text=value.normalize("NFKC").trim();
  const single=/^(1[0-2]|0?[1-9])\s*월$/.exec(text);
  if(single)return {first:Number(single[1]),last:null};
  const range=/^(1[0-2]|0?[1-9])\s*월?\s*[~～〜–—-]\s*(1[0-2]|0?[1-9])\s*월$/.exec(text);
  return range?{first:Number(range[1]),last:Number(range[2])}:null;
}
