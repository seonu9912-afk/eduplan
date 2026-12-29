import type { Context, Row } from "./models";
import { isCreativeGroup } from "./middle-curriculum";
import { creativeActivityGroupLabel } from "./curriculum-activity-groups";

export type CurriculumAreaKey = "subject" | "autonomy" | "creative" | "free";
export type SubjectEntryMeta = {
  area?: CurriculumAreaKey;
  group?: string;
  name?: string;
};
export type SheetDraftIssue = {
  rowId: string;
  colId: string;
  message: string;
};
export type PendingCellMap = Record<string, Record<string, string | number | string[] | null>>;

export type Adjustment = { id: string; kind: string; hours: number; note?: string };
export type DesignCell = {
  subjectId: string; grade: number; semester: number;
  weekly: number; adjustments: Adjustment[]; manual: number;
};
export type WeekRule = { count: number; status: "confirmed" | "provisional" };
export const isValidWeekCount = (count: number) => Number.isInteger(count) && count >= 1 && count <= 52;
export type CohortChoiceSet={
  id:string;name:string;grade:number;semester:number;subjectIds:string[];requiredCount:number;
};
export type CurriculumDocument = {
  closed?: boolean;
  format: "eduplan-curriculum-v2"; cohortYear: number;
  weeks: Record<string, WeekRule>; termWeeks?: Record<string,WeekRule>;
  choiceSets?:CohortChoiceSet[]; excludedSubjectIds?:string[]; cells: DesignCell[];
  /** Explicit cohort-scoped area, intermediate group, and display-name overrides keyed by subject ID. */
  subjectMeta?: Record<string, SubjectEntryMeta>;
  sheet?:{
    layout?:import("./curriculum-layout").CurriculumLayout;
    order:string[];
    drafts:import("./dynamic-table").TableRow[];
    presentation?:import("./dynamic-table-presentation").TablePresentation;
    pendingCells?: PendingCellMap;
    draftIssues?: SheetDraftIssue[];
  };
  /** Last explicitly edited unit per subject/term. Kept at document level for relational read compatibility. */
  inputBasis?: Record<string, "weekly" | "total">;
  /** Explicit cohort-scoped free semesters. Missing means legacy inference; [] means none. */
  freeSemesters?: string[];
  /** National subject-group classification of autonomy courses, scoped to this cohort. */
  autonomyGroupKeys?: Record<string, AutonomyGroupKey>;
  /** Subset of existing physical education hours used as sports-club substitution. */
  sportsPeSubstitution?: Record<string, number>;
};
export type Calculation = { base: number; adjustments: number; manual: number; total: number; valid: boolean };

export function resolveSubjectArea(
  doc: Pick<CurriculumDocument, "subjectMeta"> | null | undefined,
  subjectId: string,
  catalogGroupName: string,
  subjectName = "",
): CurriculumAreaKey {
  const explicit = doc?.subjectMeta?.[subjectId]?.area;
  if (explicit) return explicit;
  const compactSubject = subjectName.replace(/[\s·⋅]/g, "");
  if (
    /자유\s*학기\s*활동|^자유\s*학기$/.test(catalogGroupName.trim()) ||
    (!isCreativeGroup(catalogGroupName) && /주제선택활동|진로탐색활동|자유학기/.test(compactSubject))
  ) {
    return "free";
  }
  if (isCreativeGroup(catalogGroupName)) return "creative";
  if (/학교\s*자율\s*시간/.test(catalogGroupName)) return "autonomy";
  return "subject";
}

export function resolveSubjectName(
  doc: Pick<CurriculumDocument, "subjectMeta"> | null | undefined,
  subjectId: string,
  catalogSubjectName: string,
): string {
  const override = doc?.subjectMeta?.[subjectId]?.name?.trim();
  return override || catalogSubjectName;
}

export function resolveSubjectGroup(
  doc: Pick<CurriculumDocument, "subjectMeta"> | null | undefined,
  subjectId: string,
  catalogGroupName: string,
  subjectName = "",
): string {
  const override = doc?.subjectMeta?.[subjectId]?.group?.trim();
  if (override) return override;
  const area = resolveSubjectArea(doc, subjectId, catalogGroupName, subjectName);
  if (area === "creative") {
    return creativeActivityGroupLabel(catalogGroupName, resolveSubjectName(doc, subjectId, subjectName));
  }
  return catalogGroupName;
}

