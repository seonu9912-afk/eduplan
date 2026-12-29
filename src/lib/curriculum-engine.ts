import type { Context, Row } from "./models";
import type { TableRow } from "./dynamic-table";
import {
  type CurriculumDocument,
  type DesignCell,
  type ScenarioHourField,
  studentChoiceHours,
  evaluateCell,
  freeSemesterKeys,
  isFreeSemester,
  matchGroup,
  resolveSubjectArea,
  resolveSubjectGroup,
  resolveSubjectName,
  subjectStandardGroup,
  pairedWeekly,
  semesterScenarios,
  sportsEntitlementByGrade,
  isSchoolSportsClubSubject,
  validateDocument,
  weekRule,
} from "./curriculum-design";
import {
  CURRICULUM_AREA_META,
  type CurriculumArea,
  type CurriculumStandard,
  areaFromLabel,
  curriculumStandardFor,
  countsTowardMiddleSubjectLimit,
  maximumStudentSubjectCount,
  orderedCurriculumSubjectsV3,
} from "./curriculum-standards";

type Plan = Row<"curriculum_plans">;

export type CellIndex = Map<string, DesignCell>;

export const cellIndexKey = (subjectId: string, grade: number, semester: number) =>
  `${subjectId}|${grade}|${semester}`;

export function buildCellIndex(doc: CurriculumDocument | null | undefined): CellIndex {
  const index: CellIndex = new Map();
  if (!doc) return index;
  for (const cell of doc.cells) {
    index.set(cellIndexKey(cell.subjectId, cell.grade, cell.semester), cell);
  }
  return index;
}

export type WorksheetColumn = {
  grade: number;
  semester: number;
  plan: Plan | undefined;
  field: ScenarioHourField | "year";
  isFreeColumn: boolean;
  isTermEnd: boolean;
  isGradeEnd: boolean;
};

export type VarianceTone = "normal" | "caution" | "warning" | "none";

export type WorksheetRowModel = {
  subject: Context["subjects"][number];
  area: CurriculumArea;
  groupId: string;
  groupName: string;
  rowIndex: number;
  normalTotal: number;
  freeTotal: number;
  values: (number | null)[];
  otherAdjustments: number[];
  isDraft?: boolean;
};

const rawText = (value: unknown) =>
  (Array.isArray(value) ? String(value[0] ?? "") : value == null ? "" : String(value)).trim();

export type ResolvedRowIdentity = {
  area: CurriculumArea;
  group: string;
  name: string;
  singleMergedLabel?: boolean;
};

/** Resolve A/B/C from a draft row, following explicit A/B vertical merges and B:C horizontal single-label merges without copying A into B or overriding explicit A. */
export function resolveDraftIdentity(
  row: TableRow,
  allRowsById: ReadonlyMap<string, { area: string; group: string; subject: string }>,
  sheet?: CurriculumDocument["sheet"],
): ResolvedRowIdentity | null {
  let areaText = rawText(row.cells.area);
  let groupText = rawText(row.cells.group);
  let nameText = rawText(row.cells.subject);

  const layoutMerges = sheet?.layout?.merges ?? [];
  const presentationMerges = sheet?.presentation?.merges ?? [];

  if (!areaText) {
    const lm = layoutMerges.find((m) => m.columns.includes("area") && m.rows.includes(row.id));
    if (lm) areaText = allRowsById.get(lm.rows[0])?.area ?? "";
    if (!areaText) {
      const pm = presentationMerges.find((m) => m.columnId === "area" && m.rowIds.includes(row.id));
      if (pm) areaText = allRowsById.get(pm.rowIds[0])?.area ?? "";
    }
  }

  if (!groupText) {
    const lm = layoutMerges.find((m) => m.columns.includes("group") && m.rows.includes(row.id));
    if (lm) groupText = allRowsById.get(lm.rows[0])?.group ?? "";
    if (!groupText) {
      const pm = presentationMerges.find((m) => m.columnId === "group" && m.rowIds.includes(row.id));
      if (pm) groupText = allRowsById.get(pm.rowIds[0])?.group ?? "";
    }
  }

  let singleMergedLabel = false;
  if (!nameText && groupText) {
    const bcMerge =
      layoutMerges.some(
        (m) =>
          m.rows.includes(row.id) &&
          m.columns.includes("group") &&
          m.columns.includes("subject"),
      ) ||
      presentationMerges.some((m) => {
        const cols = m.columnIds?.length ? m.columnIds : [m.columnId];
        return m.rowIds.includes(row.id) && cols.includes("group") && cols.includes("subject");
      });
    if (bcMerge) {
      nameText = groupText;
      singleMergedLabel = true;
    }
  }

  const area = areaFromLabel(areaText);
  if (!area || !groupText || !nameText || groupText.length > 60 || nameText.length > 60) {
    return null;
  }
  return { area, group: groupText, name: nameText, singleMergedLabel };
}

export type WorksheetGroupModel = {
  groupId: string;
  groupName: string;
  area: CurriculumArea;
  standardKey: string | null;
  standardHours: number | null;
  normalTotal: number;
  normalDiff: number | null;
  normalTone: VarianceTone;
  freeTotal: number;
  freeDiff: number | null;
  freeTone: VarianceTone;
  rows: WorksheetRowModel[];
};

/** A merged view is derived from offered hours. The existing engine keeps
 * choice-set deductions in the student totals and the standard-group deltas. */
export function mergedGroupHours(group: WorksheetGroupModel) {
  const columns = group.rows[0]?.values.map((_, index) => {
    const values = group.rows.map(row => row.values[index]).filter(value => value != null);
    return values.length ? values.reduce((sum, value) => sum + value, 0) : null;
  }) ?? [];
  const percent = (delta: number | null) =>
    delta === null || !group.standardHours ? null : delta * 100 / group.standardHours;
  return {
    columns, normal: group.normalTotal, free: group.freeTotal,
    standard: group.standardHours,
    normalPercent: percent(group.normalDiff), freePercent: percent(group.freeDiff),
  };
}

export type WorksheetSubtotal = {
  label: string;
  standardHours: number | null;
  normalTotal: number;
  normalDiff: number | null;
  freeTotal: number;
  freeDiff: number | null;
  columnTotals: number[];
};

