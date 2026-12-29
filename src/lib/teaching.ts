import { z } from "zod";
import {crossCurricularAllocationsSchema} from "./cross-curricular-allocation";
import {achievementLevelOriginSchema} from "./achievement-level-origin";
import { isoDate, uuid, monthRange, cohortFor } from "./domain";
import type { Context } from "./models";
import { assessmentScorePolicySchema,scorePolicyIssues } from "./assessment-score-policy";
import {
  reportFormatSchema,
  evaluationDetailSchema,
  narrativeRowSchema,
  validFormat,
} from "./teaching-format";
import { schoolAssessmentFieldsSchema, schoolAssessmentValuesSchema } from "./school-assessment-fields";
import { getRubricScoringMode, rubricElementBounds, rubricScoringSchema } from "./rubric-scoring";
const text = (max = 2000) => z.string().max(max);
const date = z.union([z.literal(""), isoDate]);
const amount = z.number().finite().min(0).max(10000).nullable();
export const planStatuses = ["작성 중", "검토 중", "확정"] as const;
const status = z.enum(planStatuses);
export const unitSchema = z
  .object({
    id: uuid,
    period: text(100),
    month: text(20).optional(),
    week: text(40).optional(),
    day: text(100).optional(),
    assessment_method: text(2000).optional(),
    kind: z.enum(["lesson", "activity", "reflection"]).optional(),
    cross_curricular: crossCurricularAllocationsSchema.optional(),
    assessment_links: z
      .array(
        z
          .object({
            assessment_id: uuid,
            phase: z.enum(["준비", "실시", "피드백"]),
            stage_id: uuid.nullable().optional(),
          })
          .strict(),
      )
      .max(100)
      .optional(),
    start: date,
    end: date,
    title: text(200),
    content: text(5000),
    standard_ids: z.array(uuid).max(50),
    lessons: amount,
    method: text(1000),
    alignment: text(2000),
    note: text(2000),
  })
  .strict();
const levelSchema = z
  .object({
    id: uuid,
    label: text(100),
    description: text(3000),
    points: amount,
  })
  .strict();
const rubricSchema = z
  .object({
    id: uuid,
    element: text(200),
    stage_id: uuid.nullable().optional(),
    standard_ids: z.array(uuid).max(50).optional(),
    evidence: text(3000).optional(),
    points: amount,
    levels: z.array(levelSchema).max(50),
    scoring: rubricScoringSchema.optional(),
    note: text(1000),
  })
  .strict();
export const assessmentItemSchema = z
  .object({
    id: uuid,
    type: z.enum(["정기시험", "수행평가", "기타"]),
    name: text(200),
    task: text(5000).optional(),
    evidence: text(3000).optional(),
    stages: z
      .array(
        z
          .object({ id: uuid, title: text(200), description: text(3000) })
          .strict(),
      )
      .max(50)
      .optional(),
    element: text(3000),
    standard_ids: z.array(uuid).max(50),
    method: text(2000),
    period: text(100),
    start: date,
    end: date,
    count: z.number().int().min(1).max(100).nullable(),
    ratio: z.number().min(0).max(100).nullable(),
    points: amount,
    score_policy: assessmentScorePolicySchema.optional(),
    response_points: amount.optional(),
    response_points_mode: z.enum(["exact","minimum","undecided"]).optional(),
    written_points: amount.optional(),
    written_points_mode: z.enum(["exact", "minimum", "undecided"]).optional(),
    rubric: z.array(rubricSchema).max(100),
    notes: text(3000),
    school_values: schoolAssessmentValuesSchema.optional(),
    detail: z
      .object({
        lessons: amount,
        unit_content: text(3000),
        methods: text(2000),
        competencies: text(2000),
        standard_levels: z
          .array(
            narrativeRowSchema
              .extend({ standard_id: uuid.nullable().optional(), origin:achievementLevelOriginSchema.optional() })
              .strict(),
          )
          .max(50),
      })
      .strict()
      .optional(),
  })
  .strict();