export const MIDDLE_2022_GROUPS = [
  { key: "국어", label: "국어", hours: 442 },
  { key: "사회", label: "사회(역사 포함)/도덕", hours: 510 },
  { key: "수학", label: "수학", hours: 374 },
  { key: "과학", label: "과학/기술·가정/정보", hours: 680 },
  { key: "체육", label: "체육", hours: 272 },
  { key: "예술", label: "예술(음악/미술)", hours: 272 },
  { key: "영어", label: "영어", hours: 340 },
  { key: "선택", label: "선택", hours: 170 },
  { key: "창체", label: "창의적 체험활동", hours: 306 },
] as const;
export type AutonomyGroupKey = Exclude<(typeof MIDDLE_2022_GROUPS)[number]["key"], "창체">;
export function isAutonomyGroupKey(key: unknown): key is AutonomyGroupKey {
  return typeof key === "string" && key !== "창체" && MIDDLE_2022_GROUPS.some(rule=>rule.key===key);
}
export function withAutonomyGroup(doc: CurriculumDocument, subjectId: string, key: AutonomyGroupKey | ""): CurriculumDocument {
  const values = {...doc.autonomyGroupKeys};
  if (key === "") delete values[subjectId];
  else if (isAutonomyGroupKey(key)) values[subjectId] = key;
  else return doc;
  return {...doc, autonomyGroupKeys: values};
}
export function subjectStandardGroup(
  doc: CurriculumDocument,
  groupName: string,
  subjectId: string,
  explicitArea?: CurriculumAreaKey | null,
): string | null {
  const area = explicitArea ?? doc.subjectMeta?.[subjectId]?.area;
  const resolvedGroup = doc.subjectMeta?.[subjectId]?.group?.trim() || groupName;
  if (area === "creative") return "창체";
  if (area === "free") return null;
  if (area === "autonomy") {
    const key = doc.autonomyGroupKeys?.[subjectId];
    return isAutonomyGroupKey(key) ? key : null;
  }
  if (area === "subject") {
    const matched = matchGroup(resolvedGroup);
    return matched === "창체" ? null : matched;
  }
  if (/학교\s*자율\s*시간/.test(resolvedGroup)) {
    const key = doc.autonomyGroupKeys?.[subjectId];
    return isAutonomyGroupKey(key) ? key : null;
  }
  if (/자유\s*학기/.test(resolvedGroup)) return null;
  return matchGroup(resolvedGroup);
}
export const MIDDLE_2022_SOURCE =
  "교육부 고시 제2022-33호 [별책1] 총론 20~22쪽 (후속 개정 고시의 적용 여부 확인 필요)";
export const MIDDLE_2022_MINIMUM = 3366;

export const MIDDLE_2015_SOURCE =
  "교육부 고시 제2015-74호 및 2015 개정 교육과정 중학교 총론 해설 · 교과군별 기본 시수 기준";
export function curriculumVersion(cohortYear: number) {
  return cohortYear >= 2025
    ? { id: "2022", label: "2022 개정 교육과정", verified: true, source: MIDDLE_2022_SOURCE }
    : { id: "2015", label: "2015 개정 교육과정", verified: true, source: MIDDLE_2015_SOURCE };
}
export function matchGroup(name: string): string | null {
  const plain = name.replace(/[\s·⋅\\/()（）,]/g, "");
  if (/창의적체험|창체|동아리|스포츠클럽|자율자치|진로활동|봉사활동/.test(plain)) return "창체";
  if (/학교자율/.test(plain)) return null;
  if (/국어/.test(plain)) return "국어";
  if (/사회|역사|도덕/.test(plain)) return "사회";
  if (/수학/.test(plain)) return "수학";
  if (/과학|기술가정|정보/.test(plain)) return "과학";
  if (/체육/.test(plain)) return "체육";
  if (/음악|미술|예술/.test(plain)) return "예술";
  if (/영어/.test(plain)) return "영어";
  if (/선택/.test(plain)) return "선택";
  return null;
}
export function weekRule(doc: CurriculumDocument, grade: number, semester?:number): WeekRule {
  const year=doc.cohortYear+grade-1;
  return (semester?doc.termWeeks?.[year+":"+semester]:undefined)
    ??doc.weeks[String(year)]??{ count: 16, status: "provisional" };
}
export function evaluateCell(doc: CurriculumDocument, cell: DesignCell): Calculation {
  const base = cell.weekly * weekRule(doc, cell.grade, cell.semester).count;
  const adjustments = cell.adjustments.reduce((s, a) => s + a.hours, 0);
  const manual = cell.manual;
  const total = base + adjustments + manual;
  return {
    base, adjustments, manual, total,
    valid: Number.isFinite(total) && total >= 0 && total <= 2000 &&
      Math.abs(total - Math.round(total)) < 0.000001,
  };
}
export function withCell(doc: CurriculumDocument, subjectId: string, grade: number,
  semester: number, change: (cell: DesignCell) => DesignCell): CurriculumDocument {
  const key = (x: DesignCell) => x.subjectId === subjectId && x.grade === grade && x.semester === semester;
  const old = doc.cells.find(key) ?? { subjectId, grade, semester, weekly: 0, adjustments: [], manual: 0 };
  const changed = change(old);
  return { ...doc, cells: doc.cells.some(key)
    ? doc.cells.map((item) => key(item) ? changed : item)
    : [...doc.cells, changed] };
}
/** Return a single student total only when all choices have the same known hours. */
export function studentChoiceHours(values: number[], requiredCount: number): number | null {
  return Number.isInteger(requiredCount) && requiredCount >= 1 && requiredCount < values.length &&
    values.every(value => Number.isFinite(value) && Math.abs(value - values[0]) <= 0.000001)
    ? values[0] * requiredCount : null;
}