export type WorksheetAreaSection = {
  area: CurriculumArea;
  label: string;
  shortLabel: string;
  rowCount: number;
  groups: WorksheetGroupModel[];
  subtotal: WorksheetSubtotal;
};

/** Shared worksheet presentation: autonomy is a subject subsection, not a fourth instructional area. */
export function curriculumDisplaySections(sections:readonly WorksheetAreaSection[]):WorksheetAreaSection[] {
  const subject=sections.find(s=>s.area==="subject");
  const autonomy=sections.find(s=>s.area==="autonomy");
  if(!autonomy)return [...sections];
  if(!subject)return sections.map(s=>s.area==="autonomy"?{...s,label:"교과",shortLabel:"교과",subtotal:{...s.subtotal,label:"교과 시수 합계"}}:s);
  const normalTotal=roundHours(subject.subtotal.normalTotal+autonomy.subtotal.normalTotal);
  const freeTotal=roundHours(subject.subtotal.freeTotal+autonomy.subtotal.freeTotal);
  const standardHours=subject.subtotal.standardHours;
  return sections.filter(s=>s.area!=="autonomy").map(s=>s.area!=="subject"?s:{
    ...s,groups:[...s.groups,...autonomy.groups],rowCount:s.rowCount+autonomy.rowCount,
    subtotal:{...s.subtotal,label:"교과 시수 합계",normalTotal,freeTotal,
      normalDiff:standardHours===null?null:roundHours(normalTotal-standardHours),
      freeDiff:standardHours===null?null:roundHours(freeTotal-standardHours),
      columnTotals:s.subtotal.columnTotals.map((v,i)=>roundHours(v+autonomy.subtotal.columnTotals[i]))}
  });
}
export type SemesterSubjectCount = {
  offered: number;
  student: number | null;
  limited?: number | null;
};

export type CurriculumTableModel = {
  standard: CurriculumStandard | null;
  showReference: boolean;
  hasFreeSemesters: boolean;
  hasChoiceSets: boolean;
  columns: WorksheetColumn[];
  sections: WorksheetAreaSection[];
  allRows: WorksheetRowModel[];
  grandTotal: WorksheetSubtotal;
  studentTotal: {
    normalTotal: number | null;
    normalDiff: number | null;
    freeTotal: number | null;
    freeDiff: number | null;
    columnTotals: (number | null)[];
  } | null;
  subjectCounts: {
    columns: (SemesterSubjectCount | null)[];
    hasChoiceDifference: boolean;
  };
};

function roundHours(n: number): number {
  return Number(n.toFixed(4));
}

function varianceTone(
  standardHours: number | null,
  diff: number | null,
  cannotReduce: boolean,
): VarianceTone {
  if (standardHours === null || diff === null) return "none";
  if (cannotReduce && diff < 0) return "warning";
  if (Math.abs(diff) > standardHours * 0.2 + 1e-6) return "warning";
  return "normal";
}

export function buildWorksheetColumns(args: {
  grades: readonly number[];
  view: "cohort" | "operating";
  cohort: number;
  currentYear: number;
  plans: readonly Plan[];
  documents: Readonly<Record<string, CurriculumDocument | undefined>>;
  paired: boolean;
  middle: boolean;
  viewMode: "weekly" | "semester" | "yearly" | "national";
}): WorksheetColumn[] {
  const { grades, view, cohort, currentYear, plans, documents, paired, middle, viewMode } = args;
  const cols: WorksheetColumn[] = [];
  for (const grade of grades) {
    const targetCohort = view === "cohort" ? cohort : currentYear - grade + 1;
    const plan = plans.find((p) => p.cohort_year === targetCohort);
    const doc = plan ? documents[plan.id] : undefined;
    if (paired) {
      for (const semester of [1, 2] as const) {
        const free = !!(middle && doc && isFreeSemester(doc, grade, semester));
        const fields: ScenarioHourField[] = free
          ? ["total", "weekly", "freeTotal", "freeAdjustment", "freeWeekly"]
          : ["total", "weekly"];
        fields.forEach((field, idx) => {
          const isLastOfTerm = idx === fields.length - 1;
          cols.push({
            grade,
            semester,
            plan,
            field,
            isFreeColumn:
              field === "freeTotal" ||
              field === "freeAdjustment" ||
              field === "freeWeekly",
            isTermEnd: isLastOfTerm && semester === 1,
            isGradeEnd: isLastOfTerm && semester === 2,
          });
        });
      }
    } else if (viewMode === "yearly") {
      cols.push({
        grade,
        semester: 0,
        plan,
        field: "year",
        isFreeColumn: false,
        isTermEnd: false,
        isGradeEnd: true,
      });
    } else {
      const field = viewMode === "weekly" ? "weekly" : "total";
      for (const semester of [1, 2] as const) {
        cols.push({
          grade,
          semester,
          plan,
          field,
          isFreeColumn: false,
          isTermEnd: semester === 1,
          isGradeEnd: semester === 2,
        });
      }
    }
  }
  return cols;
}

