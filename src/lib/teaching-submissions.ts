import {printHeaderSchema} from "./teaching-document-metadata";
import { lessonTablesSchema } from "./dynamic-lesson-bridge";
import { z } from "zod";
import { correctionSchema } from "./submission-corrections";
import { schoolCrossCurricularSchema } from "./school-cross-curricular";
import { schoolAssessmentPolicySchema } from "./school-assessment-policy";
import type { ReportPolicy, ReportFormatInput } from "./teaching-report";
import { reportFormatSchema, validFormat } from "./teaching-format";
export const submissionScopeSchema = z.enum(["lesson", "assessment_1", "assessment_2"]);
export const submissionStatusSchema = z.enum(["submitted", "reviewing", "changes_requested", "accepted", "withdrawn"]);
export type SubmissionScope = z.infer<typeof submissionScopeSchema>;
export type SubmissionStatus = z.infer<typeof submissionStatusSchema>;
export const teachingSubmissionsSchema = z.array(z.object({
  id: z.uuid(), course_id: z.uuid(), version: z.number().int().positive(),
  scope: submissionScopeSchema, status: submissionStatusSchema,
  submitted_at: z.string(), reviewed_at: z.string().nullable(), review_note: z.string(),
  grade: z.number(), semester: z.number(), subject_name: z.string(), teacher_name: z.string(),
  current_version: z.number().int().nullable(), can_submit: z.boolean(),
  submitted_plan_scope: z.enum(["grade","separate","legacy"]).nullable().optional(),
  submitted_subject_id: z.uuid().nullable().optional(),
  submitted_classes: z.array(z.object({id:z.uuid(),grade:z.number(),class_number:z.number()})).nullable().optional(),
  submitted_visibility: z.string().nullable().optional(),
}));
export type TeachingSubmission = z.infer<typeof teachingSubmissionsSchema>[number];
export const submissionStatusLabels: Record<SubmissionStatus, string> = {
  submitted: "검토 대기", reviewing: "검토 중", changes_requested: "수정 요청", accepted: "검토 완료", withdrawn: "제출 철회",
};
export function submissionScopeLabel(scope: SubmissionScope) {
  return scope === "lesson" ? "교수학습계획" : scope === "assessment_1" ? "1학기 평가계획" : "2학기 평가계획";
}
export function activeSubmission(row?: TeachingSubmission) {
  return row?.status === "submitted" || row?.status === "reviewing";
}
// The server orders by submitted_at then id. Retain the same tie-breaker on the client.
export function latestSubmission(rows: TeachingSubmission[], scope: SubmissionScope) {
  return rows.find(row => row.scope === scope);
}

export const submissionDetailSchema = z.object({
  id: z.uuid(), version: z.number().int().positive(), scope: submissionScopeSchema, status: submissionStatusSchema,
  assessment_rule_version: z.number().int().nonnegative().nullable().optional(),
  assessment_policy_version: z.number().int().nonnegative().nullable().optional(),
  assessment_policy_snapshot: schoolAssessmentPolicySchema.nullable().optional(),
  teaching_format_version: z.number().int().nonnegative().nullable().optional(),
  teaching_format_source: z.enum(["school","course","default"]).nullable().optional(),
  teaching_format_snapshot: reportFormatSchema.nullable().optional(),
  cross_curricular_version: z.number().int().nonnegative().nullable().optional(),
  cross_curricular_snapshot: schoolCrossCurricularSchema.nullable().optional(),
  events: z.array(z.object({status: submissionStatusSchema, at: z.string(), actor: z.string().nullable(), note: z.string().optional(), comments:z.array(correctionSchema).max(20).optional()})),
  course: z.object({grade: z.number(), semester: z.number(), plan_scope:z.enum(["grade","separate","legacy"]).nullable().optional(), subject_name: z.string(), teacher_name: z.string(),
    classes: z.array(z.object({id:z.uuid(),grade:z.number(),class_number:z.number()})).nullable().optional()}),
  dynamic_lesson: lessonTablesSchema.nullable().optional(),
  header_print: printHeaderSchema.optional(),
  report: z.unknown().nullable().optional(), content: z.unknown(),
});
export type SubmissionDetail = z.infer<typeof submissionDetailSchema>;

// Historical renderers must never query the current policy.
export function submissionReportPolicy(detail: Pick<SubmissionDetail,"scope"|"assessment_policy_version"|"assessment_policy_snapshot">): ReportPolicy | undefined {
  if (detail.scope === "lesson" || detail.assessment_policy_version == null) return undefined;
  const version = detail.assessment_policy_version;
  if (version === 0) return detail.assessment_policy_snapshot == null ? {kind:"ready",version:0,policy:null} : {kind:"error"};
  return detail.assessment_policy_snapshot ? {kind:"ready",version,policy:detail.assessment_policy_snapshot} : {kind:"error"};
}

// Never use the current school format when rendering a historical submission.
export function submissionReportFormat(detail: Pick<SubmissionDetail,"teaching_format_version"|"teaching_format_source"|"teaching_format_snapshot">): ReportFormatInput | undefined {
  const {teaching_format_version:version,teaching_format_source:source,teaching_format_snapshot:format}=detail;
  if(version==null) return source==null&&format==null?undefined:{kind:"error"};
  if(!source||!format||!validFormat(format)||(source==="school"&&version===0))return {kind:"error"};
  return {kind:"ready",version,format};
}
export function submissionFormatLabel(detail:Pick<SubmissionDetail,"teaching_format_version"|"teaching_format_source"|"teaching_format_snapshot">):string {
  const input=submissionReportFormat(detail);
  if(!input)return "기존 제출본 (기록 없음, 저장된 교과 양식 사용)";
  if(input.kind!=="ready")return "보존 양식 확인 불가";
  return detail.teaching_format_source==="school"?"학교 공통 양식 v"+input.version+" · "+input.format?.name
    : (detail.teaching_format_source==="course"?"교과별 양식":"기본 양식")+" · "+input.format?.name+(input.version?" (학교 공통 양식 해제 v"+input.version+")":"");
}

export const teachingDeadlineDataSchema = z.object({
  deadlines:z.array(z.object({semester:z.number().int().min(1).max(2),lesson_due:z.iso.date().nullable(),assessment_due:z.iso.date().nullable(),version:z.number().int().positive()})),
  alerts:z.array(z.object({course_id:z.uuid(),grade:z.number(),subject_name:z.string(),scope:submissionScopeSchema,due_date:z.iso.date().nullable(),kind:z.enum(["changes_requested","overdue","today","upcoming"]),note:z.string()}))
});
export type TeachingDeadlineData = z.infer<typeof teachingDeadlineDataSchema>;
export type TeachingDeadline = TeachingDeadlineData["deadlines"][number];
export function dueForScope(deadlines:TeachingDeadline[],semester:number,scope:SubmissionScope):string|null {
  if(scope!=="lesson") return deadlines.find(d=>d.semester===Number(scope.slice(-1)))?.assessment_due??null;
  return deadlines.filter(d=>semester===0||d.semester===semester).flatMap(d=>d.lesson_due?[d.lesson_due]:[]).sort()[0]??null;
}
export const submissionAlertLabels = {changes_requested:"수정 요청",overdue:"제출 기한 지남",today:"오늘 제출 마감",upcoming:"제출 기한 임박"} as const;