export function cohortChoiceHours(doc: CurriculumDocument, choice: CohortChoiceSet) {
  const ids = new Set(choice.subjectIds);
  if (ids.size !== choice.subjectIds.length || ids.size < 2)
    return { offered: null, student: null };
  const amounts = choice.subjectIds.map(id => {
    const cell = getCell(doc, id, choice.grade, choice.semester);
    if (!cell) return null;
    const calculated = evaluateCell(doc, cell);
    return calculated.valid ? calculated.total : null;
  });
  if (amounts.some(value => value === null)) return { offered: null, student: null };
  const values = amounts as number[];
  const offered = values.reduce((sum, value) => sum + value, 0);
  return { offered, student: studentChoiceHours(values, choice.requiredCount) };
}
const basisKey = (subjectId:string, grade:number, semester:number) => [subjectId,grade,semester].join("|");
export function pairedInputBasis(doc:CurriculumDocument, cell:DesignCell) {
  return doc.inputBasis?.[basisKey(cell.subjectId,cell.grade,cell.semester)];
}
/** A total-based weekly figure is a planning average, not a timetable assignment. */
export function pairedWeekly(doc:CurriculumDocument, cell:DesignCell):number {
  return pairedInputBasis(doc,cell)==="total" ||
    (!pairedInputBasis(doc,cell) && cell.manual!==0 && cell.adjustments.length===0)
    ? evaluateCell(doc,cell).total / weekRule(doc,cell.grade,cell.semester).count
    : cell.weekly;
}
function exactWeekly(quotient:number):number {
  const scaled=quotient*1_000_000;
  return Math.abs(scaled-Math.round(scaled))<1e-6?Math.round(scaled)/1_000_000:Math.floor(quotient);
}
function encodeTotal(cell:DesignCell,total:number,weeks:number):DesignCell {
  const adjustment=cell.adjustments.reduce((sum,item)=>sum+item.hours,0);
  const quotient=Math.max(0,Math.min(100,(total-adjustment)/weeks));
  // Retain an exact integer total even when division gives a repeating decimal.
  const weekly=exactWeekly(quotient);
  return {...cell,weekly,manual:total-weekly*weeks-adjustment};
}
export function withPairedHours(doc:CurriculumDocument,subjectId:string,grade:number,
  semester:number,basis:"weekly"|"total",value:number):CurriculumDocument {
  const next=withCell(doc,subjectId,grade,semester,cell=>basis==="weekly"
    ? {...cell,weekly:value,manual:0}
    : encodeTotal(cell,value,weekRule(doc,grade,semester).count));
  return {...next,inputBasis:{...doc.inputBasis,[basisKey(subjectId,grade,semester)]:basis}};
}
/** Legacy direct final-total edits preserve weekly hours and named adjustments. */
export function withFinalHours(doc: CurriculumDocument, subjectId: string, grade: number,
  semester: number, total: number): CurriculumDocument {
  if(doc.inputBasis?.[basisKey(subjectId,grade,semester)]) return withPairedHours(doc,subjectId,grade,semester,"total",total);
  return withCell(doc, subjectId, grade, semester, (old) => ({
    ...old, manual: total - old.weekly * weekRule(doc, grade, semester).count -
      old.adjustments.reduce((s, item) => s + item.hours, 0),
  }));
}
export function withWeeklyHours(doc: CurriculumDocument, subjectId: string, grade: number,
  semester: number, weekly: number): CurriculumDocument {
  if(doc.inputBasis?.[basisKey(subjectId,grade,semester)]) return withPairedHours(doc,subjectId,grade,semester,"weekly",weekly);
  return withCell(doc, subjectId, grade, semester, (old) => ({ ...old, weekly }));
}
/** Keep activity totals fixed when the teacher changes the course week basis.
 * Use the existing manual adjustment field so the SQL and workbook contracts
 * stay identical; retain legacy weekly inputs and named adjustments. */
