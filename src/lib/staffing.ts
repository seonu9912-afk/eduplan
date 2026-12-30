import { z } from "zod";
import { canPlan } from "./planning-completion";
import type { Context } from "./models";
import {
  isFreeSemester,
  pairedInputBasis,
  resolveSubjectArea,
  resolveSubjectGroup,
  resolveSubjectName,
  semesterScenarios,
  weekRule,
  type CurriculumDocument,
} from "./curriculum-design";
import {
  normalizeSearchName,
  resolveCurriculumReferences,
  type CertificateSubjectMapping,
} from "./curriculum-references";
import type { TimetableRecord } from "./timetable-bridge";

export const staffInputSchema = z
  .object({
    teacher_id: z.uuid().optional(),
    display_name: z.string().trim().min(1).max(80),
    user_id: z.uuid().nullable(),
    subject_ids: z.array(z.uuid()).max(30),
    primary_subject_id: z.uuid().nullable(),
    department: z.string().trim().max(60),
    is_department_head: z.boolean().optional(),
    duties: z.string().trim().max(300),
    homeroom_class_id: z.uuid().nullable(),
    employment: z.enum(["정규", "기간제", "시간강사", "순회", "미정"]),
    status: z.enum(["재직", "휴직", "파견", "전출", "퇴직", "계약 종료", "배치 예정"]),
    target_hours: z.number().min(0).max(40),
    reduction_hours: z.number().min(0).max(40),
  })
  .superRefine((v, ctx) => {
    if (v.is_department_head && !v.department)
      ctx.addIssue({ code: "custom", message: "부장을 지정하려면 소속 부서를 입력하세요." });
    if (v.reduction_hours > v.target_hours)
      ctx.addIssue({
        code: "custom",
        message: "경감 시수는 목표 시수 이하여야 합니다.",
      });
    if (v.primary_subject_id && !v.subject_ids.includes(v.primary_subject_id))
      ctx.addIssue({
        code: "custom",
        message: "주 담당 과목을 지도 가능 과목에 포함해 주세요.",
      });
    if (new Set(v.subject_ids).size !== v.subject_ids.length)
      ctx.addIssue({ code: "custom", message: "지도 가능 과목이 중복됩니다." });
  });
export type StaffInput = z.infer<typeof staffInputSchema>;
export type StaffAppointment = StaffInput & {
  id: string;
  workspace_id: string;
  academic_year_id: string;
  version: number;
  updated_at: string;
};

/** The same person can have distinct annual appointments, even without an account. */
export function alreadyAppointed(
  template: StaffAppointment,
  staff: readonly StaffAppointment[],
) {
  return staff.some(
    (row) =>
      (!!template.teacher_id && row.teacher_id === template.teacher_id) ||
      (!!template.user_id && row.user_id === template.user_id),
  );
}

/** Carry identity and qualifications forward, not last year's confirmed duties. */
export function nextYearStaffDraft(
  template: StaffAppointment,
  yearId: string,
  memberIds: readonly string[],
): StaffAppointment {
  return {
    ...template,
    id: "",
    version: 0,
    academic_year_id: yearId,
    subject_ids: [...template.subject_ids],
    user_id:
      template.user_id && memberIds.includes(template.user_id)
        ? template.user_id
        : null,
    homeroom_class_id: null,
    is_department_head: false,
    duties: "",
    reduction_hours: 0,
    status: template.status === "재직" ? "배치 예정" : template.status,
  };
}

export type TeacherDirectory = Pick<
  StaffAppointment,
  | "id"
  | "display_name"
  | "user_id"
  | "subject_ids"
  | "primary_subject_id"
  | "department"
  | "is_department_head"
  | "duties"
  | "homeroom_class_id"
> & { active: boolean };
export const supportEntrySchema = z.object({
  id: z.string().min(1).max(80),
  semester: z.union([z.literal(1), z.literal(2)]),
  fromSubjectId: z.string().min(1).max(80),
  toSubjectId: z.string().min(1).max(80),
  hours: z.number().min(0).max(200),
});
export type SupportEntry = z.infer<typeof supportEntrySchema>;

export const virtualCourseSchema = z.object({
  id: z.string().min(1).max(80),
  semester: z.union([z.literal(1), z.literal(2)]),
  subjectId: z.string().min(1).max(80),
  name: z.string().trim().min(1).max(80),
  weekly: z.number().min(0).max(40),
  sections: z.number().int().min(0).max(80),
});
export type VirtualCourse = z.infer<typeof virtualCourseSchema>;

export const quotaEntrySchema = z.object({
  existing: z.number().int().min(0).max(150).optional(),
  vacancy: z.number().int().min(0).max(150).optional(),
  delta: z.number().int().min(-150).max(150).optional(),
  master: z.number().int().min(0).max(50).optional(),
  reduceRank1: z.boolean().optional(),
  reduceRank2: z.boolean().optional(),
  increaseCandidate: z.boolean().optional(),
});
export type QuotaEntry = z.infer<typeof quotaEntrySchema>;

const quotaCount = z.number().int().min(0).max(150).optional();
const flag = z.number().int().min(0).max(1).optional();
const quotaSchema = z.object({
  existing:quotaCount, vacancies:quotaCount, delta:z.number().int().min(-150).max(150).optional(),
  senior:flag, cut:flag, secondCut:flag, increase:flag
}).refine(q=>q.existing===undefined ? !q.vacancies&&!q.delta :
  (q.vacancies??0)<=q.existing && q.existing+(q.delta??0)>=0,
  "기존 정원과 결원, 정원 증감 요청을 확인하세요.");
