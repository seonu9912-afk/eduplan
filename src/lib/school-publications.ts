import { sharedWorkFields } from "./shared-work";
import { annualSchema, defaultAnnual } from "./academic";
import {addDays} from "./domain";
import type { Json } from "./database.types";
import type { Context, Row } from "./models";
import type { PlanningDomain } from "./planning-completion";

export type SchoolPlanPublication = Row<"school_plan_publications">;
export type CurriculumPublication = {
  id: string;
  cohort_year: number;
  confirmed_at: string;
  starts_on?: string | null;
  change_note?: string;
  subject_names?: Record<string, string>;
  version: number;
  unit?: "hours" | "credits";
  design?: {
    subjectMeta?: Record<string, import("./curriculum-design").SubjectEntryMeta>;
    inputBasis?: Record<string, "weekly" | "total">;
    autonomyGroupKeys?: Record<string,import("./curriculum-design").AutonomyGroupKey>;
    sportsPeSubstitution?: Record<string,number>;
    freeSemesters?: string[];
    format?: string;
    weeks?: Record<string,{count:number}>;
    termWeeks?: Record<string,{count:number}>;
    cells?: {subjectId:string;grade:number;semester:number;weekly:number;adjustments?:{kind:string;hours:number}[];manual?:number}[];
    choiceSets?: {grade:number;semester:number;subjectIds:string[];requiredCount:number}[];
  } | null;
  hours: Pick<Row<"curriculum_hours">, "grade" | "semester" | "subject_id" | "hours">[];
};
const curriculumEffectiveDate=(p:CurriculumPublication)=>p.starts_on??p.confirmed_at.slice(0,10);

/** Latest published curriculum applicable by the end of the selected term. */
export function curriculumPublicationAt(publications:readonly CurriculumPublication[],cohort:number,endDate:string){
  return publications.filter(p=>p.cohort_year===cohort&&curriculumEffectiveDate(p)<=endDate)
    .sort((a,b)=>curriculumEffectiveDate(b).localeCompare(curriculumEffectiveDate(a))||
      b.confirmed_at.localeCompare(a.confirmed_at)||b.version-a.version)[0];
}

/** Shared by the operating-year reader and teaching references. */
export function curriculumPublicationForTerm(publications:readonly CurriculumPublication[],year:number,grade:number,termEnd?:string){
  const yearEnd=addDays((year+1)+"-03-01",-1);
  const cutoff=termEnd&&termEnd<yearEnd?termEnd:yearEnd;
  return curriculumPublicationAt(publications,year-grade+1,cutoff);
}

export type TeachingPublication = {
  course_id: string;
  version: number;
  published_at: string;
  starts_on?: string | null;
  change_note?: string;
  grade: number;
  semester: number;
  subject_name: string;
  teacher_name: string;
  units: import("./teaching").TeachingDocument["units"];
  evaluations: import("./teaching").TeachingDocument["evaluations"];
};

export const managementDomains: Partial<Record<string, PlanningDomain>> = {
  calendar: "calendar",
  plans: "plans",
  curriculum: "curriculum",
  timetable: "timetable",
  teachers: "staffing",
};

export function publicationAt(publications: SchoolPlanPublication[], domain: "calendar" | "plans", date: string) {
  return publications.filter((p) => p.domain === domain && p.starts_on <= date)
    .sort((a, b) => b.starts_on.localeCompare(a.starts_on) || b.source_version - a.source_version ||
      b.published_at.localeCompare(a.published_at))[0];
}

function objectValue(value: Json): Record<string, Json> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, Json> : {};
}

/** Calendar timestamps are saved-data timestamps, independent of the original visibility date. */
export function calendarPublicationInfo(publications: readonly SchoolPlanPublication[] = []) {
  const rows=publications.filter(p=>p.domain==="calendar").sort((a,b)=>a.published_at.localeCompare(b.published_at));
  const first=rows[0];
  const lastModified=rows.map(p=>objectValue(p.payload).last_modified_at).filter((v):v is string=>typeof v==="string"&&Number.isFinite(Date.parse(v))).sort().at(-1)
    ?? rows.at(-1)?.published_at;
  return {published:!!first,publishedAt:first?.published_at,lastModified};
}
export function formatCalendarModified(value?: string|null) {
  if(!value||!Number.isFinite(Date.parse(value)))return "";
  return new Intl.DateTimeFormat("ko-KR",{timeZone:"Asia/Seoul",year:"numeric",month:"numeric",day:"numeric",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).format(new Date(value));
}
export function publishedSchoolContext(c: Context, date: string): Context {
  if (!c.schoolPublications || !c.year) return c;
  const calendar = publicationAt(c.schoolPublications, "calendar", date);
  const work = publicationAt(c.schoolPublications, "plans", date);
  const calendarData = calendar ? objectValue(calendar.payload) : {};
  const workData = c.sharedWork ? sharedWorkFields(c.sharedWork) : work ? objectValue(work.payload) : {};
  const plan = annualSchema.parse({
    ...defaultAnnual(c.grades),
    ...objectValue(calendarData.document ?? null),
    ...Object.fromEntries(Object.entries(workData).filter(([, value]) => value != null)),
  });
  return {
    ...c,
    annual: calendar || work || c.sharedWork ? {
      academic_year_id: c.year.id, workspace_id: c.workspace.id,
      version: typeof calendarData.calendar_version==="number" ? calendarData.calendar_version : calendar?.source_version ?? work?.source_version ?? c.sharedWork!.version,
      history: [], calendar_confirmation: null, document: plan,
      updated_at: typeof calendarData.last_modified_at==="string" ? calendarData.last_modified_at : calendar?.published_at ?? work?.published_at ?? c.sharedWork!.activatedAt,
    } as Context["annual"] : null,
    hasOfficialCalendar: !!calendar,
    events: (calendarData.events ?? []) as unknown as Context["events"],
    semesters: calendar ? calendarData.semesters as unknown as Context["semesters"] : c.semesters,
    classes: calendar && Array.isArray(calendarData.classes) && calendarData.classes.length
      ? calendarData.classes as unknown as Context["classes"] : c.classes,
  };
}