function preserveCreativeTotals(before: CurriculumDocument, after: CurriculumDocument,
  context?: Pick<Context, "groups" | "subjects">): CurriculumDocument {
  const groupNames = new Map(context?.groups.map(g => [g.id, g.name]) ?? []);
  const ids = new Set(context?.subjects.filter(s => {
    const groupName = groupNames.get(s.group_id) ?? "";
    return resolveSubjectArea(before, s.id, groupName, s.name) === "creative" || isCreativeGroup(groupName);
  }).map(s => s.id) ?? []);
  return { ...after, cells: after.cells.map(cell => {
    const previousWeeks = weekRule(before, cell.grade, cell.semester).count;
    const nextWeeks = weekRule(after, cell.grade, cell.semester).count;
    if (previousWeeks === nextWeeks) return cell;
    const basis=pairedInputBasis(before,cell);
    if(basis==="total") return encodeTotal(cell,evaluateCell(before,cell).total,nextWeeks);
    if(basis==="weekly" || !ids.has(cell.subjectId) || cell.weekly===0) return cell;
    return { ...cell, manual: cell.manual + cell.weekly * (previousWeeks - nextWeeks) };
  }) };
}
export function withWeeks(doc: CurriculumDocument, year: number, rule: WeekRule,
  context?: Pick<Context, "groups" | "subjects">): CurriculumDocument {
  return preserveCreativeTotals(doc, { ...doc, weeks: { ...doc.weeks, [String(year)]: rule } }, context);
}
export function withTermWeeks(doc:CurriculumDocument,year:number,semester:1|2,rule:WeekRule,
  context?: Pick<Context, "groups" | "subjects">):CurriculumDocument {
  return preserveCreativeTotals(doc, {...doc,termWeeks:{...doc.termWeeks,[year+":"+semester]:rule}}, context);
}
export function initializeDesign(context: Context, plan: Row<"curriculum_plans">,
  existing?: CurriculumDocument | null): CurriculumDocument {
  const years = Object.fromEntries(context.grades.map((grade) =>
    [String(plan.cohort_year + grade - 1), { count: 16 as const,
      status: grade === 1 ? "confirmed" as const : "provisional" as const }]));
  const source: CurriculumDocument = existing?.format === "eduplan-curriculum-v2" &&
    existing.cohortYear === plan.cohort_year
    ? { ...existing, weeks: { ...years, ...existing.weeks } }
    : { format: "eduplan-curriculum-v2", cohortYear: plan.cohort_year, weeks: years, cells: [] };
  // A removed, never-used subject may still have zero-valued cells in an
  // earlier draft. Omit such stale rows from the loaded editing document;
  // snapshots and revision history remain untouched in storage.
  const activeSubjectIds=new Set(context.subjects.map(subject=>subject.id));
  const rows = source.cells.filter(cell=>activeSubjectIds.has(cell.subjectId) ||
    cell.weekly!==0 || cell.manual!==0 || cell.adjustments.length>0);
  for (const subject of context.subjects) {
    for (const grade of context.grades) for (const semester of [1, 2]) {
      if (rows.some((x) => x.subjectId === subject.id && x.grade === grade && x.semester === semester)) continue;
      const final = context.hours.find((x) =>
        x.plan_id === plan.id && x.subject_id === subject.id && x.grade === grade && x.semester === semester)?.hours ?? 0;
      // Imported integer totals must survive JSON/SQL round trips. A quotient
      // such as 50 / 17 cannot be represented exactly as a decimal.
      const quotient = final / weekRule(source,grade,semester).count;
      const weekly = plan.unit === "credits" ? 0 : exactWeekly(quotient);
      rows.push({ subjectId: subject.id, grade, semester, weekly,
        adjustments: [], manual: final - weekly * weekRule(source,grade,semester).count });
    }
  }
  const autonomyGroupKeys = source.autonomyGroupKeys && Object.fromEntries(
    Object.entries(source.autonomyGroupKeys).filter(([id])=>activeSubjectIds.has(id)));
  const subjectMeta = source.subjectMeta && Object.fromEntries(
    Object.entries(source.subjectMeta).filter(([id])=>activeSubjectIds.has(id) || source.sheet?.drafts.some(d=>d.id===id)));
  return {
    ...source,
    cells: rows,
    ...(autonomyGroupKeys ? {autonomyGroupKeys} : {}),
    ...(subjectMeta && Object.keys(subjectMeta).length ? {subjectMeta} : {}),
  };
}
export function designEntries(doc: CurriculumDocument) {
  return doc.cells.map((cell) => ({
    subject_id: cell.subjectId, grade: cell.grade, semester: cell.semester,
    hours: evaluateCell(doc, cell).total,
  }));
}
/** Selection is local to a cohort; newly registered school subjects must not
 * silently become selected in all existing cohorts. Imported hours stay active. */