const supportHours = z.number().min(0).max(2000).optional();
const hoursSchema = z.object({creative:supportHours, externalIn:supportHours,externalOut:supportHours});
export const scenarioSchema = z.object({
  quotas:z.record(z.uuid(),quotaSchema).optional(),
  hours:z.record(z.string().regex(/^[12]$/),z.record(z.uuid(),hoursSchema)).optional(),
  transfers:z.array(z.object({semester:z.union([z.literal(1),z.literal(2)]),from:z.uuid(),to:z.uuid(),
    hours:z.number().positive().max(2000)}).refine(t=>t.from!==t.to,"지원하는 교과와 받는 교과를 다르게 선택하세요.")).max(500).optional(),
  name: z.string().trim().min(1).max(100),
  classCounts: z.record(
    z.string().regex(/^[1-6]$/),
    z.number().int().min(0).max(40),
  ),
  weekly: z.record(z.string(), z.number().min(0).max(40)),
  staffCounts: z.record(z.uuid(), z.number().int().min(0).max(150)),
  targetHours: z.record(z.uuid(), z.number().min(1).max(40)),
  // Phase 4 backward-compatible optional extensions
  subjectOrder: z.array(z.string().min(1).max(80)).max(200).optional(),
  certificateMap: z
    .record(
      z.string(),
      z.object({
        certificateId: z.string().min(1).max(80),
        certificateName: z.string().trim().min(1).max(80),
      }),
    )
    .optional(),
  sectionCounts: z.record(z.string(), z.number().int().min(0).max(80)).optional(),
  includedCreativeIds: z.array(z.string().min(1).max(80)).max(100).optional(),
  virtualCourses: z.array(virtualCourseSchema).max(200).optional(),
  supports: z.array(supportEntrySchema).max(500).optional(),
  externalIn: z.record(z.string(), z.number().min(0).max(200)).optional(),
  externalOut: z.record(z.string(), z.number().min(0).max(200)).optional(),
  quota: z.record(z.string(), quotaEntrySchema).optional(),
  useTotalEstimate: z.boolean().optional(),
  supportRawDraft: z.record(z.string(), z.string().max(400)).optional(),
});
export type StaffingScenario = z.infer<typeof scenarioSchema>;

export const emptyScenario = (): StaffingScenario => ({
  name: "가상 편성안",
  classCounts: {},
  weekly: {},
  staffCounts: {},
  targetHours: {},
});

export type StaffingRow = {
  subjectId: string;
  name: string;
  creative: boolean;
  totalWeekly: number;
  estimatedWeekly?: number;
  staffCount: number;
  average: number | null;
  capacity: number;
  shortage: number | null;
  target: number;
  needed: number | null;
  assigned: number;
  estimated: boolean;
  incomplete: boolean;
  warnings: string[];
};
export function supplyFigures(scenario:StaffingScenario,semester:number,subjectId:string,weekly:number|null,creative:boolean){
  const q=scenario.quotas?.[subjectId];
  const hours=scenario.hours?.[semester]?.[subjectId];
  const incoming=scenario.transfers?.filter(t=>t.semester===semester&&t.to===subjectId).reduce((s,t)=>s+t.hours,0)??0;
  const outgoing=scenario.transfers?.filter(t=>t.semester===semester&&t.from===subjectId).reduce((s,t)=>s+t.hours,0)??0;
  const current=q?.existing==null?null:q.existing-(q.vacancies??0);
  const requested=q?.existing==null?null:q.existing+(q.delta??0);
  const activity=hours?.creative??(creative?weekly:0);
  const subject=creative?0:weekly;
  const total=subject==null||activity==null?null:subject+activity+outgoing-incoming-(hours?.externalIn??0)+(hours?.externalOut??0);
  const average=requested===0?0:requested==null||total==null?null:total/requested;
  return {subject,activity,incoming,outgoing,current,requested,total,average};
}

export type StaffingReport = {
  supply?:Record<string,ReturnType<typeof supplyFigures>>;
  semester: number;
  rows: StaffingRow[];
  issues: string[];
  details: {
    subjectId: string;
    grade: number;
    weekly: number | null;
    classes: number;
    source: string;
    estimatedWeekly?: number | null;
  }[];
};

export type ScenarioRecord = {
  id: string;
  workspace_id: string;
  academic_year_id: string;
  name: string;
  created_at: string;
  document: {
    scenario: StaffingScenario;
    reports: StaffingReport[];
    sourceVersions: Record<string, number>;
  };
};

export type TimetablePublication = {
  id: string;
  workspace_id: string;
  academic_year_id: string;
  source_version: number;
  published_at: string;
  document: unknown;
};

export type OperationNotification = {
  task_id?: string | null;
  task_version?: number | null;
  request_id?: string | null;
  request_version?: number | null;
  id: string;
  workspace_id: string;
  academic_year_id: string;
  user_id: string;
  title: string;
  body: string;
  created_at: string;
  read_at: string | null;
};

export type OperationsData = {
  effectiveTimetables?: {
    id: string;
    starts_on: string;
    published_at?: string;
    document: unknown;
    operation_stamp?: string;
  }[];
  resources?: import("./planning-resources").PlanningResources;
  rosterEmails?: Record<string,string> | null;
  directory: TeacherDirectory[];
  staff: StaffAppointment[];
  designs: Record<string, CurriculumDocument>;
  timetable: TimetableRecord | null;
  publication: TimetablePublication | null;
  scenarios: ScenarioRecord[];
  notifications: OperationNotification[];
};

export const emptyOperations = (): OperationsData => ({
  directory: [],
  staff: [],
  designs: {},
  timetable: null,
  publication: null,
  scenarios: [],
  notifications: [],
});

export const directoryEntry = (row: StaffAppointment): TeacherDirectory => ({
  id: row.id,
  display_name: row.display_name,
  user_id: row.user_id,
  subject_ids: row.subject_ids,
  primary_subject_id: row.primary_subject_id,
  department: row.department,
  is_department_head: row.status === "재직" && !!row.is_department_head,
  duties: row.duties,
  homeroom_class_id: row.homeroom_class_id,
  active: row.status === "재직" || row.status === "배치 예정",
});

/** Keep historical target/reduction values, but inactive appointments supply no current capacity. */
export function staffAvailableHours(
  row: Pick<StaffInput, "status" | "target_hours" | "reduction_hours">,
): number {
  return row.status === "재직" || row.status === "배치 예정"
    ? Math.max(0, row.target_hours - row.reduction_hours)
    : 0;
}

export const demandKey = (subjectId: string, grade: number, semester: number) =>
  `${subjectId}:${grade}:${semester}`;

