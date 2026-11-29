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