export function initializeCohortSelection(context:Context,plan:Row<"curriculum_plans">,
  existing?:CurriculumDocument|null):CurriculumDocument{
  const doc=initializeDesign(context,plan,existing);
  const known=new Set(existing?.cells.map(cell=>cell.subjectId));
  const fresh=!existing&&!context.hours.some(row=>row.plan_id===plan.id);
  const excluded=new Set(doc.excludedSubjectIds??[]);
  for(const subject of context.subjects){
    if((fresh||existing&&!known.has(subject.id))&&canExcludeSubject(doc,subject.id))excluded.add(subject.id);
  }
  return {...doc,excludedSubjectIds:[...excluded]};
}
/** An exclusion is scoped to one entering cohort and never deletes subject data.
 * Only zero-hour, unchosen subjects may be excluded; restoring only changes the
 * cohort's visible row list. All stored cells and prior snapshots stay intact.
 */
export function canExcludeSubject(doc:CurriculumDocument,subjectId:string):boolean{
  if(doc.choiceSets?.some(set=>set.subjectIds.includes(subjectId)))return false;
  return doc.cells.filter(cell=>cell.subjectId===subjectId).every(cell=>
    cell.weekly===0&&cell.manual===0&&cell.adjustments.length===0);
}
export function withSubjectExcluded(
  doc:CurriculumDocument,subjectId:string,excluded:boolean,
):CurriculumDocument{
  if(excluded&&!canExcludeSubject(doc,subjectId))
    throw Error("시수나 선택과목군이 연결된 과목은 운영 제외할 수 없습니다.");
  const ids=new Set(doc.excludedSubjectIds??[]);
  if(excluded)ids.add(subjectId);else ids.delete(subjectId);
  return {...doc,excludedSubjectIds:[...ids]};
}