export const semesterSubjectKey = (semester: 1 | 2, subjectId: string) =>
  `${semester}:${subjectId}`;

/** Format weekly average for screen ("—" when quota=0) or original print form (0 when quota=0). */
export function formatWeeklyAverage(
  average: number | null,
  target: "screen" | "original" = "screen",
): string {
  if (average === null || !Number.isFinite(average)) {
    return target === "original" ? "0" : "—";
  }
  const rounded = Math.round(average * 100) / 100;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1).replace(/\.0$/, "");
}

export function formatSupportList(
  items: readonly { subjectId: string; name: string; hours: number }[],
): string {
  if (!items.length) return "—";
  return items.map((item) => `${item.name}(${item.hours})`).join(", ");
}

/**
 * Parse a receiving subject's "지원받을 교과명" cell text (e.g. "국어(4), 체육(2)" or "국어 4, 기술 2").
 * Uses whitespace normalization ONLY for search lookup; flags self-support, negative/zero, duplicates,
 * ambiguous homonyms, and unlinked names as non-blocking warnings.
 */
export function parseSupportCell(
  rawText: string,
  toSubjectId: string,
  semester: 1 | 2,
  subjects: readonly { id: string; name: string }[],
  existingEntries: readonly SupportEntry[] = [],
): { entries: SupportEntry[]; warnings: string[] } {
  const trimmed = rawText.trim();
  if (!trimmed || trimmed === "—" || trimmed === "-") {
    return { entries: [], warnings: [] };
  }

  const tokens = trimmed
    .split(/[,;\n]+/)
    .map((t) => t.trim())
    .filter(Boolean);
  const warnings: string[] = [];
  const entries: SupportEntry[] = [];
  const seenFrom = new Set<string>();
  const existingByFrom = new Map(
    existingEntries
      .filter((e) => e.semester === semester && e.toSubjectId === toSubjectId)
      .map((e) => [e.fromSubjectId, e.id]),
  );

  for (const token of tokens) {
    // Support formats: "국어(4)", "국어 (4)", "국어(4시간)", "국어 4", "국어: 4"
    const match =
      token.match(/^(.+?)\s*\(\s*(-?\d+(?:\.\d+)?)\s*(?:시간|시수)?\s*\)$/) ??
      token.match(/^(.+?)\s*[:：]\s*(-?\d+(?:\.\d+)?)\s*(?:시간|시수)?$/) ??
      token.match(/^(.+?)\s+(-?\d+(?:\.\d+)?)\s*(?:시간|시수)?$/);
    if (!match) {
      warnings.push(`‘${token}’ 형식을 해석할 수 없습니다. ‘교과명(시수)’ 형식으로 입력하세요.`);
      continue;
    }

    const rawName = match[1].trim();
    const hours = Number(match[2]);
    if (!Number.isFinite(hours) || hours <= 0) {
      warnings.push(`‘${rawName}’ 지원 시수는 0보다 큰 수여야 합니다.`);
      continue;
    }

    // Exact match first, then whitespace-normalized search
    const exact = subjects.filter((s) => s.name.trim() === rawName);
    let resolved: { id: string; name: string } | undefined;
    if (exact.length === 1) {
      resolved = exact[0];
    } else if (exact.length > 1) {
      warnings.push(`동명 표시과목 ‘${rawName}’이(가) 여러 건 있어 연결을 확인해야 합니다.`);
      continue;
    } else {
      const normalized = normalizeSearchName(rawName);
      const ws = subjects.filter((s) => normalizeSearchName(s.name) === normalized);
      if (ws.length === 1) {
        resolved = ws[0];
      } else if (ws.length > 1) {
        warnings.push(`표시과목 ‘${rawName}’이(가) 여러 과목과 일치해 확인이 필요합니다.`);
        continue;
      } else {
        warnings.push(`지원 교과 ‘${rawName}’을(를) 찾을 수 없습니다.`);
        continue;
      }
    }

    if (resolved.id === toSubjectId) {
      warnings.push(`자기 자신(${resolved.name})을 지원 교과로 지정할 수 없습니다.`);
      continue;
    }
    if (seenFrom.has(resolved.id)) {
      warnings.push(`‘${resolved.name}’ 지원 항목이 중복 입력되었습니다.`);
      continue;
    }
    seenFrom.add(resolved.id);
    entries.push({
      id: existingByFrom.get(resolved.id) ?? `sup-${semester}-${resolved.id}-${toSubjectId}`,
      semester,
      fromSubjectId: resolved.id,
      toSubjectId,
      hours,
    });
  }

  return { entries, warnings };
}

/** Replace only the receiving subject's support entries for the given semester, keeping all other supports intact. */
export function applySupportCellEdit(
  scenario: StaffingScenario,
  semester: 1 | 2,
  toSubjectId: string,
  rawText: string,
  subjects: readonly { id: string; name: string }[],
): { scenario: StaffingScenario; warnings: string[] } {
  const existing = scenario.supports ?? [];
  const parsed = parseSupportCell(rawText, toSubjectId, semester, subjects, existing);
  const kept = existing.filter(
    (s) => !(s.semester === semester && s.toSubjectId === toSubjectId),
  );
  const key = semesterSubjectKey(semester, toSubjectId);
  const nextRawDraft = { ...(scenario.supportRawDraft ?? {}) };
  if (parsed.warnings.length > 0) {
    nextRawDraft[key] = rawText;
  } else {
    delete nextRawDraft[key];
  }
  return {
    scenario: {
      ...scenario,
      supports: [...kept, ...parsed.entries],
      supportRawDraft: Object.keys(nextRawDraft).length ? nextRawDraft : undefined,
    },
    warnings: parsed.warnings,
  };
}

