import { z } from "zod";
import { defaultReportFormat, reportFormatSchema, validFormat, type ReportFormat } from "./teaching-format";

// School-wide output settings are independent of course content and policy.
// null explicitly disables the school template, without deleting course formats.
export const schoolTeachingFormatSchema = z.object({
  schema_version: z.literal(1),
  format: reportFormatSchema.nullable(),
}).strict().refine(value=>value.format===null||validFormat(value.format),{message:"양식의 표시 항목과 중복 여부를 확인하세요."});
export type SchoolTeachingFormat = z.infer<typeof schoolTeachingFormatSchema>;
export function emptySchoolTeachingFormat(): SchoolTeachingFormat {
  return {schema_version:1,format:null};
}
export function resolveTeachingFormat(school: SchoolTeachingFormat | null | undefined, course: ReportFormat | null | undefined): ReportFormat {
  return school?.format ?? course ?? defaultReportFormat();
}

// The editing surface is not the printed document. Date, unit and standard
// controls remain available even if omitted from the school's output template.
export type AuthoringLessonColumn = ReportFormat["lesson_columns"][number];
const coreLessonKeys = new Set(["month","week","day","title","standards"]);
export function authoringLessonColumns(format: ReportFormat | null | undefined, showAll=false): AuthoringLessonColumn[] {
  if (!format) return defaultReportFormat().lesson_columns.filter(c=>c.key!=="lessons");
  const defaults=defaultReportFormat().lesson_columns;
  const dates=defaults.filter(c=>["month","week","day"].includes(c.key)).map(c=>format.lesson_columns.find(x=>x.key===c.key)??c);
  return [...dates,...format.lesson_columns.filter(c=>!["month","week","day"].includes(c.key)&&(showAll||c.enabled||coreLessonKeys.has(c.key)))];
}
export function authoringSectionEnabled(format: ReportFormat | null | undefined,key:ReportFormat["sections"][number]["key"],showAll=false):boolean {
  return !format||showAll||!!format.sections.find(s=>s.key===key)?.enabled;
}
