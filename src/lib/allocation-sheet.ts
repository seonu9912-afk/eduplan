import { fixedSheet, type DynamicTable, type TableRow } from "./dynamic-table";
import { normalizeSearchName } from "./curriculum-references";
import type { TimetableDocument } from "./timetable-bridge";

export type PendingActivity = {
  id: string;
  teacherId: string;
  subjectId: string;
  short: string;
  hours: number;
};

export type AllocationReference = {
  grade: number;
  semester: number;
  subjectId: string;
  name: string;
  area?: string;
  group?: string;
  total: number | null;
  unit: "hours" | "credits" | null;
  weekly: number | null;
  weeklyConverted?: number | null;
  elective: boolean;
  excluded?: boolean;
  source?: "draft" | "published";
  sourceVersion?: number;
};

export type AllocationCellDelta = {
  subjectId: string;
  classId: string;
  grade: number;
  target: number | null;
  actual: number;
  delta: number | null;
  elective: boolean;
  weeklyConverted: number | null;
};

export type AllocationDeltaReport = {
  byCellKey: Map<string, AllocationCellDelta>;
  studentCompletionByClassSubject: Map<string, number>;
  teacherLoadByTeacherId: Map<string, number>;
  lessonDemandCount: number;
};

type AuthoringPlan = Pick<TimetableDocument, "teachers" | "subjects" | "classes">;
type Item = { id: string; label: string };
type Demand = NonNullable<TimetableDocument["timetableConfig"]>["lessons"][number];

function directory(items: Item[]) {
  const names = new Map<string, string>();
  const byId = new Map<string, string>();
  for (const item of items) {
    const name = items.some((p) => p.id !== item.id && p.label === item.label)
      ? item.label + " · " + item.id
      : item.label;
    if (names.has(name)) throw Error("중복된 이름과 식별자가 있습니다.");
    names.set(name, item.id);
    byId.set(item.id, name);
  }
  return { names, byId };
}

/**
 * Resolve a single item ID from a cell:
 * 1) Prefer stored ID (`__teacherId` / `__subjectId`) whenever the visible text matches the bound label.
 * 2) Perform display-name reverse lookup ONLY at the selection / clipboard paste boundary (when text changed or ID is absent).
 *    Allows unambiguous whitespace-normalized match on pasted text; flags homonyms explicitly.
 */
function resolveBoundItemId(
  rawText: string,
  boundId: unknown,
  boundLabel: unknown,
  items: readonly Item[],
  names: ReadonlyMap<string, string>,
  byId: ReadonlyMap<string, string>,
  kindLabel: string,
): string | undefined {
  const text = rawText.trim();
  const storedId = typeof boundId === "string" && boundId ? boundId : "";
  const storedLabel = typeof boundLabel === "string" ? boundLabel.trim() : "";

  if (storedId && byId.has(storedId) && text && text === storedLabel) {
    return storedId;
  }
  if (!text) return undefined;

  const exact = names.get(text);
  if (exact) return exact;

  // Clipboard paste boundary: try exact raw label or whitespace-normalized match only if unambiguous
  const exactRaw = items.filter((item) => item.label.trim() === text);
  if (exactRaw.length === 1) return exactRaw[0].id;
  if (exactRaw.length > 1) {
    throw Error(
      `동명 ${kindLabel} ‘${text}’이(가) 여러 건 있습니다. ‘이름 · ID’ 형식으로 선택해 주세요.`,
    );
  }

  const normalized = normalizeSearchName(text);
  const wsMatches = items.filter(
    (item) => normalizeSearchName(item.label) === normalized,
  );
  if (wsMatches.length === 1) return wsMatches[0].id;
  if (wsMatches.length > 1) {
    throw Error(
      `동명 ${kindLabel} ‘${text}’이(가) 여러 건 있습니다. 정확한 항목을 선택해 주세요.`,
    );
  }
  return undefined;
}