export function buildCurriculumTableModel(args: {
  context: Context;
  view: "cohort" | "operating";
  cohort: number;
  currentYear: number;
  displayGrades: readonly number[];
  plans: readonly Plan[];
  documents: Readonly<Record<string, CurriculumDocument | undefined>>;
  credits: boolean;
  paired: boolean;
  viewMode: "weekly" | "semester" | "yearly" | "national";
}): CurriculumTableModel {
  const {
    context: c,
    view,
    cohort,
    currentYear,
    displayGrades,
    plans,
    documents,
    credits,
    paired,
    viewMode,
  } = args;
  const middle = c.schoolType === "중학교" && !credits;
  const standard =
    view === "cohort" ? curriculumStandardFor(c.schoolType, cohort, credits) : null;
  const showReference = paired && !!standard && view === "cohort";

  const firstPlan = view === "cohort" ? plans[0] : undefined;
  const firstDoc = firstPlan ? documents[firstPlan.id] : undefined;
  const excludedSet = new Set(
    view === "cohort" && firstDoc ? (firstDoc.excludedSubjectIds ?? []) : [],
  );

  // Build O(1) cell indexes per plan
  const cellIndexes = new Map<string, CellIndex>();
  for (const plan of plans) {
    cellIndexes.set(plan.id, buildCellIndex(documents[plan.id]));
  }
  const groupNameById = new Map(c.groups.map((g) => [g.id, g.name]));

  const columns = buildWorksheetColumns({
    grades: displayGrades,
    view,
    cohort,
    currentYear,
    plans,
    documents,
    paired,
    middle,
    viewMode,
  });

  const hasFreeSemesters = plans.some((p) => {
    const doc = documents[p.id];
    return !!doc && freeSemesterKeys(doc).length > 0;
  });

  const metaDocFor = (subjectId: string): CurriculumDocument | undefined => {
    if (view === "cohort") return firstDoc;
    for (const plan of plans) {
      const candidate = documents[plan.id];
      if (candidate?.subjectMeta?.[subjectId]) return candidate;
    }
    return plans[0] ? documents[plans[0].id] : undefined;
  };

  const creativeRowRank = (name: string) => /^동아리\s*활동$/.test(name) ? 0 : /스포츠클럽/.test(name) ? 1 : 2;
  const orderedSubjects = orderedCurriculumSubjectsV3(c.subjects, c.groups).filter(
    (s) => !excludedSet.has(s.id),
  ).sort((a, b) => {
    const docA = metaDocFor(a.id);
    const docB = metaDocFor(b.id);
    const groupA = resolveSubjectGroup(docA, a.id, groupNameById.get(a.group_id) ?? "", a.name);
    const groupB = resolveSubjectGroup(docB, b.id, groupNameById.get(b.group_id) ?? "", b.name);
    if (groupA !== groupB) return 0;
    const areaA = resolveSubjectArea(docA, a.id, groupNameById.get(a.group_id) ?? "", a.name);
    const areaB = resolveSubjectArea(docB, b.id, groupNameById.get(b.group_id) ?? "", b.name);
    if (areaA !== "creative" || areaB !== "creative") return 0;
    return creativeRowRank(resolveSubjectName(docA, a.id, a.name)) - creativeRowRank(resolveSubjectName(docB, b.id, b.name));
  });

  const cellValueFor = (subjectId: string, col: WorksheetColumn): number | null => {
    if (!col.plan) return null;
    const doc = documents[col.plan.id];
    if (!doc || doc.excludedSubjectIds?.includes(subjectId)) return null;
    const index = cellIndexes.get(col.plan.id);
    if (col.field === "year") {
      let sum = 0;
      for (const sem of [1, 2]) {
        const item = index?.get(cellIndexKey(subjectId, col.grade, sem));
        if (item) sum += evaluateCell(doc, item).total;
      }
      return roundHours(sum);
    }
    const cell = index?.get(cellIndexKey(subjectId, col.grade, col.semester));
    if (!cell) return null;
    if (paired && middle) {
      const sc = semesterScenarios(doc, cell);
      if (col.field === "total") return roundHours(sc.normal);
      if (col.field === "weekly") return sc.normalWeekly;
      if (col.field === "freeTotal") return roundHours(sc.adjusted);
      if (col.field === "freeWeekly") return sc.adjustedWeekly;
      if (col.field === "freeAdjustment") return roundHours(sc.adjustment);
    }
    if (col.field === "weekly") {
      return paired ? pairedWeekly(doc, cell) : cell.weekly;
    }
    return roundHours(evaluateCell(doc, cell).total);
  };

  const subjectTotals = (subjectId: string) => {
    let normalTotal = 0;
    let freeTotal = 0;
    for (const grade of c.grades) {
      const targetCohort = view === "cohort" ? cohort : currentYear - grade + 1;
      const plan = plans.find((p) => p.cohort_year === targetCohort);
      if (!plan) continue;
      const doc = documents[plan.id];
      const index = cellIndexes.get(plan.id);
      if (!doc || !index || doc.excludedSubjectIds?.includes(subjectId)) continue;
      for (const sem of [1, 2]) {
        const cell = index.get(cellIndexKey(subjectId, grade, sem));
        if (!cell) continue;
        const sc = semesterScenarios(doc, cell);
        normalTotal += sc.normal;
        freeTotal += sc.adjusted;
      }
    }
    return {
      normalTotal: roundHours(normalTotal),
      freeTotal: roundHours(freeTotal),
    };
  };

  // Evaluate draft row hours for a single (grade, semester)
  const draftTermScenarios = (doc: CurriculumDocument, draft: TableRow, grade: number, semester: number) => {
    const num = (field: string) => {
      const v = draft.cells[`${grade}:${semester}:${field}`];
      return typeof v === "number" && Number.isFinite(v) ? v : null;
    };
    const weeks = weekRule(doc, grade, semester).count;
    const total = num("total");
    const weekly = num("weekly");
    const normal =
      total !== null
        ? total
        : weekly !== null
          ? (credits ? weekly : Math.round(weekly * weeks))
          : 0;
    const normalWeekly =
      weekly !== null
        ? weekly
        : total !== null
          ? (credits ? total : roundHours(total / weeks))
          : 0;
    const hasNormal = total !== null || weekly !== null;
    const free = middle && isFreeSemester(doc, grade, semester);
    let adjusted = normal;
    let adjustment = 0;
    let adjustedWeekly = normalWeekly;
    let hasFree = hasNormal;
    if (free) {
      const freeTotal = num("freeTotal");
      const freeAdj = num("freeAdjustment");
      const freeWeekly = num("freeWeekly");
      if (freeTotal !== null) {
        adjusted = freeTotal;
        adjustment = adjusted - normal;
        adjustedWeekly = freeWeekly !== null ? freeWeekly : roundHours(adjusted / weeks);
        hasFree = true;
      } else if (freeAdj !== null) {
        adjustment = freeAdj;
        adjusted = normal + adjustment;
        adjustedWeekly = freeWeekly !== null ? freeWeekly : roundHours(adjusted / weeks);
        hasFree = true;
      } else if (freeWeekly !== null) {
        adjusted = Math.round(freeWeekly * weeks);
        adjustment = adjusted - normal;
        adjustedWeekly = freeWeekly;
        hasFree = true;
      }
    }
    return { normal, normalWeekly, adjusted, adjustment, adjustedWeekly, hasNormal, hasFree };
  };

  // Group rows into 4 areas -> ordered groups (preserving explicit area + intermediate group)
  const allRows: WorksheetRowModel[] = [];
  const areaBuckets = new Map<CurriculumArea, Map<string, { groupId: string; groupName: string; rows: WorksheetRowModel[] }>>();
  for (const area of ["subject", "autonomy", "creative", "free"] as const) {
    areaBuckets.set(area, new Map());
  }
  const claimedGroupIds = new Set<string>();
  const addRowToBucket = (area: CurriculumArea, preferredGroupId: string, groupName: string, row: WorksheetRowModel) => {
    const areaMap = areaBuckets.get(area)!;
    const key = groupName;
    let bucket = areaMap.get(key);
    if (!bucket) {
      const groupId = !claimedGroupIds.has(preferredGroupId) ? preferredGroupId : `${area}:${groupName}`;
      claimedGroupIds.add(groupId);
      bucket = { groupId, groupName, rows: [] };
      areaMap.set(key, bucket);
    }
    row.groupId = bucket.groupId;
    bucket.rows.push(row);
  };

  const identityTextById = new Map<string, { area: string; group: string; subject: string }>();

  for (const subject of orderedSubjects) {
    const metaDoc = metaDocFor(subject.id);
    const catalogGroupName = groupNameById.get(subject.group_id) ?? "기타";
    const area = resolveSubjectArea(metaDoc, subject.id, catalogGroupName, subject.name);
    const groupName = resolveSubjectGroup(metaDoc, subject.id, catalogGroupName, subject.name);
    const displayName = resolveSubjectName(metaDoc, subject.id, subject.name);
    const effectiveSubject = displayName === subject.name ? subject : { ...subject, name: displayName };
    const { normalTotal, freeTotal } = subjectTotals(subject.id);
    const values = columns.map((col) => cellValueFor(subject.id, col));
    const otherAdjustments = columns.map((col) => {
      if (!col.plan || col.field === "year") return 0;
      const cell = cellIndexes
        .get(col.plan.id)
        ?.get(cellIndexKey(subject.id, col.grade, col.semester));
      if (!cell) return 0;
      return cell.adjustments
        .filter((item) => !middle || !/자유학기/.test(item.kind))
        .reduce((sum, item) => sum + item.hours, 0);
    });
    const row: WorksheetRowModel = {
      subject: effectiveSubject,
      area,
      groupId: subject.group_id,
      groupName,
      rowIndex: allRows.length,
      normalTotal,
      freeTotal,
      values,
      otherAdjustments,
    };
    allRows.push(row);
    addRowToBucket(area, subject.group_id, groupName, row);
    identityTextById.set(subject.id, {
      area: CURRICULUM_AREA_META[area].label,
      group: groupName,
      subject: displayName,
    });
  }

  // Include valid, completed draft rows immediately in sections, subtotals, grandTotal, and subjectCounts
  if (view === "cohort" && firstDoc?.sheet?.drafts?.length) {
    for (const draft of firstDoc.sheet.drafts) {
      identityTextById.set(draft.id, {
        area: rawText(draft.cells.area),
        group: rawText(draft.cells.group),
        subject: rawText(draft.cells.subject),
      });
    }
    const issueRowIds = new Set((firstDoc.sheet.draftIssues ?? []).map((item) => item.rowId));
    const existingGroupByName = new Map(c.groups.map((g) => [g.name, g.id]));
    for (const draft of firstDoc.sheet.drafts) {
      if (issueRowIds.has(draft.id)) continue;
      const resolved = resolveDraftIdentity(draft, identityTextById, firstDoc.sheet);
      if (!resolved) continue;
      let normalTotal = 0;
      let freeTotal = 0;
      for (const grade of c.grades) {
        for (const sem of [1, 2]) {
          const sc = draftTermScenarios(firstDoc, draft, grade, sem);
          normalTotal += sc.normal;
          freeTotal += sc.adjusted;
        }
      }
      const values = columns.map((col) => {
        if (col.field === "year") {
          const s1 = draftTermScenarios(firstDoc, draft, col.grade, 1);
          const s2 = draftTermScenarios(firstDoc, draft, col.grade, 2);
          return s1.hasFree || s2.hasFree ? roundHours(s1.adjusted + s2.adjusted) : null;
        }
        const sc = draftTermScenarios(firstDoc, draft, col.grade, col.semester);
        if (col.field === "total") return sc.hasNormal ? roundHours(sc.normal) : null;
        if (col.field === "weekly") return sc.hasNormal ? sc.normalWeekly : null;
        if (col.field === "freeTotal") return sc.hasFree ? roundHours(sc.adjusted) : null;
        if (col.field === "freeWeekly") return sc.hasFree ? sc.adjustedWeekly : null;
        if (col.field === "freeAdjustment") return sc.hasFree ? roundHours(sc.adjustment) : null;
        return null;
      });
      const preferredGroupId =
        existingGroupByName.get(resolved.group) ?? `draft-group:${resolved.area}:${resolved.group}`;
      const syntheticSubject: Context["subjects"][number] = {
        id: draft.id,
        workspace_id: c.workspace.id,
        school_id: c.school?.id ?? null,
        group_id: preferredGroupId,
        name: resolved.name,
      };
      const row: WorksheetRowModel = {
        subject: syntheticSubject,
        area: resolved.area,
        groupId: preferredGroupId,
        groupName: resolved.group,
        rowIndex: allRows.length,
        normalTotal: roundHours(normalTotal),
        freeTotal: roundHours(freeTotal),
        values,
        otherAdjustments: columns.map(() => 0),
        isDraft: true,
      };
      allRows.push(row);
      addRowToBucket(resolved.area, preferredGroupId, resolved.group, row);
    }
  }

  // Choice-set deductions per group & per column (for accurate student-level comparison)
  const termChoices = c.grades.flatMap(grade=>{
    const targetCohort=view==="cohort"?cohort:currentYear-grade+1;
    const plan=plans.find(p=>p.cohort_year===targetCohort);
    const doc=plan?documents[plan.id]:undefined;
    return doc?(doc.choiceSets??[]).filter(set=>set.grade===grade).map(set=>({doc,set})):[];
  });
  const hasChoiceSets=termChoices.length>0;
  const normalByTerm=new Map<string,number|null>();
  const freeByTerm=new Map<string,number|null>();
  const normalByGroup=new Map<string,number|null>();
  const freeByGroup=new Map<string,number|null>();
  const assigned=new Set<string>();
  const accumulate=(map:Map<string,number|null>,key:string,value:number|null)=>{
    const prior=map.get(key);
    map.set(key,prior===null||value===null?null:(prior??0)+value);
  };
  const lookup=(map:Map<string,number|null>,key:string)=>map.has(key)?map.get(key)!:0;
  for(const {doc,set} of termChoices){
    const termKey=`${set.grade}:${set.semester}`;
    const cells=set.subjectIds.map(id=>doc.cells.find(cell=>cell.subjectId===id&&cell.grade===set.grade&&cell.semester===set.semester));
    const unique=set.subjectIds.length===new Set(set.subjectIds).size;
    const keys=set.subjectIds.map(id=>termKey+":"+id);
    const valid=unique&&!keys.some(key=>assigned.has(key))&&cells.every(cell=>!!cell&&!doc.excludedSubjectIds?.includes(cell.subjectId)&&evaluateCell(doc,cell).valid);
    keys.forEach(key=>assigned.add(key));
    const scenarios=valid?cells.map(cell=>semesterScenarios(doc,cell!)):[];
    const deduction=(field:"normal"|"adjusted")=>{
      const values=scenarios.map(sc=>sc[field]);
      const student=valid?studentChoiceHours(values,set.requiredCount):null;
      return student===null?null:values.reduce((n,v)=>n+v,0)-student;
    };
    const normal=deduction("normal"),free=deduction("adjusted");
    accumulate(normalByTerm,termKey,normal);accumulate(freeByTerm,termKey,free);
    const categories=set.subjectIds.map(id=>{
      const s=c.subjects.find(x=>x.id===id);
      if(!s)return null;
      const catalogGroup=groupNameById.get(s.group_id)??s.name;
      const area=resolveSubjectArea(doc,s.id,catalogGroup,s.name);
      return subjectStandardGroup(doc,resolveSubjectGroup(doc,s.id,catalogGroup,s.name),s.id,area);
    });
    const category=categories[0];
    if(view==="cohort"&&category&&categories.every(cat=>cat===category)){
      accumulate(normalByGroup,category,normal);accumulate(freeByGroup,category,free);
    }
  }

  const sumColumns = (rows: readonly WorksheetRowModel[]) =>
    columns.map((_, colIdx) =>
      roundHours(rows.reduce((sum, r) => sum + (r.values[colIdx] ?? 0), 0)),
    );

  const sections: WorksheetAreaSection[] = [];
  for (const area of ["subject", "autonomy", "creative", "free"] as const) {
    const areaMap = areaBuckets.get(area)!;
    if (areaMap.size === 0) continue;
    const areaGroups: WorksheetGroupModel[] = [];
    const areaRows: WorksheetRowModel[] = [];

    for (const bucket of areaMap.values()) {
      const { groupId, groupName, rows } = bucket;
      areaRows.push(...rows);
      // Shared creative standard (306) belongs to the creative section once, not to every creative subgroup.
      const matched = area === "subject" ? matchGroup(groupName) : null;
      const standardKey = matched === "창체" ? null : matched;
      const rule =
        standard && standardKey
          ? standard.groups.find((g) => g.key === standardKey) ?? null
          : null;
      const normalTotal = roundHours(rows.reduce((s, r) => s + r.normalTotal, 0));
      const freeTotal = roundHours(rows.reduce((s, r) => s + r.freeTotal, 0));
      const normalDeduction=standardKey?lookup(normalByGroup,standardKey):0;
      const freeDeduction=standardKey?lookup(freeByGroup,standardKey):0;
      const autonomyRows = standardKey && firstDoc && area === "subject" ? allRows.filter(r=>
        r.area==="autonomy" && subjectStandardGroup(firstDoc,r.groupName,r.subject.id,"autonomy")===standardKey) : [];
      const normalDiff = rule && normalDeduction!==null ? roundHours(normalTotal + autonomyRows.reduce((n,r)=>n+r.normalTotal,0) - normalDeduction - rule.hours) : null;
      const freeDiff = rule && freeDeduction!==null ? roundHours(freeTotal + autonomyRows.reduce((n,r)=>n+r.freeTotal,0) - freeDeduction - rule.hours) : null;
      areaGroups.push({
        groupId,
        groupName,
        area,
        standardKey,
        standardHours: rule?.hours ?? null,
        normalTotal,
        normalDiff,
        normalTone: varianceTone(rule?.hours ?? null, normalDiff, !!rule?.cannotReduce),
        freeTotal,
        freeDiff,
        freeTone: varianceTone(rule?.hours ?? null, freeDiff, !!rule?.cannotReduce),
        rows,
      });
    }

    const normalTotal = roundHours(areaRows.reduce((s, r) => s + r.normalTotal, 0));
    const freeTotal = roundHours(areaRows.reduce((s, r) => s + r.freeTotal, 0));
    const areaStandard =
      standard && area === "subject"
        ? standard.subjectTotal
        : standard && area === "creative"
          ? standard.creativeTotal
          : null;
    const areaMeta = CURRICULUM_AREA_META[area];
    sections.push({
      area,
      label: areaMeta.label,
      shortLabel: areaMeta.shortLabel,
      rowCount: areaRows.length,
      groups: areaGroups,
      subtotal: {
        label: areaMeta.subtotalLabel,
        standardHours: areaStandard,
        normalTotal,
        normalDiff: areaStandard !== null ? roundHours(normalTotal - areaStandard) : null,
        freeTotal,
        freeDiff: areaStandard !== null ? roundHours(freeTotal - areaStandard) : null,
        columnTotals: sumColumns(areaRows),
      },
    });
  }

  // Grand total (offered)
  const grandNormal = roundHours(allRows.reduce((s, r) => s + r.normalTotal, 0));
  const grandFree = roundHours(allRows.reduce((s, r) => s + r.freeTotal, 0));
  const grandStandard = standard ? standard.grandTotal : null;
  const grandColumnTotals = sumColumns(allRows);

  const grandTotal: WorksheetSubtotal = {
    label: hasChoiceSets ? "전체 합계 (개설)" : "전체 합계",
    standardHours: grandStandard,
    normalTotal: grandNormal,
    normalDiff: grandStandard !== null ? roundHours(grandNormal - grandStandard) : null,
    freeTotal: grandFree,
    freeDiff: grandStandard !== null ? roundHours(grandFree - grandStandard) : null,
    columnTotals: grandColumnTotals,
  };

  // Student total row (only when choiceSets exist)
  let studentTotal: CurriculumTableModel["studentTotal"] = null;
  if (hasChoiceSets) {
    const totalDeduction=(map:Map<string,number|null>)=>{
      let total=0;
      for(const value of map.values()){if(value===null)return null;total+=value;}
      return total;
    };
    const normalDeduction=totalDeduction(normalByTerm),freeDeduction=totalDeduction(freeByTerm);
    const studentCols=columns.map((col,idx)=>{
      if(col.field==="weekly"||col.field==="freeWeekly"||col.field==="freeAdjustment")return null;
      if(col.field==="year"){
        const d1=lookup(freeByTerm,`${col.grade}:1`),d2=lookup(freeByTerm,`${col.grade}:2`);
        return d1===null||d2===null?null:roundHours(grandColumnTotals[idx]-d1-d2);
      }
      const map=paired&&middle&&col.field==="total"?normalByTerm:freeByTerm;
      const d=lookup(map,`${col.grade}:${col.semester}`);
      return d===null?null:roundHours(grandColumnTotals[idx]-d);
    });
    const stNormal=normalDeduction===null?null:roundHours(grandNormal-normalDeduction);
    const stFree=freeDeduction===null?null:roundHours(grandFree-freeDeduction);
    studentTotal = {
      normalTotal: stNormal,
      normalDiff:
        stNormal !== null && grandStandard !== null ? roundHours(stNormal - grandStandard) : null,
      freeTotal: stFree,
      freeDiff:
        stFree !== null && grandStandard !== null ? roundHours(stFree - grandStandard) : null,
      columnTotals: studentCols,
    };
  }

  // Per-semester subject counts (교과 + 학교자율시간 subjects with hours > 0; excludes 창체 & 자유학기 활동)
  const countableRows = allRows.filter((r) => r.area === "subject" || r.area === "autonomy");
  let hasChoiceDifference = false;
  const countColumns: (SemesterSubjectCount | null)[] = columns.map((col, colIdx) => {
    if (col.field === "weekly" || col.field === "freeWeekly" || col.field === "freeAdjustment") {
      return null;
    }
    const offered = countableRows.filter((r) => (r.values[colIdx] ?? 0) > 0).length;
    if (col.field === "year") {
      return { offered, student: null };
    }
    const termProfile = col.plan && curriculumStandardFor(c.schoolType, col.plan.cohort_year, credits);
    const active = countableRows.filter(r => (r.values[colIdx] ?? 0) > 0);
    const termChoices = (col.plan ? documents[col.plan.id]?.choiceSets ?? [] : []).filter(
      set => set.grade === col.grade && set.semester === col.semester);
    const limited = termProfile ? maximumStudentSubjectCount(
      active.filter(r => countsTowardMiddleSubjectLimit(r.groupName, r.subject.name, termProfile.version, r.area)).map(r => r.subject.id),
      active.map(r => r.subject.id), termChoices) : undefined;
    const student = maximumStudentSubjectCount(active.map(r=>r.subject.id),active.map(r=>r.subject.id),termChoices);
    if (student !== null && student !== offered) hasChoiceDifference = true;
    return {offered,student,limited};
  });

  return {
    standard,
    showReference,
    hasFreeSemesters,
    hasChoiceSets,
    columns,
    sections,
    allRows,
    grandTotal,
    studentTotal,
    subjectCounts: {
      columns: countColumns,
      hasChoiceDifference,
    },
  };
}