const evaluationSchema = z
  .object({
    semester: z.number().int().min(1).max(2),
    mode: z.enum(["weighted", "descriptive"]),
    status,
    notes: text(5000),
    detail: evaluationDetailSchema.optional(),
    school_fields: schoolAssessmentFieldsSchema.optional(),
    items: z.array(assessmentItemSchema).max(200),
  })
  .strict().superRefine((evaluation,ctx)=>{
    const fieldIds=new Set(evaluation.school_fields?.map(f=>f.id));
    evaluation.items.forEach((item,i)=>{
      if(Object.keys(item.school_values??{}).some(id=>!fieldIds.has(id)))
        ctx.addIssue({code:"custom",path:["items",i,"school_values"],message:"저장된 학교 양식에 없는 항목입니다."});
    });
  });
export const teachingDocumentSchema = z
  .object({
    lesson_status: status,
    report: z
      .object({ weekly_hours: amount, format: reportFormatSchema })
      .strict()
      .optional(),
    units: z.array(unitSchema).max(500),
    evaluations: z.array(evaluationSchema).min(1).max(2),
  })
  .strict();
export type TeachingDocument = z.infer<typeof teachingDocumentSchema>;
export type TeachingUnit = z.infer<typeof unitSchema>;
export type AssessmentItem = z.infer<typeof assessmentItemSchema>;
export type RubricElement = AssessmentItem["rubric"][number];
export const courseSchema = z.object({
  workspace_id: uuid,
  academic_year_id: uuid,
  grade: z.number().int().min(1).max(6),
  semester: z.number().int().min(0).max(2),
  subject_id: uuid.nullable(),
  subject_name: z.string().trim().min(1).max(120),
  teacher_name: z.string().trim().min(1).max(80),
  teacher_id: uuid.nullable().optional(),
  link_reason: z.string().trim().max(500).optional(),
  plan_scope: z.enum(["grade","separate","legacy"]).optional(),
  class_ids: z.array(uuid).max(30),
  visibility: z.enum(["private", "workspace"]),
  manual_hours: z.number().min(0).max(10000).nullable(),
  copy_scope: z.enum(["all", "lesson", "assessment"]).optional(),
});
export const standardSchema = z.object({
  workspace_id: uuid,
  curriculum_version: z.enum(["2022 개정", "2015 개정", "기타"]),
  school_type: z.enum(["초등학교", "중학교", "고등학교"]),
  subject: z.string().trim().min(1).max(120),
  grade_band: z.string().trim().min(1).max(60),
  code: z.string().trim().min(1).max(80),
  content: z.string().trim().min(1).max(5000),
});
export function emptyTeachingDocument(semester: number): TeachingDocument {
  return {
    lesson_status: "작성 중",
    units: [],
    evaluations: (semester ? [semester] : [1, 2]).map((semester) => ({
      semester,
      mode: "weighted",
      status: "작성 중",
      notes: "",
      items: [],
    })),
  };
}
export function emptyUnit(): TeachingUnit {
  return {
    id: crypto.randomUUID(),
    period: "",
    start: "",
    end: "",
    title: "",
    content: "",
    standard_ids: [],
    lessons: null,
    method: "",
    alignment: "",
    note: "",
  };
}
export function emptyAssessment(): AssessmentItem {
  return {
    id: crypto.randomUUID(),
    type: "수행평가",
    name: "",
    element: "",
    standard_ids: [],
    method: "",
    period: "",
    start: "",
    end: "",
    count: 1,
    ratio: null,
    points: null,
    rubric: [],
    notes: "",
  };
}
export function emptyRubric(): RubricElement {
  return {
    id: crypto.randomUUID(),
    element: "",
    points: null,
    levels: [],
    note: "",
  };
}
export function curriculumReference(
  c: Context,
  grade: number,
  semester: number,
  subjectId: string | null,
) {
  const p = c.plans.find(
    (p) => p.cohort_year === cohortFor(c.year!.year, grade),
  );
  const rows = c.hours.filter(
    (h) =>
      h.plan_id === p?.id &&
      h.subject_id === subjectId &&
      h.grade === grade &&
      (!semester || h.semester === semester),
  );
  return {
    plan_id: p?.id ?? null,
    version: p?.version ?? null,
    subject_id: subjectId,
    amount: rows.length ? rows.reduce((n, h) => n + h.hours, 0) : null,
    unit: p?.unit ?? "hours",
  };
}
export function currentTeachingReference(
  c: Context,
  grade: number,
  semester: number,
  subjectId: string | null,
) {
  return {
    curriculum: curriculumReference(c, grade, semester, subjectId),
    calendar: {
      year_version: c.year!.version,
      annual_version: c.annual?.version ?? 0,
      events: c.events
        .map((e) => ({ id: e.id, version: e.version }))
        .sort((a, b) => a.id.localeCompare(b.id)),
      terms: c.semesters
        .map((t) => ({
          number: t.number,
          start_date: t.start_date,
          end_date: t.end_date,
        }))
        .sort((a, b) => a.number - b.number),
    },
  };
}
export type TeachingReference = ReturnType<typeof currentTeachingReference>;
export type ReviewIssue = {
  level: "오류" | "확인 필요";
  section: "교수학습계획" | "평가계획" | "수업 설정";
  message: string;
};
type Standard = {
  id: string;
  school_type: string;
  subject: string;
  grade_band: string;
};
/** Existing links survive calendar changes, but must not be presented as
 * valid same-term evidence when the unit has moved to another semester. */