export function syncAllocationRowIdentity(
  row: TableRow,
  plan: AuthoringPlan,
): TableRow {
  const teacherDir = directory(plan.teachers);
  const subjectDir = directory(plan.subjects);
  const read = (value: unknown) => (Array.isArray(value) ? String(value[0] ?? "") : "");
  const rawTeacher = read(row.cells.teacher);
  const rawSubject = read(row.cells.subject);

  let nextTeacherId: string | undefined;
  try {
    nextTeacherId = resolveBoundItemId(
      rawTeacher,
      row.cells.__teacherId,
      row.cells.__teacherLabel,
      plan.teachers,
      teacherDir.names,
      teacherDir.byId,
      "교사",
    );
  } catch {
    nextTeacherId = undefined;
  }

  let nextSubjectId: string | undefined;
  try {
    nextSubjectId = resolveBoundItemId(
      rawSubject,
      row.cells.__subjectId,
      row.cells.__subjectLabel,
      plan.subjects,
      subjectDir.names,
      subjectDir.byId,
      "과목",
    );
  } catch {
    nextSubjectId = undefined;
  }

  const nextCells: TableRow["cells"] = { ...row.cells };
  if (nextTeacherId) {
    const canonical = teacherDir.byId.get(nextTeacherId) ?? rawTeacher;
    nextCells.__teacherId = nextTeacherId;
    nextCells.__teacherLabel = canonical;
    if (rawTeacher && rawTeacher !== canonical) nextCells.teacher = [canonical];
  } else {
    delete nextCells.__teacherId;
    delete nextCells.__teacherLabel;
  }

  if (nextSubjectId) {
    const canonical = subjectDir.byId.get(nextSubjectId) ?? rawSubject;
    nextCells.__subjectId = nextSubjectId;
    nextCells.__subjectLabel = canonical;
    if (rawSubject && rawSubject !== canonical) nextCells.subject = [canonical];
  } else {
    delete nextCells.__subjectId;
    delete nextCells.__subjectLabel;
  }

  return { ...row, cells: nextCells };
}

/**
 * Refresh visible labels inside an in-progress draft when teacher or subject names change externally,
 * preserving user edits by resolving through stored IDs rather than wiping the draft.
 */
export function reconcileAllocationDraftLabels(
  draft: DynamicTable,
  plan: AuthoringPlan,
  options?: { references?: readonly AllocationReference[]; semester?: 1 | 2 },
): DynamicTable {
  const teacherDir = directory(plan.teachers);
  const subjectDir = directory(plan.subjects);
  const subjectChoices = buildPrioritizedSubjectChoices(
    plan,
    subjectDir,
    options?.references,
    options?.semester,
  );

  return {
    ...draft,
    columns: draft.columns.map((col) => {
      if (col.id === "teacher") {
        return { ...col, options: { ...col.options, choices: [...teacherDir.names.keys()] } };
      }
      if (col.id === "subject") {
        return { ...col, options: { ...col.options, choices: subjectChoices } };
      }
      return col;
    }),
    rows: draft.rows.map((row) => {
      const nextCells = { ...row.cells };
      const tId = typeof nextCells.__teacherId === "string" ? nextCells.__teacherId : "";
      if (tId && teacherDir.byId.has(tId)) {
        const nextLabel = teacherDir.byId.get(tId)!;
        nextCells.teacher = [nextLabel];
        nextCells.__teacherLabel = nextLabel;
      }
      const sId = typeof nextCells.__subjectId === "string" ? nextCells.__subjectId : "";
      if (sId && subjectDir.byId.has(sId)) {
        const nextLabel = subjectDir.byId.get(sId)!;
        nextCells.subject = [nextLabel];
        nextCells.__subjectLabel = nextLabel;
      }
      return { ...row, cells: nextCells };
    }),
  };
}

function buildPrioritizedSubjectChoices(
  plan: AuthoringPlan,
  subjectDir: { names: Map<string, string>; byId: Map<string, string> },
  references?: readonly AllocationReference[],
  semester?: 1 | 2,
): string[] {
  const allChoices = [...subjectDir.names.keys()];
  if (!references?.length) return allChoices;

  const activeGrades = new Set(plan.classes.map((c) => c.grade));
  const prioritizedIds = new Set<string>();
  for (const ref of references) {
    if (ref.excluded) continue;
    if (activeGrades.size > 0 && !activeGrades.has(ref.grade)) continue;
    if (semester != null && ref.semester !== semester) continue;
    if ((ref.total ?? 0) > 0 || (ref.weekly ?? 0) > 0) {
      prioritizedIds.add(ref.subjectId);
    }
  }
  if (!prioritizedIds.size) return allChoices;

  const recommended: string[] = [];
  const rest: string[] = [];
  for (const choice of allChoices) {
    const id = subjectDir.names.get(choice);
    if (id && prioritizedIds.has(id)) recommended.push(choice);
    else rest.push(choice);
  }
  return [...recommended, ...rest];
}