/** A staffing forecast uses recurring weekly lessons, never integer-truncated annual hours or credits. */
export function staffingReport(
  c: Context,
  semester: number,
  scenario: StaffingScenario = emptyScenario(),
): StaffingReport {
  const operations = c.operations ?? emptyOperations(),
    issues: string[] = [],
    details: StaffingReport["details"] = [];
  const rows: StaffingRow[] = [];
  const groupNameById = new Map(c.groups.map((g) => [g.id, g.name]));
  const supply: NonNullable<StaffingReport["supply"]> = {};
  for (const teacher of operations.staff.filter(
    (t) => t.status !== "재직" && t.status !== "배치 예정",
  )) {
    if (
      operations.timetable?.document.weekly.some(
        (x) =>
          x.teacherId === teacher.id ||
          (!!teacher.user_id && x.teacherId === teacher.user_id),
      )
    )
      issues.push(
        `${teacher.display_name}: ${teacher.status} 상태이지만 수업 배정이 남아 있습니다. 담당자가 재배정을 검토하세요.`,
      );
  }
  for (const grade of c.grades) {
    const plan = c.plans.find(
      (p) => p.cohort_year === (c.year?.year ?? 0) - grade + 1,
    );
    if (!plan) issues.push(`${grade}학년 입학년도 편성표가 없습니다.`);
    else if (plan.unit !== "hours")
      issues.push(
        `${grade}학년은 학점 편성입니다. 주당 수업 횟수는 가상안에서 직접 지정해 주세요.`,
      );
  }

  for (const subject of c.subjects) {
    let totalWeekly = 0,
      estimatedWeeklyTotal = 0,
      estimated = false;
    const warnings: string[] = [];
    const rawGroup = groupNameById.get(subject.group_id) ?? "";

    for (const grade of c.grades) {
      const plan = c.plans.find(
          (p) => p.cohort_year === (c.year?.year ?? 0) - grade + 1,
        ),
        doc = plan ? operations.designs[plan.id] : undefined;
      const key = demandKey(subject.id, grade, semester);
      const sectionOverride = scenario.sectionCounts?.[key];
      const classes =
        sectionOverride ??
        scenario.classCounts[String(grade)] ??
        c.classes.filter((x) => x.grade === grade).length;
      const override = scenario.weekly[key];
      const cell = doc?.cells.find(
        (x) =>
          x.subjectId === subject.id &&
          x.grade === grade &&
          x.semester === semester,
      );
      const legacy = c.hours.find(
        (x) =>
          x.plan_id === plan?.id &&
          x.subject_id === subject.id &&
          x.grade === grade &&
          x.semester === semester,
      );
      const isExcluded = Boolean(doc?.excludedSubjectIds?.includes(subject.id));

      let weekly: number | null = 0,
        estimatedWeekly: number | null = null,
        source = "미편성";

      // Fix precedence: check curriculum exclusion BEFORE applying old scenario.weekly override.
      // Preserves old override in scenario.weekly without counting excluded subjects in active demand.
      if (isExcluded) {
        weekly = 0;
        source = override !== undefined ? "선택 제외 (기존 가상안 값 보존)" : "선택 제외";
        if (override !== undefined) {
          warnings.push(
            `${grade}학년에서 제외된 과목입니다. 기존 가상안 수동값(${override})은 보존하되 현재 수요에서 제외했습니다.`,
          );
        }
      } else if (override !== undefined) {
        weekly = override;
        source = "가상안";
      } else if (plan?.unit === "credits" && (cell || legacy)) {
        weekly = null;
        source = "학점: 주당 횟수 미정";
      } else if (cell && doc && pairedInputBasis(doc, cell) === "total") {
        const weeks = weekRule(doc, grade, semester).count;
        const sc = semesterScenarios(doc, cell);
        const activeTotal = isFreeSemester(doc, grade, semester) ? sc.adjusted : sc.normal;
        estimatedWeekly = weeks > 0 ? Math.round((activeTotal / weeks) * 100) / 100 : null;
        if (scenario.useTotalEstimate && estimatedWeekly !== null) {
          weekly = estimatedWeekly;
          estimated = true;
          source = "총시수 환산 추정";
        } else {
          weekly = null;
          source = "학기 총시수 입력: 주당 배당 미정";
        }
        warnings.push(`${grade}학년의 총시수 환산값은 실제 주당 수업 배당과 구분합니다.`);
      } else if (cell && doc) {
        // Avoid double-counting normal vs free semester: read the active scenario for the term
        const sc = semesterScenarios(doc, cell);
        weekly = isFreeSemester(doc, grade, semester) ? sc.adjustedWeekly : cell.weekly;
        source = isFreeSemester(doc, grade, semester)
          ? "교육과정 자유학기 운영"
          : "교육과정 주당 입력";
        if (cell.manual || cell.adjustments.some((x) => x.hours !== 0))
          warnings.push(
            `${grade}학년의 행사·직접 조정 시수는 정규 주당 수업과 구분합니다.`,
          );
      } else if (legacy?.hours) {
        estimatedWeekly = Math.round((legacy.hours / 16) * 100) / 100;
        if (scenario.useTotalEstimate) {
          weekly = estimatedWeekly;
          estimated = true;
          source = "학기 총시수 환산 추정";
        } else {
          weekly = null;
          source = "학기 총시수만 있음";
        }
        warnings.push(
          `${grade}학년은 주당 입력이 없어 전체 수요에서 제외했습니다.`,
        );
      }

      if (
        !isExcluded &&
        doc?.choiceSets?.some(
          (x) =>
            x.grade === grade &&
            x.semester === semester &&
            x.subjectIds.includes(subject.id),
        )
      ) {
        if (sectionOverride === undefined) {
          estimated = true;
          warnings.push(
            `${grade}학년 선택과목은 전체 학급 개설 가정입니다. 실제 분반 수를 별도 검토하세요.`,
          );
        }
      }
      details.push({
        subjectId: subject.id,
        grade,
        weekly,
        classes,
        source,
        estimatedWeekly,
      });
      if (weekly !== null) totalWeekly += weekly * classes;
      if (estimatedWeekly !== null) estimatedWeeklyTotal += estimatedWeekly * classes;
      else if (weekly !== null) estimatedWeeklyTotal += weekly * classes;
    }

    // Add explicit virtual courses targeting this subject & semester (distinct from excluded curriculum overrides)
    const virtualForSubject = (scenario.virtualCourses ?? []).filter(
      (v) => v.semester === semester && v.subjectId === subject.id,
    );
    for (const vc of virtualForSubject) {
      totalWeekly += vc.weekly * vc.sections;
      estimatedWeeklyTotal += vc.weekly * vc.sections;
    }

    // Assign each teacher's capacity to ONE primary subject. Qualifications do not multiply headcount.
    const staff = operations.staff.filter(
      (x) =>
        x.primary_subject_id === subject.id &&
        (x.status === "재직" || x.status === "배치 예정"),
    );
    const count = scenario.staffCounts[subject.id] ?? staff.length;
    const target =
      scenario.targetHours[subject.id] ??
      (staff.length
        ? staff.reduce((n, x) => n + x.target_hours, 0) / staff.length || 18
        : 18);
    const capacity =
      scenario.staffCounts[subject.id] !== undefined ||
      scenario.targetHours[subject.id] !== undefined
        ? count * target
        : staff.reduce((n, x) => n + staffAvailableHours(x), 0);
    const assigned = (operations.timetable?.document.weekly ?? []).filter(
      (x) => x.subjectId === subject.id,
    ).length;
    const missing = details.some(
      (x) => x.subjectId === subject.id && x.weekly === null,
    );

    const anyDoc = Object.values(operations.designs)[0];
    const resolvedArea = anyDoc
      ? resolveSubjectArea(anyDoc, subject.id, rawGroup, subject.name)
      : /창의적|창체/.test(rawGroup)
        ? "creative"
        : "subject";
    const resolvedName = anyDoc
      ? resolveSubjectName(anyDoc, subject.id, subject.name)
      : subject.name;
    const resolvedGroup = anyDoc
      ? resolveSubjectGroup(anyDoc, subject.id, rawGroup)
      : rawGroup;
    const isCreative =
      resolvedArea === "creative" || /창의적|창체/.test(resolvedGroup);
    supply[subject.id] = supplyFigures(scenario, semester, subject.id, missing ? null : totalWeekly, isCreative);

    if (totalWeekly || count || assigned || missing || staff.length || scenario.staffCounts[subject.id] !== undefined || virtualForSubject.length > 0) {
      rows.push({
        subjectId: subject.id,
        name: resolvedName,
        creative: isCreative,
        totalWeekly,
        estimatedWeekly: estimatedWeeklyTotal,
        staffCount: count,
        average: count && !missing ? totalWeekly / count : null,
        capacity,
        shortage: missing ? null : totalWeekly - capacity,
        target,
        needed: missing
          ? null
          : Math.ceil(
              (totalWeekly + Math.max(0, count * target - capacity)) / target,
            ),
        assigned,
        estimated,
        incomplete: missing,
        warnings: [...new Set(warnings)],
      });
    }
  }
  if (!c.classes.length)
    issues.push(
      "등록된 학급이 없습니다. 학급 설정 또는 가상 학급 수를 확인하세요.",
    );
  if (!canPlan(c, "staffing"))
    issues.push("교원 수급 분석은 운영 담당자에게 제공됩니다.");
  return { semester, rows, supply, issues: [...new Set(issues)], details };
}