export function getCell(doc: CurriculumDocument | null | undefined, subjectId: string,
  grade: number, semester: number): DesignCell | null {
  return doc?.cells.find((cell) =>
    cell.subjectId === subjectId && cell.grade === grade && cell.semester === semester) ?? null;
}
export function nationalGroupTotals(context: Context, doc: CurriculumDocument) {
  const totals = new Map<string, number>();
  for (const cell of doc.cells) {
    if (doc.excludedSubjectIds?.includes(cell.subjectId)) continue;
    const subject = context.subjects.find((row) => row.id === cell.subjectId);
    if (!subject) continue;
    const group = context.groups.find((item) => item.id === subject.group_id);
    const catalogGroup = group?.name ?? subject.name;
    const area = resolveSubjectArea(doc, subject.id, catalogGroup, subject.name);
    const groupName = resolveSubjectGroup(doc, subject.id, catalogGroup, subject.name);
    const category = subjectStandardGroup(doc, groupName, subject.id, area);
    if (!category) continue;
    totals.set(category, (totals.get(category) ?? 0) + evaluateCell(doc, cell).total);
  }
  return MIDDLE_2022_GROUPS.map((rule) => {
    const actual = totals.get(rule.key) ?? 0;
    const diff = actual - rule.hours;
    return { ...rule, actual, diff, ratio: diff / rule.hours,
      status: Math.abs(diff) > rule.hours * 0.2 + 0.000001 ? "20% 범위 검토" :
        ((rule.key === "체육" || rule.key === "예술") && diff < 0 ? "감축 여부 검토" : "범위 내") };
  });
}
export const freeSemesterKey=(grade:number,semester:number)=>grade+":"+semester;
export const isFreeAdjustment=(adjustment:Adjustment)=>/자유학기/.test(adjustment.kind);
export function freeAdjustmentHours(cell:DesignCell):number {
  return cell.adjustments.filter(isFreeAdjustment).reduce((sum,item)=>sum+item.hours,0);
}
export function freeSemesterKeys(doc:CurriculumDocument):string[] {
  return doc.freeSemesters ?? [...new Set(doc.cells.filter(cell=>cell.adjustments.some(isFreeAdjustment))
    .map(cell=>freeSemesterKey(cell.grade,cell.semester)))].sort();
}
export function isFreeSemester(doc:CurriculumDocument,grade:number,semester:number):boolean {
  return freeSemesterKeys(doc).includes(freeSemesterKey(grade,semester));
}
export function withFreeSemesters(doc:CurriculumDocument,keys:string[]):CurriculumDocument {
  const unique=[...new Set(keys)].sort();
  if(unique.some(key=>!/^([1-6]):[12]$/.test(key)))return doc;
  if(doc.cells.some(cell=>freeAdjustmentHours(cell)!==0&&!unique.includes(freeSemesterKey(cell.grade,cell.semester))))return doc;
  return {...doc,freeSemesters:unique};
}
export function semesterScenarios(doc:CurriculumDocument,cell:DesignCell) {
  const adjusted=evaluateCell(doc,cell).total;
  const adjustment=freeAdjustmentHours(cell);
  const normal=adjusted-adjustment;
  const weeks=weekRule(doc,cell.grade,cell.semester).count;
  return {normal,normalWeekly:normal/weeks,adjusted,adjustedWeekly:adjusted/weeks,adjustment};
}
export type ScenarioHourField="weekly"|"total"|"freeTotal"|"freeWeekly"|"freeAdjustment";
/** Preserve all ordinary adjustments; edits of the free scenario affect only its named delta. */
export function withScenarioHours(doc:CurriculumDocument,subjectId:string,grade:number,semester:number,field:ScenarioHourField,value:number):CurriculumDocument {
  const cell=getCell(doc,subjectId,grade,semester);
  if(!cell||!Number.isFinite(value))return doc;
  const scenario=semesterScenarios(doc,cell);
  const weeks=weekRule(doc,grade,semester).count;
  if(field==="weekly"||field==="total"){
    if(value<0)return doc;
    const total=field==="weekly"?Math.round(value*weeks):value;
    if(!Number.isInteger(total)||total>2000||total+scenario.adjustment<0||total+scenario.adjustment>2000)return doc;
    if(field==="weekly" && cell.adjustments.every(isFreeAdjustment) && Math.abs(value*weeks-total)<0.000001)return withPairedHours(doc,subjectId,grade,semester,field,value);
    return withPairedHours(doc,subjectId,grade,semester,"total",total+scenario.adjustment);
  }
  if(!isFreeSemester(doc,grade,semester))return doc;
  const delta=field==="freeAdjustment"?value:(field==="freeWeekly"?Math.round(value*weeks):value)-scenario.normal;
  if(!Number.isInteger(delta)||Math.abs(delta)>2000||scenario.normal+delta<0||scenario.normal+delta>2000)return doc;
  return withCell(doc,subjectId,grade,semester,old=>{
    const others=old.adjustments.filter(item=>item.id!=="eduplan-free-semester-delta");
    const prior=others.filter(isFreeAdjustment).reduce((sum,item)=>sum+item.hours,0);
    const difference=delta-prior;
    if(Math.abs(difference)>2000||difference!==0&&others.length>=20)return old;
    return {...old,adjustments:difference===0?others:[...others,{id:"eduplan-free-semester-delta",kind:"자유학기제 시수 조정",hours:difference}]};
  });
}
export function withSportsPeSubstitution(doc:CurriculumDocument,grade:number,semester:number,hours:number):CurriculumDocument {
  if (!Number.isInteger(grade)||grade<1||grade>3||![1,2].includes(semester)||!Number.isInteger(hours)||hours<0||hours>34) return doc;
  const next={...doc.sportsPeSubstitution};
  const key=freeSemesterKey(grade,semester);
  if(hours===0) delete next[key]; else next[key]=hours;
  return {...doc,sportsPeSubstitution:next};
}
/** Recognize school-sports club rows without forcing non-creative explicitly placed subjects into creative activities. */
export function isSchoolSportsClubSubject(name:string,group:string,explicitArea?:CurriculumAreaKey|null):boolean{
  const compact=name.replace(/\s/g,"");
  if(explicitArea && explicitArea!=="creative")return false;
  return /^학교스포츠클럽(?:활동)?$/.test(compact) ||
    ((explicitArea==="creative"||isCreativeGroup(group))&&/스포츠클럽/.test(compact));
}
export function sportsHoursByGrade(context: Context, doc: CurriculumDocument) {
  // Keep the cohort's registered course rule separate from timetable activity
  // kind / school calendar coverage. This is a planning total, not attendance.
  const sportsIds=new Set(context.subjects.filter(subject=>{
    if(doc.excludedSubjectIds?.includes(subject.id))return false;
    const catalogGroup=context.groups.find(g=>g.id===subject.group_id)?.name??"";
    const explicitArea=doc.subjectMeta?.[subject.id]?.area;
    const name=resolveSubjectName(doc,subject.id,subject.name);
    const group=resolveSubjectGroup(doc,subject.id,catalogGroup,subject.name);
    return isSchoolSportsClubSubject(name,group,explicitArea);
  }).map(subject=>subject.id));
  return context.grades.map(grade=>{
    const semesters:[number,number]=[0,0];
    for(const cell of doc.cells){
      if(cell.grade!==grade||!sportsIds.has(cell.subjectId)||!(cell.semester===1||cell.semester===2))continue;
      semesters[cell.semester-1]+=evaluateCell(doc,cell).total;
    }
    return {grade,hours:semesters[0]+semesters[1],semesters};
  });
}
/** Sports entitlement is a separate audit total, never added to grand instructional hours. */
export function sportsEntitlementByGrade(context:Context,doc:CurriculumDocument){
  const peIds=new Set(context.subjects.filter(s=>{
    if(doc.excludedSubjectIds?.includes(s.id))return false;
    const catalogGroup=context.groups.find(g=>g.id===s.group_id)?.name??"";
    const name=resolveSubjectName(doc,s.id,s.name);
    const area=resolveSubjectArea(doc,s.id,catalogGroup,s.name);
    const group=resolveSubjectGroup(doc,s.id,catalogGroup,s.name);
    return /^체육/.test(name.trim())&&subjectStandardGroup(doc,group,s.id,area)==="체육";
  }).map(s=>s.id));
  return sportsHoursByGrade(context,doc).map(g=>{
    const substitution=[1,2].map(sem=>doc.sportsPeSubstitution?.[freeSemesterKey(g.grade,sem)]??0);
    const pe=[1,2].map(sem=>doc.cells.filter(c=>c.grade===g.grade&&c.semester===sem&&peIds.has(c.subjectId)).reduce((n,c)=>n+evaluateCell(doc,c).total,0));
    const validSubstitution=substitution.every((h,i)=>Number.isInteger(h)&&h>=0&&h<=pe[i]) && substitution[0]+substitution[1]<=34 && (substitution.every(h=>h===0)||g.hours+substitution[0]+substitution[1]===68);
    const semesters=g.semesters.map((h,i)=>h+(validSubstitution?substitution[i]:0));
    return {grade:g.grade,clubHours:g.hours,substitution,validSubstitution,semesters,hours:semesters[0]+semesters[1]};
  });
}
export function validateDocument(context: Context, doc: CurriculumDocument): string[] {
  const errors: string[] = [];
  for (const rule of [...Object.values(doc.weeks), ...Object.values(doc.termWeeks ?? {})]) {
    if (!isValidWeekCount(rule.count) || !["confirmed", "provisional"].includes(rule.status))
      errors.push("편성 기준 주수와 확정 상태를 확인해 주세요.");
  }
  if(doc.freeSemesters && (new Set(doc.freeSemesters).size!==doc.freeSemesters.length || doc.freeSemesters.some(key=>!context.grades.some(grade=>[1,2].some(semester=>key===freeSemesterKey(grade,semester))))))
    errors.push("자유학기 운영 학년·학기를 확인해 주세요.");
  for (const [id,meta] of Object.entries(doc.subjectMeta??{})) {
    if (meta.area && !["subject","autonomy","creative","free"].includes(meta.area))
      errors.push("과목 영역 설정을 확인해 주세요.");
    if (meta.group!==undefined && (!meta.group.trim() || meta.group.trim().length>60))
      errors.push("교과군 이름은 1~60자로 입력해 주세요.");
    if (meta.name!==undefined && (!meta.name.trim() || meta.name.trim().length>60))
      errors.push("과목명은 1~60자로 입력해 주세요.");
    if (!context.subjects.some(s=>s.id===id) && !doc.sheet?.drafts.some(d=>d.id===id))
      errors.push("편성 메타데이터의 과목 연결을 확인해 주세요.");
  }
  for (const [id,key] of Object.entries(doc.autonomyGroupKeys??{})) {
    const subject=context.subjects.find(s=>s.id===id);
    const group=context.groups.find(g=>g.id===subject?.group_id);
    const area=subject?resolveSubjectArea(doc,id,group?.name??"",subject.name):null;
    if (!isAutonomyGroupKey(key) || !subject || (area!=="autonomy" && !/학교\s*자율\s*시간/.test(group?.name??"")))
      errors.push("학교자율시간 소속 교과군 설정을 확인해 주세요.");
  }
  for (const [key,hours] of Object.entries(doc.sportsPeSubstitution??{})) {
    if (!/^[1-3]:[12]$/.test(key)||!Number.isInteger(hours)||hours<0||hours>34) errors.push("학교스포츠클럽 체육 대체 시수 입력을 확인해 주세요.");
  }
  const choiceIds = new Set<string>();
  const chosenCells = new Set<string>();
  for (const choice of doc.choiceSets ?? []) {
    if (choiceIds.has(choice.id)) errors.push("선택과목군이 중복 등록되어 있습니다.");
    choiceIds.add(choice.id);
    if (!context.grades.includes(choice.grade) || ![1, 2].includes(choice.semester) ||
        !Number.isInteger(choice.requiredCount) || choice.requiredCount < 1 ||
        choice.requiredCount >= choice.subjectIds.length || choice.subjectIds.length < 2)
      errors.push("선택과목군의 학년·학기·선택 수를 확인해 주세요.");
    for (const id of choice.subjectIds) {
      const key = [id, choice.grade, choice.semester].join("|");
      if (chosenCells.has(key)) errors.push("같은 학기 과목을 여러 선택과목군에 중복 배정할 수 없습니다.");
      chosenCells.add(key);
      if (!context.subjects.some(s => s.id === id) || !getCell(doc, id, choice.grade, choice.semester))
        errors.push("선택과목군에 편성되지 않은 과목이 있습니다.");
    }
  }
  const hasDrafts = (doc.sheet?.drafts?.length ?? 0) > 0;
  if ((!doc.cells.length && !hasDrafts) || doc.cells.length > 3600) errors.push("편성 과목의 개수를 확인해 주세요.");
  const excluded=new Set(doc.excludedSubjectIds??[]);
  if(excluded.size!==(doc.excludedSubjectIds??[]).length)
    errors.push("운영 제외 과목이 중복 등록되어 있습니다.");
  for(const id of excluded){
    if(!context.subjects.some(s=>s.id===id))
      errors.push("운영 제외 목록에 등록되지 않은 교과목이 있습니다.");
    if(!canExcludeSubject(doc,id))
      errors.push("시수 또는 선택과목군이 연결된 교과목은 운영 제외할 수 없습니다.");
  }
  const keys = new Set<string>();
  for (const cell of doc.cells) {
    const key = [cell.subjectId, cell.grade, cell.semester].join("|");
    const subject=context.subjects.find(s=>s.id===cell.subjectId);
    const displayName=subject?resolveSubjectName(doc,subject.id,subject.name):"미등록 과목";
    const location=`${displayName} · ${cell.grade}학년 ${cell.semester}학기`;
    if (keys.has(key)) errors.push("과목·학년·학기 중복: " + location);
    keys.add(key);
    if (!subject) errors.push("등록되지 않은 과목: " + cell.subjectId);
    if (!context.grades.includes(cell.grade) || ![1, 2].includes(cell.semester)) errors.push("학년/학기 범위 오류: " + location);
    if (!Number.isFinite(cell.weekly) || cell.weekly < 0 || cell.weekly > 100) errors.push("주당 시수 범위 오류: " + location);
    if (!Number.isFinite(cell.manual) || Math.abs(cell.manual) > 2000 ||
        cell.adjustments.length > 20 || cell.adjustments.some(a => !Number.isFinite(a.hours) || Math.abs(a.hours) > 2000))
      errors.push("조정값 범위 오류: " + location);
    if(doc.freeSemesters && freeAdjustmentHours(cell)!==0 && !isFreeSemester(doc,cell.grade,cell.semester)) errors.push("자유학기 미지정 학기의 조정값: "+location);
    if (!evaluateCell(doc, cell).valid) errors.push("학기 합계는 0~2000 사이 정수여야 합니다: " + location);
  }
  return errors;
}

/** Presentation only. Never use this string to reconstruct stored term hours. */
const hourFormat = new Intl.NumberFormat("ko-KR", { useGrouping:false, maximumFractionDigits:1 });
export function displayCurriculumHours(value:number) {
  return Math.abs(value)<0.05 ? "0" : hourFormat.format(value);
}