export function allocations(
  plan: AuthoringPlan,
  options?: { references?: readonly AllocationReference[]; semester?: 1 | 2 },
) {
  const teacherDir = directory(plan.teachers);
  const subjectDir = directory(plan.subjects);
  const subjectChoices = buildPrioritizedSubjectChoices(
    plan,
    subjectDir,
    options?.references,
    options?.semester,
  );
  const classes = plan.classes.map((c) => ({
    id: "class-" + c.id,
    name: c.label,
    type: "hours",
    width: 68,
  }));
  const calculated = {
    total: (row: TableRow) =>
      classes.reduce(
        (sum, c) => sum + Number(row.cells[c.id] ?? 0),
        Number(row.cells.extra ?? 0),
      ),
  };
  const sheet = (rows: TableRow[]) =>
    fixedSheet(
      [
        {
          id: "teacher",
          name: "교사명",
          type: "select",
          options: { choices: [...teacherDir.names.keys()] },
        },
        {
          id: "subject",
          name: "정식 과목명",
          type: "select",
          options: { choices: subjectChoices },
        },
        { id: "short", name: "단축 과목명" },
        ...classes,
        { id: "extra", name: "N+1", type: "hours", width: 75 },
        { id: "total", name: "계", width: 75, type: "hours" },
      ],
      rows,
      calculated,
    );

  function decode(table: DynamicTable) {
    const pending: PendingActivity[] = [];
    const regular: (PendingActivity & { scopeId: string; rowId: string })[] = [];
    const read = (value: unknown) =>
      Array.isArray(value) ? String(value[0] ?? "") : typeof value === "string" ? value : "";

    for (const [index, { id, cells }] of table.rows.entries()) {
      const rawTeacher = read(cells.teacher);
      const rawSubject = read(cells.subject);
      const short = String(cells.short ?? "").trim();
      const total = calculated.total({ id, cells });
      if (!total && !rawTeacher.trim() && !rawSubject.trim() && !short) continue;

      const teacherId = resolveBoundItemId(
        rawTeacher,
        cells.__teacherId,
        cells.__teacherLabel,
        plan.teachers,
        teacherDir.names,
        teacherDir.byId,
        "교사",
      );
      const subjectId = resolveBoundItemId(
        rawSubject,
        cells.__subjectId,
        cells.__subjectLabel,
        plan.subjects,
        subjectDir.names,
        subjectDir.byId,
        "과목",
      );

      if (!teacherId || !subjectId || short.length > 30 || !total) {
        throw Error(
          index + 1 + "행의 교사, 과목, 단축명과 시수를 확인하세요.",
        );
      }
      for (const col of [...classes, { id: "extra" }]) {
        const hours = Number(cells[col.id] ?? 0);
        if (!Number.isInteger(hours) || hours < 0 || hours > 40) {
          throw Error("시수는 0~40 사이 정수로 입력하세요.");
        }
        if (!hours) continue;
        const base = { teacherId, subjectId, hours, short };
        if (col.id === "extra") pending.push({ ...base, id });
        else
          regular.push({
            ...base,
            id: id + "-" + col.id,
            rowId: id,
            scopeId: col.id.slice(6),
          });
      }
    }
    return { pending, regular };
  }

  return { calculated, sheet, decode, teacherDir, subjectDir };
}

/**
 * Compute per-(subject, class) curriculum reference vs allocated hour deltas,
 * separating student completion per class from teacher load and lesson demand count
 * so joint classes count once as a lesson demand / teacher load and once per participating class.
 */