export type SupportRelation = {
  supportId: string;
  subjectId: string;
  name: string;
  hours: number;
};

export type StaffingReviewItem = {
  subjectId: string;
  subjectName: string;
  field: "intraReceived" | "quota" | "demand";
  message: string;
};

export type StaffingSheetColumn = {
  id: string;
  name: string;
  memberSubjectIds: string[];
  creative: boolean;
  creativeIncludedInDemand: boolean;
  gradeBreakdown: Record<number, { weekly: number | null; classes: number; total: number }>;
  courseDemand: number;
  creativeIncluded: number;
  intraGivenList: SupportRelation[];
  intraGivenText: string;
  intraGivenHours: number;
  intraReceivedList: SupportRelation[];
  intraReceivedText: string;
  intraReceivedHours: number;
  externalIn: number;
  externalOut: number;
  assignedLoad: number;
  // Annual shared quota fields
  existingQuota: number;
  vacancy: number;
  currentStaff: number;
  quotaDelta: number;
  requestedQuota: number;
  masterCount: number;
  reduceRank1: boolean;
  reduceRank2: boolean;
  increaseCandidate: boolean;
  weeklyAverage: number | null;
  // Current roster capacity reference
  rosterCapacity: number;
  rosterTarget: number;
  assignedTimetableHours: number;
  estimated: boolean;
  incomplete: boolean;
  warnings: string[];
};

export type StaffingSheetModel = {
  semester: 1 | 2;
  columns: StaffingSheetColumn[];
  totalCourseDemand: number;
  totalCreativeIncluded: number;
  totalIntraGiven: number;
  totalIntraReceived: number;
  totalExternalIn: number;
  totalExternalOut: number;
  totalAssignedLoad: number;
  totalExistingQuota: number;
  totalVacancy: number;
  totalCurrentStaff: number;
  totalQuotaDelta: number;
  totalRequestedQuota: number;
  referenceSource: "draft" | "published" | "mixed" | "none";
  sourceVersions: Record<string, number>;
  reviewItems: StaffingReviewItem[];
  issues: string[];
};

export type AnnualStaffingSummaryRow = {
  id: string;
  name: string;
  existingQuota: number;
  vacancy: number;
  currentStaff: number;
  quotaDelta: number;
  requestedQuota: number;
  masterCount: number;
  reduceRank1: boolean;
  reduceRank2: boolean;
  increaseCandidate: boolean;
  sem1Load: number;
  sem1Avg: number | null;
  sem2Load: number;
  sem2Avg: number | null;
  annualAvg: number | null;
  rosterCapacity: number;
  rosterTarget: number;
  assignedTimetableHours: number;
};

export type AnnualStaffingSummary = {
  rows: AnnualStaffingSummaryRow[];
  sem1: StaffingSheetModel;
  sem2: StaffingSheetModel;
  totals: {
    existingQuota: number;
    vacancy: number;
    currentStaff: number;
    quotaDelta: number;
    requestedQuota: number;
    masterCount: number;
    sem1Load: number;
    sem2Load: number;
  };
};

