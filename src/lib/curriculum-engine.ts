import type { Context, Row } from "./models";
import {
  type CurriculumDocument,
  type DesignCell,
  type ScenarioHourField,
  studentChoiceHours,
  evaluateCell,
  freeSemesterKeys,
  isFreeSemester,
  matchGroup,
  subjectStandardGroup,
  pairedWeekly,
  semesterScenarios,
  sportsEntitlementByGrade,
  creativeActivityGroupName,
  UNASSIGNED_CREATIVE_GROUP,
  isSportsClubAuditSubject,
  validateDocument,
  weekRule,
} from "./curriculum-design";
import {
  CURRICULUM_AREA_META,
  type CurriculumArea,
  type CurriculumStandard,
  classifyCurriculumArea,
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
  activityGroup?: string;
  rowIndex: number;
  normalTotal: number;
  freeTotal: number;
  values: (number | null)[];
  otherAdjustments: number[];
};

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

/** Label groups use the same parent/child idea as subject groups, but keep the
 * national creative-activity reference (306 h) attached to the original group. */
export function worksheetActivityLabel<T extends {subject:{name:string};activityGroup?:string}>(rows:readonly T[],row:T,groupName:string,area:CurriculumArea){
  if(area==="free")return {merged:true,groupStart:false,groupSpan:1,groupLabel:row.subject.name,hideName:false};
  if(area!=="creative")return {merged:false,groupStart:row===rows[0],groupSpan:rows.length,groupLabel:groupName,hideName:false};
  const getLabel=(r:T)=>r.activityGroup??creativeActivityGroupName(r.subject.name,groupName);
  const label=getLabel(row);
  const siblings=rows.filter(r=>getLabel(r)===label);
  const contiguous=siblings.every((r,i)=>rows.indexOf(r)===rows.indexOf(siblings[0])+i);
  return {merged:false,groupStart:!contiguous||row===siblings[0],groupSpan:contiguous?siblings.length:1,groupLabel:label,
    hideName:siblings.length===1&&row.subject.name.replace(/\s/g,"")===label.replace(/\s/g,"")};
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

  const groupNames = new Map(c.groups.map(group => [group.id, group.name]));
  const activityGroupFor=(subject:Context["subjects"][number],group:string)=>{
    if(view==="cohort")return creativeActivityGroupName(subject.name,group,firstDoc?.creativeActivityGroups?.[subject.id]);
    const labels=new Set(plans.flatMap(p=>{const doc=documents[p.id];return doc&&!doc.excludedSubjectIds?.includes(subject.id)?[creativeActivityGroupName(subject.name,group,doc.creativeActivityGroups?.[subject.id])]:[];}));
    return labels.size===1?[...labels][0]:labels.size>1?"입학년도별 소속 확인":UNASSIGNED_CREATIVE_GROUP;
  };
  const activityRank=(label:string)=>/^자율/.test(label)?0:label==="동아리활동"?1:label==="봉사활동"?2:label==="진로활동"?3:4;
  const orderedSubjects = orderedCurriculumSubjectsV3(c.subjects, c.groups).filter(
    (s) => !excludedSet.has(s.id),
  ).sort((a, b) => {
    if (a.group_id !== b.group_id) return 0;
    const group = groupNames.get(a.group_id) ?? "";
    if (classifyCurriculumArea(group, a.name) !== "creative" || classifyCurriculumArea(group, b.name) !== "creative") return 0;
    const ga=activityGroupFor(a,group),gb=activityGroupFor(b,group);
    return activityRank(ga)-activityRank(gb)||ga.localeCompare(gb,"ko")||Number(b.name.replace(/\s/g,"")===gb)-Number(a.name.replace(/\s/g,"")===ga);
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
      if (col.field === "weekly") return roundHours(sc.normalWeekly);
      if (col.field === "freeTotal") return roundHours(sc.adjusted);
      if (col.field === "freeWeekly") return roundHours(sc.adjustedWeekly);
      if (col.field === "freeAdjustment") return roundHours(sc.adjustment);
    }
    if (col.field === "weekly") {
      return roundHours(paired ? pairedWeekly(doc, cell) : cell.weekly);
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

  // Group rows into 4 areas -> ordered groups
  const allRows: WorksheetRowModel[] = [];
  const areaBuckets = new Map<CurriculumArea, Map<string, WorksheetRowModel[]>>();
  for (const area of ["subject", "autonomy", "creative", "free"] as const) {
    areaBuckets.set(area, new Map());
  }

  for (const subject of orderedSubjects) {
    const groupName = groupNameById.get(subject.group_id) ?? "기타";
    const area = classifyCurriculumArea(groupName, subject.name);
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
      subject,
      area,
      groupId: subject.group_id,
      groupName,
      ...(area==="creative"?{activityGroup:activityGroupFor(subject,groupName)}:{}),
      rowIndex: allRows.length,
      normalTotal,
      freeTotal,
      values,
      otherAdjustments,
    };
    allRows.push(row);
    const areaMap = areaBuckets.get(area)!;
    const list = areaMap.get(subject.group_id) ?? [];
    list.push(row);
    areaMap.set(subject.group_id, list);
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
      return s?subjectStandardGroup(doc,groupNameById.get(s.group_id)??s.name,s.id):null;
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

    for (const [groupId, rows] of areaMap) {
      areaRows.push(...rows);
      const groupName = rows[0].groupName;
      const standardKey = area === "autonomy" || area === "free" ? null : matchGroup(groupName);
      const rule =
        standard && standardKey
          ? standard.groups.find((g) => g.key === standardKey) ?? null
          : null;
      const normalTotal = roundHours(rows.reduce((s, r) => s + r.normalTotal, 0));
      const freeTotal = roundHours(rows.reduce((s, r) => s + r.freeTotal, 0));
      const normalDeduction=standardKey?lookup(normalByGroup,standardKey):0;
      const freeDeduction=standardKey?lookup(freeByGroup,standardKey):0;
      const autonomyRows = standardKey && firstDoc && area === "subject" ? allRows.filter(r=>
        r.area==="autonomy" && subjectStandardGroup(firstDoc,r.groupName,r.subject.id)===standardKey) : [];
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
      active.filter(r => countsTowardMiddleSubjectLimit(r.groupName, r.subject.name, termProfile.version)).map(r => r.subject.id),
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

  const index = buildCellIndex(doc);
  const groupNameById = new Map(context.groups.map((g) => [g.id, g.name]));
  const excludedSet = new Set(doc.excludedSubjectIds ?? []);
  const activeSubjects = context.subjects.filter((s) => !excludedSet.has(s.id));

  // Locate cell-level input errors precisely for jump-to-cell
  for (const cell of doc.cells) {
    if (excludedSet.has(cell.subjectId)) continue;
    const calc = evaluateCell(doc, cell);
    if (!calc.valid) {
      const name = context.subjects.find((s) => s.id === cell.subjectId)?.name ?? "과목";
      errors.push({
        id: `cell-invalid-${cell.subjectId}-${cell.grade}-${cell.semester}`,
        category: "error",
        message: `${name} ${cell.grade}학년 ${cell.semester}학기 합계(${calc.total})가 0~2000 정수 범위를 벗어났습니다.`,
        subjectId: cell.subjectId,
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
      for (const group of section.groups) {
        if (group.freeTone === "warning" && group.standardHours !== null && group.freeDiff !== null) {
          const rule = standard.groups.find((r) => r.key === group.standardKey);
          reviews.push({
            id: `group-${group.groupId}`,
            category: "review",
            message:
              rule?.cannotReduce && group.freeDiff < 0
                ? `${group.groupName} 편성 시수(${group.freeTotal})가 기준(${group.standardHours})보다 ${Math.abs(group.freeDiff)}시간 적습니다. 감축 가능 여부를 확인하세요.`
                : `${group.groupName} 증감(${group.freeDiff > 0 ? "+" : ""}${group.freeDiff})이 기준(${group.standardHours})의 ±20% 범위를 초과했습니다. 학교 특례·승인 여부를 확인하세요.`,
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

    const actualHours = (id: string, grade: number, semester: number) => {
      const cell = index.get(cellIndexKey(id, grade, semester));
      return cell ? evaluateCell(doc, cell).total : 0;
    };
    const byArea = (area: CurriculumArea) => activeSubjects.filter(s =>
      classifyCurriculumArea(groupNameById.get(s.group_id) ?? "", s.name) === area);
    const addReview = (id: string, message: string, grade?: number, semester?: number) =>
      reviews.push({ id, category: "review", message, grade, semester });

    // Common minimums. Reviews intentionally do not block school-specific exceptions.
    const informationHours = activeSubjects.filter(s => s.name.trim() === "정보").reduce((sum,s) =>
      sum + context.grades.reduce((n,g) => n + actualHours(s.id,g,1) + actualHours(s.id,g,2),0),0);
    if (informationHours < standard.informationMinimum)
      addReview("information-minimum", `정보 3개년 편성 ${informationHours}시간: ${standard.informationMinimum}시간 기준을 확인하세요.`);

    const freeKeys = freeSemesterKeys(doc);
    const freeSubjects = byArea("free");
    if (!freeKeys.length) addReview("free-semester-missing", "자유학기 운영 학기가 지정되지 않았습니다.");
    if (freeKeys.length > 1) addReview("free-semester-count", "자유학기 운영 학기가 여러 개입니다. 해당 연도 자유학기·자유학년 지침을 확인하세요.");
    for (const grade of context.grades) for (const semester of [1,2]) {
      const freeHours = freeSubjects.reduce((n,s) => n + actualHours(s.id,grade,semester),0);
      if (isFreeSemester(doc,grade,semester)) {
        if (freeHours < standard.freeMinimum) addReview(`free-min-${grade}-${semester}`,
          `${grade}학년 ${semester}학기 자유학기 활동 ${freeHours}시간: ${standard.freeMinimum}시간 이상 기준을 확인하세요.`,grade,semester);
        for (const activity of standard.freeActivities) {
          const key = activity.replace(/[\s·⋅]/g,"");
          if (!freeSubjects.some(s => s.name.replace(/[\s·⋅]/g,"") === key && actualHours(s.id,grade,semester)>0))
            addReview(`free-area-${grade}-${semester}-${key}`, `${grade}학년 ${semester}학기 ${activity} 편성 여부를 확인하세요.`,grade,semester);
        }
      } else if (freeHours > 0) addReview(`free-outside-${grade}-${semester}`, "자유학기 미지정 학기에 자유학기 활동 시수가 있습니다.",grade,semester);
      const active = activeSubjects.filter(s => {
        const area = classifyCurriculumArea(groupNameById.get(s.group_id) ?? "",s.name);
        return (area === "subject" || area === "autonomy") && actualHours(s.id,grade,semester)>0;
      });
      const counted = active.filter(s => countsTowardMiddleSubjectLimit(groupNameById.get(s.group_id) ?? "",s.name,standard.version));
      const max = maximumStudentSubjectCount(counted.map(s=>s.id),active.map(s=>s.id),
        (doc.choiceSets??[]).filter(set=>set.grade===grade && set.semester===semester));
      if (max === null) addReview(`subject-count-unknown-${grade}-${semester}`, "선택과목군 구성을 확인해야 학기당 이수 교과목 수를 계산할 수 있습니다.",grade,semester);
      else if (max > standard.subjectLimit) addReview(`subject-count-${grade}-${semester}`,
        `${grade}학년 ${semester}학기 제한 적용 이수 교과목 최대 ${max}개 (기준 ${standard.subjectLimit}개). 교양 과목·학교 특례를 확인하세요.`,grade,semester);
    }

    const autonomySubjects = byArea("autonomy");
    const hasAutonomyHours = autonomySubjects.some(s=>context.grades.some(g=>actualHours(s.id,g,1)+actualHours(s.id,g,2)>0));
    if (standard.autonomyRequired && !hasAutonomyHours)
      addReview("autonomy-missing","학교자율시간 한 학기 이상 편성 여부를 확인하세요.");
    if (!standard.autonomyRequired && hasAutonomyHours)
      addReview("autonomy-2015","2015 개정에는 학교자율시간 제도가 없습니다. 편성 유형을 확인하세요.");
    if (hasAutonomyHours) {
      for (const subject of autonomySubjects) {
        if (context.grades.some(g=>actualHours(subject.id,g,1)+actualHours(subject.id,g,2)>0) &&
            !subjectStandardGroup(doc,groupNameById.get(subject.group_id)??"",subject.id))
          addReview("autonomy-group-"+subject.id,`${subject.name}: 학교자율시간 소속 교과군을 지정하세요.`);
      }
      addReview("autonomy-weeks","학교자율시간 운영 학기의 학생별 1주 수업시간 확보 및 승인 여부를 확인하세요.");
    }

    for(const subject of activeSubjects){
      const group=groupNameById.get(subject.group_id)??"";
      if(isSportsClubAuditSubject(doc,subject.id,subject.name,group)&&classifyCurriculumArea(group,subject.name)!=="creative"&&
          context.grades.some(g=>actualHours(subject.id,g,1)+actualHours(subject.id,g,2)>0))
        addReview("sports-group-"+subject.id,`${subject.name}: 기존 편성 시수는 유지하되 창의적 체험활동의 동아리활동으로 소속을 확인하세요.`);
    }
    for(const subject of byArea("creative")){
      const group=groupNameById.get(subject.group_id)??"";
      if(creativeActivityGroupName(subject.name,group,doc.creativeActivityGroups?.[subject.id])===UNASSIGNED_CREATIVE_GROUP&&context.grades.some(g=>actualHours(subject.id,g,1)+actualHours(subject.id,g,2)>0))
        addReview("creative-group-"+subject.id,`${subject.name}: 창체 하위 활동의 소속 영역을 지정하세요.`);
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
    for (const grade of context.grades) {
      for (const semester of [1, 2]) {
        const cell = index.get(cellIndexKey(s.id, grade, semester));
        if (!cell) continue;
        const sc = semesterScenarios(doc, cell);
        if (sc.adjusted > 0 && Math.abs(sc.adjustedWeekly - Math.round(sc.adjustedWeekly)) > 1e-4) {
          fractionalCount++;
          if (!firstFractional) {
            firstFractional = { subjectId: s.id, grade, semester, name: s.name };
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