export function allocationReferenceDeltas(
  table: DynamicTable,
  plan: Pick<TimetableDocument, "classes" | "groups" | "teachers" | "subjects">,
  cfgLessons: readonly Demand[],
  editableLessonSet: ReadonlySet<Demand>,
  references: readonly AllocationReference[],
  semester: 1 | 2 = 1,
): AllocationDeltaReport {
  const teacherDir = directory(plan.teachers);
  const subjectDir = directory(plan.subjects);
  const groupById = new Map((plan.groups ?? []).map((g) => [g.id, g]));
  const studentCompletionByClassSubject = new Map<string, number>();
  const teacherLoadByTeacherId = new Map<string, number>();
  let lessonDemandCount = 0;

  const addCompletion = (subjectId: string, classId: string, hours: number) => {
    const key = `${subjectId}|${classId}`;
    studentCompletionByClassSubject.set(
      key,
      (studentCompletionByClassSubject.get(key) ?? 0) + hours,
    );
  };
  const addTeacherLoad = (teacherId: string, hours: number) => {
    if (!teacherId) return;
    teacherLoadByTeacherId.set(
      teacherId,
      (teacherLoadByTeacherId.get(teacherId) ?? 0) + hours,
    );
  };

  // 1) Locked / special / joint / activity-group lessons outside the editable rows
  for (const lesson of cfgLessons) {
    if (editableLessonSet.has(lesson)) continue;
    const hours = Number(lesson.hours || 0);
    if (!hours) continue;
    lessonDemandCount += 1;

    if (lesson.leadPolicy?.occupies !== false && lesson.teacherId) {
      addTeacherLoad(lesson.teacherId, hours);
    }
    for (const extra of lesson.additionalTeachers ?? []) {
      if (extra.occupies !== false && extra.teacherId) {
        addTeacherLoad(extra.teacherId, hours);
      }
    }

    if (lesson.scope === "class") {
      addCompletion(lesson.subjectId, lesson.scopeId, hours);
    } else if (lesson.scope === "group") {
      const group = groupById.get(lesson.scopeId);
      for (const cid of group?.classIds ?? []) {
        addCompletion(lesson.subjectId, cid, hours);
      }
    }
  }

  // 2) Current editable table rows
  const read = (value: unknown) =>
    Array.isArray(value) ? String(value[0] ?? "") : typeof value === "string" ? value : "";
  for (const row of table.rows) {
    let teacherId: string | undefined;
    let subjectId: string | undefined;
    try {
      teacherId = resolveBoundItemId(
        read(row.cells.teacher),
        row.cells.__teacherId,
        row.cells.__teacherLabel,
        plan.teachers,
        teacherDir.names,
        teacherDir.byId,
        "교사",
      );
      subjectId = resolveBoundItemId(
        read(row.cells.subject),
        row.cells.__subjectId,
        row.cells.__subjectLabel,
        plan.subjects,
        subjectDir.names,
        subjectDir.byId,
        "과목",
      );
    } catch {
      continue;
    }
    if (!subjectId) continue;

    for (const cls of plan.classes) {
      const hours = Number(row.cells["class-" + cls.id] ?? 0);
      if (!Number.isFinite(hours) || hours <= 0) continue;
      lessonDemandCount += 1;
      addCompletion(subjectId, cls.id, hours);
      if (teacherId) addTeacherLoad(teacherId, hours);
    }
    const extraHours = Number(row.cells.extra ?? 0);
    if (Number.isFinite(extraHours) && extraHours > 0 && teacherId) {
      addTeacherLoad(teacherId, extraHours);
    }
  }

  // 3) Compare against active semester curriculum references
  const byCellKey = new Map<string, AllocationCellDelta>();
  const refByGradeSubject = new Map<string, AllocationReference>();
  for (const ref of references) {
    if (ref.excluded || ref.semester !== semester) continue;
    refByGradeSubject.set(`${ref.grade}|${ref.subjectId}`, ref);
  }

  const allSubjectIds = new Set<string>([
    ...plan.subjects.map((s) => s.id),
    ...references.filter((r) => !r.excluded && r.semester === semester).map((r) => r.subjectId),
  ]);

  for (const cls of plan.classes) {
    for (const subjectId of allSubjectIds) {
      const ref = refByGradeSubject.get(`${cls.grade}|${subjectId}`);
      const key = `${subjectId}|${cls.id}`;
      const actual = studentCompletionByClassSubject.get(key) ?? 0;
      if (!ref && actual === 0) continue;
      const target = ref?.weekly ?? null;
      byCellKey.set(key, {
        subjectId,
        classId: cls.id,
        grade: cls.grade,
        target,
        actual,
        delta: target != null ? actual - target : null,
        elective: Boolean(ref?.elective),
        weeklyConverted: ref?.weeklyConverted ?? null,
      });
    }
  }

  return {
    byCellKey,
    studentCompletionByClassSubject,
    teacherLoadByTeacherId,
    lessonDemandCount,
  };
}