export type ValidationItem = {
  id: string;
  category: "error" | "review" | "advisory";
  message: string;
  subjectId?: string;
  colId?: string;
  grade?: number;
  semester?: number;
};

export type CurriculumValidationSummary = {
  errors: ValidationItem[];
  reviews: ValidationItem[];
  advisories: ValidationItem[];
};

/** 3-tier validation engine matching Curriculum 3.0 Spec Section XI. */
export function analyzeCurriculumValidation(
  context: Context,
  doc: CurriculumDocument,
  credits = false,
): CurriculumValidationSummary {
  const errors: ValidationItem[] = [];
  const reviews: ValidationItem[] = [];
  const advisories: ValidationItem[] = [];

  // 1. Input errors (blocking)
  const rawErrors = validateDocument(context, doc);
  rawErrors.forEach((message, idx) => {
    errors.push({ id: `err-${idx}`, category: "error", message });
  });

  // Draft / pending cell issues (blocking for closing, preserved for user editing)
  for (const issue of doc.sheet?.draftIssues ?? []) {
    const parts = issue.colId.split(":");
    const grade = parts.length >= 2 && Number.isInteger(Number(parts[0])) ? Number(parts[0]) : undefined;
    const semester = parts.length >= 2 && Number.isInteger(Number(parts[1])) ? Number(parts[1]) : undefined;
    errors.push({
      id: `draft-issue-${issue.rowId}-${issue.colId}`,
      category: "error",
      message: issue.message,
      subjectId: issue.rowId,
      colId: issue.colId,
      grade,
      semester,
    });
  }

  const index = buildCellIndex(doc);
  const excludedSet = new Set(doc.excludedSubjectIds ?? []);
  const activeSubjects = context.subjects.filter((s) => !excludedSet.has(s.id));

  // Locate cell-level input errors precisely for jump-to-cell
  for (const cell of doc.cells) {
    if (excludedSet.has(cell.subjectId)) continue;
    const calc = evaluateCell(doc, cell);
    if (!calc.valid) {
      const subject = context.subjects.find((s) => s.id === cell.subjectId);
      const name = subject ? resolveSubjectName(doc, subject.id, subject.name) : "과목";
      errors.push({
        id: `cell-invalid-${cell.subjectId}-${cell.grade}-${cell.semester}`,
        category: "error",
        message: `${name} ${cell.grade}학년 ${cell.semester}학기 합계(${calc.total})가 0~2000 정수 범위를 벗어났습니다.`,
        subjectId: cell.subjectId,
        colId: `${cell.grade}:${cell.semester}:total`,
        grade: cell.grade,
        semester: cell.semester,
      });
    }
  }

  // 2. Standard reviews (curriculum criteria, non-blocking for school autonomy/special exceptions)
  const standard = curriculumStandardFor(context.schoolType, doc.cohortYear, credits);
  if (standard) {
    const model = buildCurriculumTableModel({
      context,
      view: "cohort",
      cohort: doc.cohortYear,
      currentYear: context.year?.year ?? doc.cohortYear,
      displayGrades: context.grades,
      plans: context.plans.filter((p) => p.cohort_year === doc.cohortYear),
      documents: Object.fromEntries(
        context.plans
          .filter((p) => p.cohort_year === doc.cohortYear)
          .map((p) => [p.id, doc]),
      ),
      credits,
      paired: true,
      viewMode: "weekly",
    });

    for (const section of model.sections) {
      if (section.area === "creative" && section.subtotal.standardHours !== null && section.subtotal.freeDiff !== null) {
        const creRule = standard.groups.find((r) => r.key === "창체");
        if (varianceTone(section.subtotal.standardHours, section.subtotal.freeDiff, !!creRule?.cannotReduce) === "warning") {
          const pct = section.subtotal.standardHours
            ? ((section.subtotal.freeDiff * 100) / section.subtotal.standardHours).toFixed(1)
            : null;
          reviews.push({
            id: "section-creative-standard",
            category: "review",
            message: `창의적 체험활동 증감(${section.subtotal.freeDiff > 0 ? "+" : ""}${section.subtotal.freeDiff}시간${pct ? `, ${section.subtotal.freeDiff > 0 ? "+" : ""}${pct}%` : ""})이 기준(${section.subtotal.standardHours})의 ±20% 범위를 초과했습니다. 학교 특례·승인 여부를 확인하세요.`,
            subjectId: section.groups[0]?.rows[0]?.subject.id,
          });
        }
      }
      for (const group of section.groups) {
        if (section.area === "subject" && group.standardKey === null && group.freeTotal > 0) {
          reviews.push({
            id: `custom-group-${group.groupId}`,
            category: "review",
            message: `${group.groupName}: 국가 기준 시수가 미확인인 자체 교과군입니다. 학교 편성 기준을 확인하세요.`,
            subjectId: group.rows[0]?.subject.id,
          });
          continue;
        }
        if (group.freeTone === "warning" && group.standardHours !== null && group.freeDiff !== null) {
          const rule = standard.groups.find((r) => r.key === group.standardKey);
          const pct = group.standardHours
            ? ((group.freeDiff * 100) / group.standardHours).toFixed(1)
            : null;
          reviews.push({
            id: `group-${group.groupId}`,
            category: "review",
            message:
              rule?.cannotReduce && group.freeDiff < 0
                ? `${group.groupName} 편성 시수(${group.freeTotal})가 기준(${group.standardHours})보다 ${Math.abs(group.freeDiff)}시간 적습니다. 감축 가능 여부를 확인하세요.`
                : `${group.groupName} 증감(${group.freeDiff > 0 ? "+" : ""}${group.freeDiff}시간${pct ? `, ${group.freeDiff > 0 ? "+" : ""}${pct}%` : ""})이 기준(${group.standardHours})의 ±20% 범위를 초과했습니다. 학교 특례·승인 여부를 확인하세요.`,
            subjectId: group.rows[0]?.subject.id,
          });
        }
      }
    }

    const effectiveGrand = model.studentTotal ? model.studentTotal.freeTotal : model.grandTotal.freeTotal;
    if (effectiveGrand===null) reviews.push({id:"student-total-unknown",category:"review",message:"선택과목별 이수 시수가 달라 학생 1인 이수 합계를 확정할 수 없습니다."});
    if (effectiveGrand!==null && effectiveGrand > 0 && effectiveGrand < standard.grandTotal) {
      reviews.push({
        id: "min-grand-total",
        category: "review",
        message: `3개년 총 이수 시수(${effectiveGrand}시간)가 기준 최소 시수(${standard.grandTotal}시간)보다 ${standard.grandTotal - effectiveGrand}시간 부족합니다.`,
      });
    }

    const actualHours = (row: WorksheetRowModel, grade: number, semester: number) => {
      if (!row.isDraft) {
        const cell = index.get(cellIndexKey(row.subject.id, grade, semester));
        return cell ? evaluateCell(doc, cell).total : 0;
      }
      const colIdx = model.columns.findIndex(
        (col) => col.grade === grade && col.semester === semester && (col.field === "freeTotal" || col.field === "total"),
      );
      const freeIdx = model.columns.findIndex(
        (col) => col.grade === grade && col.semester === semester && col.field === "freeTotal",
      );
      const targetIdx = freeIdx >= 0 ? freeIdx : colIdx;
      return targetIdx >= 0 ? (row.values[targetIdx] ?? 0) : 0;
    };
    const byArea = (area: CurriculumArea) => model.allRows.filter((row) => row.area === area);
    const addReview = (id: string, message: string, grade?: number, semester?: number, subjectId?: string) =>
      reviews.push({ id, category: "review", message, grade, semester, subjectId });

    // Common minimums. Reviews intentionally do not block school-specific exceptions.
    const informationHours = model.allRows.filter(r => r.subject.name.trim() === "정보").reduce((sum,r) =>
      sum + context.grades.reduce((n,g) => n + actualHours(r,g,1) + actualHours(r,g,2),0),0);
    if (informationHours < standard.informationMinimum)
      addReview("information-minimum", `정보 3개년 편성 ${informationHours}시간: ${standard.informationMinimum}시간 기준을 확인하세요.`);

    const freeKeys = freeSemesterKeys(doc);
    const freeRows = byArea("free");
    if (!freeKeys.length) addReview("free-semester-missing", "자유학기 운영 학기가 지정되지 않았습니다.");
    if (freeKeys.length > 1) addReview("free-semester-count", "자유학기 운영 학기가 여러 개입니다. 해당 연도 자유학기·자유학년 지침을 확인하세요.");
    for (const grade of context.grades) for (const semester of [1,2]) {
      const freeHours = freeRows.reduce((n,r) => n + actualHours(r,grade,semester),0);
      if (isFreeSemester(doc,grade,semester)) {
        if (freeHours < standard.freeMinimum) addReview(`free-min-${grade}-${semester}`,
          `${grade}학년 ${semester}학기 자유학기 활동 ${freeHours}시간: ${standard.freeMinimum}시간 이상 기준을 확인하세요.`,grade,semester);
        for (const activity of standard.freeActivities) {
          const key = activity.replace(/[\s·⋅]/g,"");
          if (!freeRows.some(r => r.subject.name.replace(/[\s·⋅]/g,"") === key && actualHours(r,grade,semester)>0))
            addReview(`free-area-${grade}-${semester}-${key}`, `${grade}학년 ${semester}학기 ${activity} 편성 여부를 확인하세요.`,grade,semester);
        }
      } else if (freeHours > 0) addReview(`free-outside-${grade}-${semester}`, "자유학기 미지정 학기에 자유학기 활동 시수가 있습니다.",grade,semester);
      const active = model.allRows.filter(r =>
        (r.area === "subject" || r.area === "autonomy") && actualHours(r,grade,semester)>0);
      const counted = active.filter(r => countsTowardMiddleSubjectLimit(r.groupName,r.subject.name,standard.version,r.area));
      const max = maximumStudentSubjectCount(counted.map(r=>r.subject.id),active.map(r=>r.subject.id),
        (doc.choiceSets??[]).filter(set=>set.grade===grade && set.semester===semester));
      if (max === null) addReview(`subject-count-unknown-${grade}-${semester}`, "선택과목군 구성을 확인해야 학기당 이수 교과목 수를 계산할 수 있습니다.",grade,semester);
      else if (max > standard.subjectLimit) addReview(`subject-count-${grade}-${semester}`,
        `${grade}학년 ${semester}학기 제한 적용 이수 교과목 최대 ${max}개 (기준 ${standard.subjectLimit}개). 교양 과목·학교 특례를 확인하세요.`,grade,semester);
    }

    const autonomyRows = byArea("autonomy");
    const hasAutonomyHours = autonomyRows.some(r=>context.grades.some(g=>actualHours(r,g,1)+actualHours(r,g,2)>0));
    if (standard.autonomyRequired && !hasAutonomyHours)
      addReview("autonomy-missing","학교자율시간 한 학기 이상 편성 여부를 확인하세요.");
    if (!standard.autonomyRequired && hasAutonomyHours)
      addReview("autonomy-2015","2015 개정에는 학교자율시간 제도가 없습니다. 편성 유형을 확인하세요.");
    if (hasAutonomyHours) {
      for (const row of autonomyRows) {
        if (context.grades.some(g=>actualHours(row,g,1)+actualHours(row,g,2)>0) &&
            !subjectStandardGroup(doc,row.groupName,row.subject.id,"autonomy"))
          addReview("autonomy-group-"+row.subject.id,`${row.subject.name}: 학교자율시간 소속 교과군을 지정하세요.`,undefined,undefined,row.subject.id);
      }
      addReview("autonomy-weeks","학교자율시간 운영 학기의 학생별 1주 수업시간 확보 및 승인 여부를 확인하세요.");
    }

    for(const row of model.allRows){
      if(isSchoolSportsClubSubject(row.subject.name,row.groupName)&&row.area!=="creative"&&
          context.grades.some(g=>actualHours(row,g,1)+actualHours(row,g,2)>0))
        addReview("sports-group-"+row.subject.id,`${row.subject.name}: 기존 편성 시수는 유지하되 창의적 체험활동의 동아리활동으로 소속을 확인하세요.`,undefined,undefined,row.subject.id);
    }
    const sports = sportsEntitlementByGrade(context, doc);
    for (const grade of sports) if(!grade.validSubstitution) addReview("sports-substitution-"+grade.grade,`${grade.grade}학년 체육 대체는 연간 68시간 운영 학년에 한해 34시간 이내이며 해당 학기 실제 체육 시수를 넘을 수 없습니다.`,grade.grade);
    const sportsTotal = sports.reduce((n,g)=>n+g.hours,0);
    if (sportsTotal !== standard.sportsTotal || sports.some(g=>g.hours<34||g.hours>68||g.semesters.some(h=>h===0)))
      addReview("sports-hours",`학교스포츠클럽 3개년 ${sportsTotal}시간: 총 ${standard.sportsTotal}시간, 학년별 34~68시간 및 매 학기 편성 여부를 확인하세요. 체육 대체·특례는 별도 확인이 필요합니다.`);

  }

  // 3. Operational advisories (fractional weekly hours, provisional week counts, school autonomy)
  let fractionalCount = 0;
  let firstFractional: { subjectId: string; grade: number; semester: number; name: string } | null = null;
  for (const s of activeSubjects) {
    const displayName = resolveSubjectName(doc, s.id, s.name);
    for (const grade of context.grades) {
      for (const semester of [1, 2]) {
        const cell = index.get(cellIndexKey(s.id, grade, semester));
        if (!cell) continue;
        const sc = semesterScenarios(doc, cell);
        if (sc.adjusted > 0 && Math.abs(sc.adjustedWeekly - Math.round(sc.adjustedWeekly)) > 1e-4) {
          fractionalCount++;
          if (!firstFractional) {
            firstFractional = { subjectId: s.id, grade, semester, name: displayName };
          }
        }
      }
    }
  }
  if (fractionalCount > 0 && firstFractional) {
    advisories.push({
      id: "fractional-weekly",
      category: "advisory",
      message: `평균 주당 시수가 소수점인 학기 편성이 ${fractionalCount}건 있습니다(예: ${firstFractional.name} ${firstFractional.grade}학년 ${firstFractional.semester}학기). 정규 시간표 배당 시 집중이수·프로젝트 운영과 구분해 주세요.`,
      subjectId: firstFractional.subjectId,
      colId: `${firstFractional.grade}:${firstFractional.semester}:weekly`,
      grade: firstFractional.grade,
      semester: firstFractional.semester,
    });
  }

  const provisionalTerms: string[] = [];
  for (const grade of context.grades) {
    for (const semester of [1, 2]) {
      const rule = weekRule(doc, grade, semester);
      if (rule.status === "provisional") {
        provisionalTerms.push(`${grade}-${semester}`);
      }
    }
  }
  if (provisionalTerms.length > 0 && !credits) {
    advisories.push({
      id: "provisional-weeks",
      category: "advisory",
      message: `잠정 편성 주수 학기가 ${provisionalTerms.length}개 있습니다(${provisionalTerms.join(", ")}). 학사일정 확정 후 편성 설정에서 확정 주수를 확인하세요.`,
    });
  }

  return { errors, reviews, advisories };
}