/**
 * Compute the editable transposed staffing sheet model for semester 1 or 2.
 * Columns = certificate display subjects (ordered by annual `subjectOrder`).
 * Bidirectional intra-school support is stored ONCE on the receiving side and
 * automatically reverse-projected onto providing subjects so sum(given) === sum(received).
 */
export function computeStaffingSheet(
  c: Context,
  semester: 1 | 2,
  scenario: StaffingScenario = emptyScenario(),
): StaffingSheetModel {
  const report = staffingReport(c, semester, scenario);
  const refBundle = resolveCurriculumReferences(c, {
    purpose: "staffing",
    certificateMap: scenario.certificateMap as CertificateSubjectMapping | undefined,
  });
  const certMap = scenario.certificateMap ?? {};
  const includedCreativeSet = new Set(scenario.includedCreativeIds ?? []);
  const operations = c.operations ?? emptyOperations();
  const anyDoc = Object.values(operations.designs)[0];
  const groupNameById = new Map(c.groups.map((g) => [g.id, g.name]));

  // 1) Group subjects into certificate display subjects
  type Bucket = {
    id: string;
    name: string;
    memberSubjectIds: string[];
    creative: boolean;
    creativeIncludedInDemand: boolean;
    courseDemand: number;
    creativeIncluded: number;
    defaultStaffCount: number;
    rosterCapacity: number;
    rosterTargetSum: number;
    rosterTargetCount: number;
    assignedTimetableHours: number;
    estimated: boolean;
    incomplete: boolean;
    warnings: string[];
    gradeBreakdown: Record<number, { weekly: number | null; classes: number; total: number }>;
  };

  const buckets = new Map<string, Bucket>();
  const subjectToCertId = new Map<string, string>();
  const rowById = new Map(report.rows.map((r) => [r.subjectId, r]));

  // Seed all subjects from report + active context subjects
  const candidateSubjectIds = new Set<string>([
    ...report.rows.map((r) => r.subjectId),
    ...c.subjects.map((s) => s.id),
  ]);

  for (const subject of c.subjects) {
    if (!candidateSubjectIds.has(subject.id)) continue;
    const row = rowById.get(subject.id);
    const rawGroup = groupNameById.get(subject.group_id) ?? "";
    const resolvedName = anyDoc
      ? resolveSubjectName(anyDoc, subject.id, subject.name)
      : subject.name;
    const mapped = certMap[subject.id];
    const certId = mapped?.certificateId || subject.id;
    const certName = mapped?.certificateName?.trim() || row?.name || resolvedName;
    subjectToCertId.set(subject.id, certId);

    const isCreative =
      row?.creative ??
      ((anyDoc
        ? resolveSubjectArea(anyDoc, subject.id, rawGroup, subject.name) === "creative"
        : false) ||
        /창의적|창체/.test(rawGroup));
    const creativeIncludedHere = isCreative && includedCreativeSet.has(subject.id);

    const hasDemandOrQuota =
      Boolean(row) ||
      Boolean(scenario.quota?.[certId]) ||
      Boolean(scenario.supports?.some((s) => s.fromSubjectId === certId || s.toSubjectId === certId)) ||
      Boolean(scenario.externalIn?.[semesterSubjectKey(semester, certId)]) ||
      Boolean(scenario.externalOut?.[semesterSubjectKey(semester, certId)]);
    if (!hasDemandOrQuota) continue;

    const bucket = buckets.get(certId) ?? {
      id: certId,
      name: certName,
      memberSubjectIds: [],
      creative: isCreative,
      creativeIncludedInDemand: creativeIncludedHere,
      courseDemand: 0,
      creativeIncluded: 0,
      defaultStaffCount: 0,
      rosterCapacity: 0,
      rosterTargetSum: 0,
      rosterTargetCount: 0,
      assignedTimetableHours: 0,
      estimated: false,
      incomplete: false,
      warnings: [],
      gradeBreakdown: {},
    };

    if (!bucket.memberSubjectIds.includes(subject.id)) {
      bucket.memberSubjectIds.push(subject.id);
    }
    if (!isCreative) bucket.creative = false;
    if (creativeIncludedHere) bucket.creativeIncludedInDemand = true;

    if (row) {
      if (isCreative) {
        if (creativeIncludedHere) bucket.creativeIncluded += row.totalWeekly;
      } else {
        bucket.courseDemand += row.totalWeekly;
      }
      bucket.defaultStaffCount += row.staffCount;
      bucket.rosterCapacity += row.capacity;
      bucket.rosterTargetSum += row.target;
      bucket.rosterTargetCount += 1;
      bucket.assignedTimetableHours += row.assigned;
      if (row.estimated) bucket.estimated = true;
      if (row.incomplete) bucket.incomplete = true;
      bucket.warnings.push(...row.warnings);
    }

    for (const grade of c.grades) {
      const det = report.details.find(
        (d) => d.subjectId === subject.id && d.grade === grade,
      );
      if (!det) continue;
      const prev = bucket.gradeBreakdown[grade] ?? {
        weekly: 0,
        classes: det.classes,
        total: 0,
      };
      const addWeekly = det.weekly ?? 0;
      const addTotal = det.weekly !== null ? det.weekly * det.classes : 0;
      bucket.gradeBreakdown[grade] = {
        weekly:
          det.weekly === null && prev.total === 0
            ? null
            : (prev.weekly ?? 0) + addWeekly,
        classes: det.classes,
        total: prev.total + addTotal,
      };
    }

    buckets.set(certId, bucket);
  }

  // Order columns by annual `scenario.subjectOrder` first, then insertion order
  const orderedIds: string[] = [];
  for (const id of scenario.subjectOrder ?? []) {
    if (buckets.has(id) && !orderedIds.includes(id)) orderedIds.push(id);
  }
  for (const id of buckets.keys()) {
    if (!orderedIds.includes(id)) orderedIds.push(id);
  }

  // 2) Resolve semester intra-school supports (single source of truth stored on receiving side)
  const reviewItems: StaffingReviewItem[] = [];
  const validSemSupports: SupportEntry[] = [];
  const seenPairs = new Set<string>();

  for (const entry of scenario.supports ?? []) {
    if (entry.semester !== semester) continue;
    const fromId = buckets.has(entry.fromSubjectId)
      ? entry.fromSubjectId
      : subjectToCertId.get(entry.fromSubjectId) ?? entry.fromSubjectId;
    const toId = buckets.has(entry.toSubjectId)
      ? entry.toSubjectId
      : subjectToCertId.get(entry.toSubjectId) ?? entry.toSubjectId;
    const fromBucket = buckets.get(fromId);
    const toBucket = buckets.get(toId);

    if (!fromBucket || !toBucket) {
      reviewItems.push({
        subjectId: toBucket ? toId : fromId,
        subjectName: toBucket?.name ?? fromBucket?.name ?? toId,
        field: "intraReceived",
        message: `지원 연결(${fromBucket?.name ?? fromId} → ${toBucket?.name ?? toId}) 대상 과목을 확인할 수 없습니다.`,
      });
      continue;
    }
    if (fromId === toId) {
      reviewItems.push({
        subjectId: toId,
        subjectName: toBucket.name,
        field: "intraReceived",
        message: `${toBucket.name}: 자기 자신에게 시수를 지원할 수 없습니다.`,
      });
      continue;
    }
    if (!Number.isFinite(entry.hours) || entry.hours <= 0) {
      reviewItems.push({
        subjectId: toId,
        subjectName: toBucket.name,
        field: "intraReceived",
        message: `${toBucket.name}: ${fromBucket.name} 지원 시수는 양수여야 합니다.`,
      });
      continue;
    }
    const pairKey = `${fromId}->${toId}`;
    if (seenPairs.has(pairKey)) {
      reviewItems.push({
        subjectId: toId,
        subjectName: toBucket.name,
        field: "intraReceived",
        message: `${toBucket.name}: ${fromBucket.name} 지원 항목이 중복되어 첫 항목만 집계했습니다.`,
      });
      continue;
    }
    seenPairs.add(pairKey);
    validSemSupports.push({ ...entry, fromSubjectId: fromId, toSubjectId: toId });
  }

  // Re-check any saved raw support draft errors
  for (const id of orderedIds) {
    const rawDraft = scenario.supportRawDraft?.[semesterSubjectKey(semester, id)];
    if (!rawDraft) continue;
    const subjectList = orderedIds.map((sid) => ({ id: sid, name: buckets.get(sid)!.name }));
    const parsed = parseSupportCell(rawDraft, id, semester, subjectList);
    for (const w of parsed.warnings) {
      reviewItems.push({
        subjectId: id,
        subjectName: buckets.get(id)!.name,
        field: "intraReceived",
        message: `${buckets.get(id)!.name}: ${w}`,
      });
    }
  }

  // 3) Assemble columns with exact formulas
  const columns: StaffingSheetColumn[] = [];
  let totalCourseDemand = 0;
  let totalCreativeIncluded = 0;
  let totalIntraGiven = 0;
  let totalIntraReceived = 0;
  let totalExternalIn = 0;
  let totalExternalOut = 0;
  let totalAssignedLoad = 0;
  let totalExistingQuota = 0;
  let totalVacancy = 0;
  let totalCurrentStaff = 0;
  let totalQuotaDelta = 0;
  let totalRequestedQuota = 0;

  for (const id of orderedIds) {
    const bucket = buckets.get(id)!;
    const intraGivenList: SupportRelation[] = validSemSupports
      .filter((s) => s.fromSubjectId === id)
      .map((s) => ({
        supportId: s.id,
        subjectId: s.toSubjectId,
        name: buckets.get(s.toSubjectId)?.name ?? s.toSubjectId,
        hours: s.hours,
      }));
    const intraReceivedList: SupportRelation[] = validSemSupports
      .filter((s) => s.toSubjectId === id)
      .map((s) => ({
        supportId: s.id,
        subjectId: s.fromSubjectId,
        name: buckets.get(s.fromSubjectId)?.name ?? s.fromSubjectId,
        hours: s.hours,
      }));

    const intraGivenHours = intraGivenList.reduce((sum, x) => sum + x.hours, 0);
    const intraReceivedHours = intraReceivedList.reduce((sum, x) => sum + x.hours, 0);
    const extKey = semesterSubjectKey(semester, id);
    const externalIn = scenario.externalIn?.[extKey] ?? 0;
    const externalOut = scenario.externalOut?.[extKey] ?? 0;

    // Exact formula: 담당시수 = 교과 수요 + 산입 창체 + 교내 지원할 시수 − 교내 지원받을 시수 − 타교에서 받을 시수 + 타교에 지원할 시수
    const assignedLoad =
      bucket.courseDemand +
      bucket.creativeIncluded +
      intraGivenHours -
      intraReceivedHours -
      externalIn +
      externalOut;

    // Annual shared quota: 현원 = 기존 정원 − 결원, 요청정원 = 기존 정원 + 증감 (never double-counting future candidates)
    const q = scenario.quota?.[id];
    const existingQuota = q?.existing ?? bucket.defaultStaffCount;
    const vacancy = q?.vacancy ?? 0;
    const currentStaff = existingQuota - vacancy;
    const quotaDelta = q?.delta ?? 0;
    const requestedQuota = existingQuota + quotaDelta;
    const masterCount = q?.master ?? 0;
    const reduceRank1 = Boolean(q?.reduceRank1);
    const reduceRank2 = Boolean(q?.reduceRank2);
    const increaseCandidate = Boolean(q?.increaseCandidate);

    const weeklyAverage = requestedQuota > 0 ? assignedLoad / requestedQuota : null;

    const colWarnings = [...new Set(bucket.warnings)];
    const grossDemand = bucket.courseDemand + bucket.creativeIncluded;
    if (intraReceivedHours > grossDemand && grossDemand >= 0) {
      const msg = `${bucket.name}: 지원받을 시수(${intraReceivedHours})가 교과 수요(${grossDemand})를 초과했습니다.`;
      colWarnings.push(msg);
      reviewItems.push({
        subjectId: id,
        subjectName: bucket.name,
        field: "intraReceived",
        message: msg,
      });
    }
    if (requestedQuota <= 0 && assignedLoad > 0) {
      const msg = `${bucket.name}: 요청정원이 0인 상태에서 담당시수 ${assignedLoad}시간이 남아 있습니다. 다른 지원 교과를 추가하거나 정원을 검토하세요.`;
      colWarnings.push(msg);
      reviewItems.push({
        subjectId: id,
        subjectName: bucket.name,
        field: "intraReceived",
        message: msg,
      });
    }
    if (assignedLoad < 0) {
      const msg = `${bucket.name}: 담당시수가 음수(${assignedLoad})입니다. 지원 및 타교 시수를 확인하세요.`;
      colWarnings.push(msg);
      reviewItems.push({
        subjectId: id,
        subjectName: bucket.name,
        field: "intraReceived",
        message: msg,
      });
    }

    totalCourseDemand += bucket.courseDemand;
    totalCreativeIncluded += bucket.creativeIncluded;
    totalIntraGiven += intraGivenHours;
    totalIntraReceived += intraReceivedHours;
    totalExternalIn += externalIn;
    totalExternalOut += externalOut;
    totalAssignedLoad += assignedLoad;
    totalExistingQuota += existingQuota;
    totalVacancy += vacancy;
    totalCurrentStaff += currentStaff;
    totalQuotaDelta += quotaDelta;
    totalRequestedQuota += requestedQuota;

    columns.push({
      id,
      name: bucket.name,
      memberSubjectIds: bucket.memberSubjectIds,
      creative: bucket.creative,
      creativeIncludedInDemand: bucket.creativeIncludedInDemand,
      gradeBreakdown: bucket.gradeBreakdown,
      courseDemand: bucket.courseDemand,
      creativeIncluded: bucket.creativeIncluded,
      intraGivenList,
      intraGivenText: formatSupportList(intraGivenList),
      intraGivenHours,
      intraReceivedList,
      intraReceivedText: formatSupportList(intraReceivedList),
      intraReceivedHours,
      externalIn,
      externalOut,
      assignedLoad,
      existingQuota,
      vacancy,
      currentStaff,
      quotaDelta,
      requestedQuota,
      masterCount,
      reduceRank1,
      reduceRank2,
      increaseCandidate,
      weeklyAverage,
      rosterCapacity: bucket.rosterCapacity,
      rosterTarget: bucket.rosterTargetCount
        ? bucket.rosterTargetSum / bucket.rosterTargetCount
        : 18,
      assignedTimetableHours: bucket.assignedTimetableHours,
      estimated: bucket.estimated,
      incomplete: bucket.incomplete,
      warnings: colWarnings,
    });
  }

  return {
    semester,
    columns,
    totalCourseDemand,
    totalCreativeIncluded,
    totalIntraGiven,
    totalIntraReceived,
    totalExternalIn,
    totalExternalOut,
    totalAssignedLoad,
    totalExistingQuota,
    totalVacancy,
    totalCurrentStaff,
    totalQuotaDelta,
    totalRequestedQuota,
    referenceSource: refBundle.source,
    sourceVersions: refBundle.sourceVersions,
    reviewItems,
    issues: report.issues,
  };
}