export function composeActivities(
  items: PendingActivity[],
  classIds: string[],
  bundleId: string,
) {
  const classes = [...new Set(classIds)];
  if (
    !classes.length ||
    items.length <= classes.length ||
    new Set(items.map((x) => x.id)).size !== items.length
  )
    throw Error("대상 학급보다 많은 활동반 배당을 선택하세요.");
  if (
    new Set(items.map((x) => x.hours)).size !== 1 ||
    new Set(items.map((x) => x.teacherId)).size !== items.length
  )
    throw Error("활동반 시수와 동시 수업 담당 교사를 확인하세요.");
  const groups = items.map((item, i) => ({
    id: bundleId + "-" + i,
    label: "N+" + (items.length - classes.length) + " · " + (i + 1) + "반",
    classIds: classes,
  }));
  const groupSplits = Object.fromEntries(
    groups.map((g) => [
      g.id,
      { bundleId, exclusive: true, coverage: "full" as const },
    ]),
  );
  const lessons = items.map((item, i) => ({
    ...item,
    id: groups[i].id,
    allocationId: item.id,
    scope: "group" as const,
    scopeId: groups[i].id,
    syncKey: bundleId,
    block: 1,
    room: "",
    fixedDay: 0,
    fixedPeriod: 0,
  }));
  return { groups, groupSplits, lessons };
}

/** A joint class is one demand with multiple teachers, not parallel room reservations. */
export function composeJoint(rows: Demand[], id: string, label: string) {
  const first = rows[0];
  if (
    rows.length < 2 ||
    new Set(rows.map((r) => r.id)).size !== rows.length ||
    new Set(rows.map((r) => r.scopeId)).size !== rows.length
  )
    throw Error("서로 다른 학급의 배당을 두 개 이상 선택하세요.");
  if (
    rows.some(
      (r) =>
        r.scope !== "class" ||
        !r.teacherId ||
        r.subjectId !== first.subjectId ||
        r.hours !== first.hours ||
        !r.hours ||
        r.block !== first.block ||
        r.room !== first.room ||
        r.fixedDay !== first.fixedDay ||
        r.fixedPeriod !== first.fixedPeriod ||
        r.syncKey ||
        r.leadPolicy ||
        r.additionalTeachers?.length ||
        JSON.stringify(r.blocks) !== JSON.stringify(first.blocks),
    )
  )
    throw Error("교과·시수·특별실·연속·고정 조건이 동일한 일반 배당을 선택하세요.");
  const teachers = [...new Set(rows.map((r) => r.teacherId))];
  const group = {
    id,
    label,
    classIds: rows.map((r) => r.scopeId),
    jointSources: rows.map((r) => ({ ...r })),
  };
  const lesson = {
    ...first,
    id,
    scope: "group" as const,
    scopeId: id,
    additionalTeachers: teachers.slice(1).map((teacherId) => ({
      teacherId,
      role: "co" as const,
      occupies: true,
      credit: 1,
      absence: "replace" as const,
    })),
  };
  return { group, lesson };
}
// A joint lesson consumes one teaching slot. Parallel, exhaustive groups cover
// their original classes only for the hours all participating groups share.
export function allocationTotals(plan:{
  classes:{id:string}[]; groups?:{id:string;classIds:string[]}[];
  groupSplits?:Record<string,{bundleId:string;exclusive:boolean;coverage:string}>;
},fixed:{scope:string;scopeId:string;hours:number}[],rows:TableRow[]):TableRow{
  const cells:TableRow["cells"]={teacher:"학급별 합계",short:"",subject:""};
  const totals=new Map<string,number>(),groupHours=new Map<string,number>();
  let total=0,extra=0;
  for(const {scope,scopeId,hours} of fixed){
    total+=hours;
    const map=scope==="group"?groupHours:totals;
    map.set(scopeId,(map.get(scopeId)??0)+hours);
  }
  for(const cls of plan.classes){
    const bundles=new Map<string,number>();
    let hours=totals.get(cls.id)??0;
    for(const g of plan.groups??[]){
      if(!g.classIds.includes(cls.id))continue;
      const split=plan.groupSplits?.[g.id],value=groupHours.get(g.id)??0;
      if(!split)hours+=value;
      else bundles.set(split.bundleId,Math.min(bundles.get(split.bundleId)??Infinity,
        split.exclusive&&split.coverage==="full"?value:0));
    }
    for(const common of bundles.values())hours+=common;
    const key="class-"+cls.id;
    for(const row of rows){
      const n=Number(row.cells[key]??0);
      total+=n;hours+=n;
    }
    cells[key]=hours;
  }
  for(const row of rows)extra+=Number(row.cells.extra??0);
  cells.extra=extra;cells.total=total+extra;
  return {id:"allocation-summary",cells};
}