export function assessmentTermWarnings(
  doc: TeachingDocument,
  terms: readonly { number: number; start_date: string; end_date: string }[],
): ReviewIssue[] {
  const assessments=doc.evaluations.flatMap(ev=>ev.items.map(item=>({item,semester:ev.semester})));
  return doc.units.flatMap((unit,index)=>{
    if(!unit.start||unit.start>(unit.end||unit.start)||!unit.assessment_links?.length)return [];
    const ids=[...new Set(unit.assessment_links.filter(link=>link.phase==="실시").map(link=>link.assessment_id))];
    return ids.flatMap(id=>{
      const sources=assessments.filter(a=>a.item.id===id);
      if(sources.length!==1)return [];
      const source=sources[0];
      const term=terms.find(t=>t.number===source.semester);
      if(!term||term.start_date<=(unit.end||unit.start)&&term.end_date>=unit.start)return [];
      return [{level:"확인 필요" as const,section:"교수학습계획" as const,
        message:`${index+1}번 수업: ${source.semester}학기 평가 '${source.item.name||"이름 없는 평가"}'의 연결 학기를 확인하세요. 기존 수업과 평가 연결은 유지됩니다.`}];
    });
  });
}
export function reviewTeaching(
  doc: TeachingDocument,
  course: { grade: number; semester: number; expected_hours: number | null },
  year: number,
  terms: { number: number; start_date: string; end_date: string }[],
  standards: Standard[],
  schoolType: string,
): ReviewIssue[] {
  const issues: ReviewIssue[] = assessmentTermWarnings(doc, terms);
  if (doc.report && !validFormat(doc.report.format))
    issues.push({
      level: "오류",
      section: "수업 설정",
      message: "출력 서식의 열·항목 구성을 확인하세요.",
    });
  const add = (
    section: ReviewIssue["section"],
    message: string,
    level: ReviewIssue["level"] = "오류",
  ) => issues.push({ section, message, level });
  const dates = (
    section: ReviewIssue["section"],
    name: string,
    start: string,
    end: string,
    semester: number,
  ) => {
    if (start && end && start > end)
      add(section, `${name}: 종료일이 시작일보다 빠릅니다.`);
    const term = terms.find((t) => t.number === semester),
      first = semester && term ? term.start_date : `${year}-03-01`,
      last =
        semester && term ? term.end_date : monthRange(`${year + 1}-02`).end;
    if (
      (start && (start < first || start > last)) ||
      (end && (end < first || end > last))
    )
      add(
        section,
        `${name}: 선택한 ${semester ? "학기" : "학년도"} 기간 밖의 날짜입니다.`,
      );
  };
  const linked = (
    section: ReviewIssue["section"],
    name: string,
    ids: string[],
  ) => {
    if (!ids.length)
      add(section, `${name}: 성취기준을 연결하세요.`, "확인 필요");
    for (const id of ids) {
      const s = standards.find((s) => s.id === id);
      if (!s) add(section, `${name}: 성취기준을 확인할 수 없습니다.`);
      else if (s.school_type !== schoolType)
        add(section, `${name}: 성취기준의 학교급이 다릅니다.`, "확인 필요");
    }
  };
  if (!doc.units.length) add("교수학습계획", "교수학습 단원을 추가하세요.");
  doc.units.forEach((u, i) => {
    const name = `${i + 1}번 수업`;
    if (!u.title.trim() || !u.content.trim())
      add("교수학습계획", `${name}: 단원명·학습 내용을 입력하세요.`);
    if (!u.period.trim() && !u.start && !u.day?.trim())
      add("교수학습계획", `${name}: 시기를 입력하세요.`);
    dates("교수학습계획", name, u.start, u.end, course.semester);
    if(u.cross_curricular?.some(r=>r.hours===null))add("교수학습계획",name+": 범교과 편성 차시를 확인하세요.","확인 필요");
    if(u.lessons!==null&&u.cross_curricular?.some(r=>r.hours!==null&&r.hours>u.lessons!))add("교수학습계획",name+": 범교과 주제 차시가 교과 계획 차시를 초과합니다.","확인 필요");
    if((u.kind??"lesson")!=="lesson"&&u.cross_curricular?.length)add("교수학습계획",name+": 범교과 편성 수업 범위를 확인하세요.","확인 필요");
    if ((u.kind ?? "lesson") === "lesson" || u.standard_ids.length)
      linked("교수학습계획", name, u.standard_ids);
  });
  for (const ev of doc.evaluations) {
    const prefix = `${ev.semester}학기`;
    if (!ev.items.length) add("평가계획", `${prefix}: 평가 항목을 추가하세요.`);
    if (ev.mode === "weighted") {
      const ratio = ev.items.reduce((n, a) => n + (a.ratio ?? 0), 0);
      if (Math.abs(ratio - 100) > 0.001)
        add(
          "평가계획",
          `${prefix}: 반영비율 합계 ${Number(ratio.toFixed(4))}% (100% 필요)`,
        );
    }
    ev.items.forEach((a, i) => {
      const name = `${prefix} ${a.name || `${i + 1}번 평가`}`;
      if (!a.name.trim() || !a.element.trim() || !a.method.trim())
        add("평가계획", `${name}: 평가명·요소·방법을 입력하세요.`);
      if (!a.period.trim() && !a.start)
        add("평가계획", `${name}: 평가 시기를 입력하세요.`);
      if (a.count === null) add("평가계획", `${name}: 평가 횟수를 입력하세요.`);
      dates("평가계획", name, a.start, a.end, ev.semester);
      linked("평가계획", name, a.standard_ids);
      if (ev.mode === "weighted" && (a.ratio === null || a.points === null))
        add("평가계획", `${name}: 비율·배점을 입력하세요.`);
      if (ev.mode === "weighted" && (a.type === "정기시험" || a.type === "수행평가")) {
        for(const [label,points,mode] of [["서·논술형",a.written_points,a.written_points_mode],["서답형",a.response_points,a.response_points_mode]] as const){
          if(points!=null&&mode==="undecided")add("평가계획",name+": 미정인 "+label+" 배점의 수치를 삭제하세요.");
          if(points!=null&&(a.points===null||points>a.points))add("평가계획",name+": "+label+" 배점은 영역 총배점 이내로 입력하세요.");
        }
        if(a.response_points!=null&&(a.response_points_mode??"exact")==="exact"&&a.written_points!=null&&a.written_points_mode!=="undecided"&&a.written_points>a.response_points)
          add("평가계획",name+": 서·논술형 배점은 확정 서답형 전체 배점을 초과할 수 없습니다.");
      }
      for(const message of scorePolicyIssues(a,ev.mode==="weighted"))add("평가계획",name+": "+message);
      if (a.type === "수행평가" && !a.rubric.length)
        add("평가계획", `${name}: 채점기준이 없습니다.`, "확인 필요");
      if (
        a.rubric.length &&
        ev.mode === "weighted" &&
        a.points !== null &&
        Math.abs(
          a.rubric.reduce(
            (n, r) =>
              n +
              (getRubricScoringMode(r) === "levels"
                ? (r.points ?? 0)
                : (rubricElementBounds(r, true).max ?? r.points ?? 0)),
            0,
          ) - a.points,
        ) > 0.01
      )
        add("평가계획", `${name}: 평가 요소 배점 합계와 총점이 다릅니다.`);
      for (const r of a.rubric) {
        const rubricMode = getRubricScoringMode(r);
        if (rubricMode === "levels") {
          if (
            !r.element.trim() ||
            !r.levels.length ||
            r.levels.some((l) => !l.label.trim() || !l.description.trim())
          )
            add(
              "평가계획",
              `${name}: 루브릭 요소·평정수준·기준을 채워 주세요.`,
              "확인 필요",
            );
          if (ev.mode === "weighted") {
            if (r.points === null || r.levels.some((l) => l.points === null))
              add("평가계획", `${name}: 루브릭 배점·평정수준 점수를 입력하세요.`);
            if (
              r.points !== null &&
              r.levels.some((l) => l.points !== null && l.points > r.points!)
            )
              add("평가계획", `${name}: 평정수준 점수가 요소 배점을 초과합니다.`);
            if (
              r.points !== null &&
              r.levels.length &&
              r.levels.every((l) => l.points !== null) &&
              Math.max(...r.levels.map((l) => l.points!)) < r.points - 0.000001
            )
              add(
                "평가계획",
                name + ": 평정수준 최고점과 요소 배점을 확인하세요.",
                "확인 필요",
              );
          }
          continue;
        }
        const bounds = rubricElementBounds(r, ev.mode === "weighted");
        if (rubricMode === "deduction" && r.scoring?.mode === "deduction") {
          if (
            !r.element.trim() ||
            !r.scoring.rules.length ||
            r.scoring.rules.some((rule) => !rule.condition.trim())
          )
            add(
              "평가계획",
              `${name}: 감점형 채점 요소와 감점 조건을 채워 주세요.`,
              "확인 필요",
            );
          if (ev.mode === "weighted") {
            if (bounds.missingScores > 0)
              add("평가계획", `${name}: 감점형 기본 배점과 감점 점수를 입력하세요.`);
            if (bounds.invalidScores > 0)
              add("평가계획", `${name}: 감점형 최저점·최대 감점 한도·감점 점수를 확인하세요.`);
            if (bounds.maxMismatch)
              add("평가계획", `${name}: 감점형 기본 배점과 요소 배점을 확인하세요.`, "확인 필요");
          }
        } else if (rubricMode === "cumulative" && r.scoring?.mode === "cumulative") {
          if (
            !r.element.trim() ||
            !r.scoring.criteria.length ||
            r.scoring.criteria.some((crit) => !crit.condition.trim())
          )
            add(
              "평가계획",
              `${name}: 누적형 채점 요소와 충족 기준을 채워 주세요.`,
              "확인 필요",
            );
          if (ev.mode === "weighted") {
            if (bounds.missingScores > 0)
              add("평가계획", `${name}: 누적형 충족 기준 배점을 입력하세요.`);
            if (bounds.invalidScores > 0)
              add("평가계획", `${name}: 누적형 충족 기준 배점이 올바르지 않습니다.`);
            if (bounds.maxMismatch)
              add("평가계획", `${name}: 누적형 충족 기준 합계와 요소 배점을 확인하세요.`, "확인 필요");
          }
        } else if (rubricMode === "free" && r.scoring?.mode === "free") {
          if (!r.element.trim() || !r.scoring.content.trim())
            add(
              "평가계획",
              `${name}: 자유 입력형 채점 요소와 평가 기준을 채워 주세요.`,
              "확인 필요",
            );
          if (ev.mode === "weighted") {
            if (bounds.missingScores > 0)
              add("평가계획", `${name}: 자유 입력형 최고점과 최저점을 입력하세요.`);
            if (bounds.invalidScores > 0)
              add("평가계획", `${name}: 자유 입력형 최저점이 최고점을 초과할 수 없습니다.`);
            if (bounds.maxMismatch)
              add("평가계획", `${name}: 자유 입력형 최고점과 요소 배점을 확인하세요.`, "확인 필요");
          }
        }
      }
    });
  }
  return issues;
}
export function referenceKey(
  ref: Partial<TeachingReference> | null,
  part: "curriculum" | "calendar",
) {
  if (part === "curriculum") {
    const v = ref?.curriculum;
    if (!v || typeof v.unit !== "string") return null;
    return JSON.stringify([
      v.plan_id,
      v.version,
      v.subject_id,
      v.amount,
      v.unit,
    ]);
  }
  const v = ref?.calendar;
  if (!v || !Array.isArray(v.events) || !Array.isArray(v.terms) ||
      v.events.some((event) => typeof event?.id !== "string" || typeof event.version !== "number") ||
      v.terms.some((term) => typeof term?.number !== "number")) return null;
  return JSON.stringify([
    v.year_version,
    v.annual_version,
    [...v.events]
      .sort((a, b) => a.id.localeCompare(b.id))
      .map((e) => [e.id, e.version]),
    [...v.terms]
      .sort((a, b) => a.number - b.number)
      .map((t) => [t.number, t.start_date, t.end_date]),
  ]);
}