/** Combine semester 1 & semester 2 sheet models with annual shared quota into the annual statistics summary. */
export function computeAnnualStaffingSummary(
  c: Context,
  scenario: StaffingScenario = emptyScenario(),
): AnnualStaffingSummary {
  const sem1 = computeStaffingSheet(c, 1, scenario);
  const sem2 = computeStaffingSheet(c, 2, scenario);
  const byId1 = new Map(sem1.columns.map((col) => [col.id, col]));
  const byId2 = new Map(sem2.columns.map((col) => [col.id, col]));

  const allIds: string[] = [];
  for (const id of scenario.subjectOrder ?? []) {
    if ((byId1.has(id) || byId2.has(id)) && !allIds.includes(id)) allIds.push(id);
  }
  for (const col of [...sem1.columns, ...sem2.columns]) {
    if (!allIds.includes(col.id)) allIds.push(col.id);
  }

  const rows: AnnualStaffingSummaryRow[] = allIds.map((id) => {
    const c1 = byId1.get(id);
    const c2 = byId2.get(id);
    const base = c1 ?? c2!;
    const sem1Load = c1?.assignedLoad ?? 0;
    const sem2Load = c2?.assignedLoad ?? 0;
    const requestedQuota = base.requestedQuota;
    const annualAvg =
      requestedQuota > 0 ? (sem1Load + sem2Load) / (2 * requestedQuota) : null;
    return {
      id,
      name: base.name,
      existingQuota: base.existingQuota,
      vacancy: base.vacancy,
      currentStaff: base.currentStaff,
      quotaDelta: base.quotaDelta,
      requestedQuota,
      masterCount: base.masterCount,
      reduceRank1: base.reduceRank1,
      reduceRank2: base.reduceRank2,
      increaseCandidate: base.increaseCandidate,
      sem1Load,
      sem1Avg: c1?.weeklyAverage ?? null,
      sem2Load,
      sem2Avg: c2?.weeklyAverage ?? null,
      annualAvg,
      rosterCapacity: base.rosterCapacity,
      rosterTarget: base.rosterTarget,
      assignedTimetableHours: base.assignedTimetableHours,
    };
  });

  return {
    rows,
    sem1,
    sem2,
    totals: {
      existingQuota: rows.reduce((s, r) => s + r.existingQuota, 0),
      vacancy: rows.reduce((s, r) => s + r.vacancy, 0),
      currentStaff: rows.reduce((s, r) => s + r.currentStaff, 0),
      quotaDelta: rows.reduce((s, r) => s + r.quotaDelta, 0),
      requestedQuota: rows.reduce((s, r) => s + r.requestedQuota, 0),
      masterCount: rows.reduce((s, r) => s + r.masterCount, 0),
      sem1Load: rows.reduce((s, r) => s + r.sem1Load, 0),
      sem2Load: rows.reduce((s, r) => s + r.sem2Load, 0),
    },
  };
}
