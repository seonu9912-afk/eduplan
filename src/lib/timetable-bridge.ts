import {
  resolveCurriculumReferences,
  type CurriculumReferenceItem,
} from "./curriculum-references";
import { z } from "zod";
import type { Context } from "./models";
import { academicDays, annualSchema, defaultAnnual, isTeachingDay } from "./academic";
import type { Json } from "./database.types";

const participationPolicy = {
  occupies: z.boolean(), credit: z.number().min(0).max(1), absence: z.enum(["replace", "continue"]),
};
export const lessonStaffFields = {
  leadPolicy: z.object(participationPolicy).optional(),
  additionalTeachers: z.array(z.object({
    teacherId: z.string().min(1), role: z.enum(["co", "collaborator", "support"]), ...participationPolicy,
  })).max(150).optional(),
};
const placementFields = {
  ...lessonStaffFields,
  allocationId: z.string().min(1).optional(), unitId: z.string().min(1).optional(),
  blockIndex: z.number().int().nonnegative().optional(), blockOffset: z.number().int().nonnegative().optional(),
  blockLength: z.number().int().min(1).max(3).optional(), syncKey: z.string().optional(),
  locked: z.boolean().optional(),
};

/** The old timetable editor's real document shape, retained for lossless legacy reuse. */
export const timetableDocumentSchema = z.object({
  year: z.number().int().min(2000).max(2100),
  status: z.enum(["draft", "confirmed"]).default("draft"),
  classes: z.array(z.object({ id: z.string().min(1), grade: z.number().int().min(1).max(6), label: z.string().min(1) }).passthrough()).max(120),
  subjects: z.array(z.object({ id: z.string().min(1), label: z.string().min(1), kind: z.string().min(1) }).passthrough()).max(150),
  teachers: z.array(z.object({ id: z.string().min(1), label: z.string().min(1) }).passthrough()).max(150),
  groups: z.array(z.object({ id: z.string().min(1), label: z.string().min(1), classIds: z.array(z.string()) }).passthrough()).max(120),
  timetableModelVersion: z.literal(2).optional(),
  groupSplits: z.record(z.string(), z.object({ bundleId: z.string().trim().min(1), exclusive: z.boolean(), coverage: z.enum(["full","partial"]) })).optional(),
  rooms: z.array(z.string().max(70)).max(100),
  roomLabels: z.record(z.string(), z.string()).optional(),
  weekly: z.array(z.object({
    id: z.string().min(1), scope: z.enum(["class", "group"]), scopeId: z.string().min(1),
    weekday: z.number().int().min(1).max(5), period: z.number().int().min(1).max(12),
    subjectId: z.string().min(1), teacherId: z.string(), room: z.string(), ...placementFields,
  }).passthrough()).max(2400),
  dayRules: z.array(z.object({ date: z.iso.date(), kind: z.string(), label: z.string(), weekdayOverride: z.number().int().min(0).max(5) }).passthrough()).max(370),
  overrides: z.array(z.object({ ...placementFields, date: z.iso.date(), scope: z.enum(["class", "group"]), scopeId: z.string(), period: z.number().int().min(1).max(12) }).passthrough()).max(1800),
  timetableConfig: z.object({
    pendingActivities: z.array(z.object({
      id:z.string().min(1), teacherId:z.string().min(1), subjectId:z.string().min(1),
      short:z.string().max(30), hours:z.number().int().min(1).max(40),
    })).max(500).optional(),
    lessons: z.array(z.object({
      id: z.string(), scope: z.enum(["class", "group"]), scopeId: z.string(), subjectId: z.string(),
      ...lessonStaffFields, teacherId: z.string(), room: z.string(), hours: z.number().min(0).max(40),
    }).passthrough()).max(1200),
    unavailable: z.array(z.object({ teacherId: z.string(), weekday: z.number().int(), period: z.number().int() }).passthrough()).max(3000),
    gradePeriods: z.array(z.object({grade:z.number().int().min(1).max(6),weekday:z.number().int().min(1).max(5),start:z.number().int().min(1).max(12),end:z.number().int().min(0).max(12)})).max(30).optional(),
    roomCapacities: z.record(z.string(),z.number().int().min(1).max(120)).optional(),
    periods: z.record(z.string(), z.number().int().min(0).max(12)),
    starts: z.record(z.string(), z.number().int().min(1).max(12)).optional(),
  }).passthrough().optional(),
}).passthrough();
export type TimetableDocument = z.infer<typeof timetableDocumentSchema>;
/** Carry the teaching unit across date-specific changes, including historical auto placements. */
export function datedLessonFields(slot?: TimetableDocument["weekly"][number] | TimetableDocument["overrides"][number]) {
  if (!slot) return {};
  const {allocationId,unitId,blockIndex,blockOffset,blockLength,syncKey,leadPolicy,additionalTeachers}=slot;
  return {allocationId,unitId:unitId ?? (allocationId?String(slot.id):undefined),blockIndex,blockOffset,blockLength,syncKey,leadPolicy,additionalTeachers};
}
export type TimetableRecord = { version: number; document: TimetableDocument; updated_at: string | null };

const displayKind = (name: string): string =>
  /자율.?자치/.test(name) ? "creative_self" : /동아리/.test(name) ? "creative_club" :
  /진로/.test(name) ? "creative_career" : /스포츠/.test(name) ? "sports" :
  /학교자율/.test(name) ? "autonomous" : "subject";
export function officialTimetableDayRules(c: Context): TimetableDocument["dayRules"] {
  if (!c.year) return [];
  const parsed = annualSchema.safeParse(c.annual?.document ?? defaultAnnual(c.grades));
  if (!parsed.success) return [];
  const days = academicDays(c.year.year, parsed.data, c.semesters);
  return days.filter((day) => (day.type !== "instructional" || day.name || !day.enabled)).map((day) => ({
    date: day.date,
    kind: isTeachingDay(day) ? "instruction" :
      day.type === "vacation" ? "vacation" : day.type === "holiday" ? "holiday" : "closed",
    label: day.name || "",
    weekdayOverride: day.type === "swap" ? day.weekday : 0,
  }));
}
function baseSubjects(c: Context): TimetableDocument["subjects"] {
  const subjects = c.subjects.map((subject) => ({
    id: subject.id, label: subject.name, kind: displayKind(subject.name),
  }));
  return subjects;
}
export function newTimetableDocument(c: Context): TimetableDocument {
  return {
    year: c.year?.year ?? 2027,
    status: "draft",
    classes: c.classes.map((schoolClass) => ({
      id: schoolClass.id, grade: schoolClass.grade,
      label: schoolClass.grade + "학년 " + schoolClass.class_number + "반",
    })),
    subjects: baseSubjects(c),
    teachers: (c.operations?.directory??[]).filter(t=>t.active).map(t=>({id:t.id,label:t.display_name})),
    groups: [], rooms: (c.operations?.resources?.rooms??[]).map(r=>r.id), roomLabels:Object.fromEntries((c.operations?.resources?.rooms??[]).map(r=>[r.id,r.name])), weekly: [], dayRules: officialTimetableDayRules(c),
    overrides: [], targetDays: 190, targets: [], timetableConfigured: false,
    createdAt: new Date().toISOString(),
  };
}
/** Calendar owns the grade-specific ranges; the solver's common grid is their envelope.
 * Keep legacy bounds for weekdays without a complete calendar setup rather than losing existing settings.
 * Historical published documents are not modified by this draft projection.
 */
export function calendarTimetableConfig(c: Context, existing: TimetableDocument["timetableConfig"]): TimetableDocument["timetableConfig"] {
  const annual = annualSchema.safeParse(c.annual?.document);
  if (!annual.success || !annual.data.timetable.length) return existing;
  const gradePeriods = annual.data.timetable.filter(row => c.grades.includes(row.grade));
  if (!gradePeriods.length) return existing;
  const periods: Record<string, number> = {...(existing?.periods ?? {1:7,2:7,3:7,4:7,5:6})};
  const starts: Record<string, number> = {...(existing?.starts ?? {1:1,2:1,3:1,4:1,5:1})};
  for (const weekday of [1,2,3,4,5]) {
    const rows = gradePeriods.filter(row => row.weekday === weekday);
    if (!rows.length) continue;
    const complete = c.grades.every(grade => rows.some(row => row.grade === grade));
    const active = rows.filter(row => row.start <= row.end);
    if (complete) {
      starts[weekday] = active.length ? Math.min(...active.map(row => row.start)) : 1;
      periods[weekday] = active.length ? Math.max(...active.map(row => row.end)) : 0;
    } else if (active.length) {
      starts[weekday] = Math.min(starts[weekday] ?? 1, ...active.map(row => row.start));
      periods[weekday] = Math.max(periods[weekday] ?? 7, ...active.map(row => row.end));
    }
  }
  return {...existing, lessons:existing?.lessons ?? [], unavailable:existing?.unavailable ?? [], starts, periods, gradePeriods};
}
/** Keep archived or manually added fields and teachers; merge new official subjects and classes without deleting data. */
export function mergeTimetableDocument(c: Context, existing: TimetableDocument): TimetableDocument {
  // An approved account link may replace an old account-based teacher ID.
  // Normalize every teacher reference together; leave stored historical snapshots untouched.
  const aliases=new Map((c.operations?.directory??[]).filter(t=>t.user_id).map(t=>[t.user_id!,t.id]));
  const canonical=(value:unknown):unknown=>Array.isArray(value)?value.map(canonical):value&&typeof value==="object"
    ?Object.fromEntries(Object.entries(value).map(([key,entry])=>[key,key==="teacherId"&&typeof entry==="string"?aliases.get(entry)??entry:canonical(entry)])):value;
  existing=canonical(existing) as TimetableDocument;
  existing={...existing,teachers:existing.teachers.map(t=>({...t,id:aliases.get(t.id)??t.id}))};
  const current = newTimetableDocument(c);
  const classes = [...current.classes];
  for (const old of existing.classes) if (!classes.some((row) => row.id === old.id)) classes.push(old);
  const subjects = [...current.subjects];
  for (const old of existing.subjects) if (!subjects.some((row) => row.id === old.id)) subjects.push(old);
  const inactiveIds = new Set((c.operations?.directory ?? []).filter(t => !t.active).map(t => t.id));
  const referencedIds = new Set<string>([
    ...existing.weekly.flatMap(w => [w.teacherId, ...(w.additionalTeachers?.map(a => a.teacherId) ?? [])]),
    ...existing.overrides.flatMap(o => [String(o.teacherId ?? ""), ...(o.additionalTeachers?.map(a => a.teacherId) ?? [])]),
    ...(existing.timetableConfig?.lessons ?? []).flatMap(l => [l.teacherId, ...(l.additionalTeachers?.map(a => a.teacherId) ?? [])]),
    ...(existing.timetableConfig?.pendingActivities ?? []).map(p => p.teacherId),
  ].filter(Boolean));
  const teachers = current.teachers.map(t=>({...existing.teachers.find(old=>old.id===t.id),...t}));
  for (const old of existing.teachers) {
    if (teachers.some((row) => row.id === old.id)) continue;
    if (inactiveIds.has(old.id) && !referencedIds.has(old.id)) continue;
    teachers.push(old);
  }
  return {
    ...existing, year: current.year, classes, subjects, teachers,
    rooms:current.rooms,roomLabels:current.roomLabels,
    dayRules: current.dayRules,
    timetableConfig: calendarTimetableConfig(c, existing.timetableConfig),
  };
}
export function legacyTimetableEvents(c: Context): Record<string, unknown>[] {
  if (!c.year) return [];
  const parsed = annualSchema.safeParse(c.annual?.document ?? defaultAnnual(c.grades));
  if (!parsed.success) return [];
  const byEvent = new Map(c.events.map((event) => [event.id, event]));
  return parsed.data.allocations.flatMap((allocation) =>
    Object.entries(allocation.areas).filter(([, area]) => area && area !== "없음").map(([grade, area]) => {
      const original = allocation.eventId ? byEvent.get(allocation.eventId) : undefined;
      return {
        id: allocation.id, date: allocation.date, endDate: allocation.date,
        name: original?.title ?? allocation.title, department: original?.department ?? allocation.department,
        grades: [Number(grade)], gradeAreas: { [grade]: area },
        ...(allocation.classId ? { classIds: [allocation.classId] } : {}),
        periodStart: allocation.start, periodEnd: allocation.end, affectsTimetable: true,
      };
    })
  );
}
/** The old editor reads this shape; the authoritative calendar remains in current EduPlan. */
export function legacyTimetableSpace(c: Context, document: TimetableDocument) {
  const year = c.year?.year ?? document.year;
  const courses = c.subjects.map((subject) => ({
    id: subject.id, name: subject.name,
    group: c.groups.find((group) => group.id === subject.group_id)?.name ?? "기타",
    area: displayKind(subject.name) === "subject" ? "subject" : displayKind(subject.name),
  }));
  const cohorts: Record<string, Record<string, unknown>> = {};
  for (const grade of c.grades) {
    const cohortYear = year - grade + 1;
    const entries: Record<string, Record<string, number>> = {};
    for (const term of [1, 2]) {
      const k = grade + "-" + term;
      entries[k] = {};
      for (const hour of c.hours) {
        const plan = c.plans.find((p) => p.id === hour.plan_id);
        if (plan?.cohort_year !== cohortYear || hour.grade !== grade || hour.semester !== term) continue;
        entries[k][hour.subject_id] = hour.hours;
      }
    }
    cohorts[String(cohortYear)] = {
      year: cohortYear, source: "EduPlan 공식 교육과정",
      terms: entries, baseTerms: {}, targets: {},
      completeGrades: Object.values(entries).some((entry) => Object.keys(entry).length) ? [grade] : [],
      weeks: 16,
    };
  }
  const refBundle = resolveCurriculumReferences(c, { purpose: "timetable" });
  const mapRef = (item: CurriculumReferenceItem) => ({
    grade: item.grade,
    semester: item.semester,
    subjectId: item.subjectId,
    name: item.name,
    area: item.area,
    group: item.group,
    total: item.totalHours,
    unit: item.unit,
    weekly:
      item.unit === "hours" && !item.elective && item.weeklyRaw != null
        ? item.weeklyRaw
        : null,
    weeklyConverted: item.weeklyConverted,
    elective: item.elective,
    excluded: item.excluded,
    source: item.source,
    sourceVersion: item.sourceVersion,
  });
  const allocationReferences = refBundle.items
    .filter((item) => !item.excluded && item.totalHours !== null)
    .map(mapRef);
  const allocationDraftReferences = refBundle.draftComparison
    ? refBundle.draftComparison
        .filter((item) => !item.excluded && item.totalHours !== null)
        .map(mapRef)
    : undefined;
  return {
    academics: { [String(year)]: document },
    staffMembers: c.operations?.directory.length ? c.operations.directory.map(t=>({
      id:t.id,name:t.display_name,subject:c.subjects.find(s=>s.id===t.primary_subject_id)?.name??"",status:t.active?"재직":"비재직",
    })) : c.members.map((member) => ({id: member.user_id, name: member.display_name, subject: "", status: "재직"})),
    events: legacyTimetableEvents(c),
    curricula: { courses, cohorts, grades:c.grades, standards: {}, staffing: {} },
    allocationReferences,
    allocationDraftReferences,
    allocationReferenceSource: refBundle.source,
    userId: c.userId,
    gradePeriods: annualSchema.safeParse(c.annual?.document).data?.timetable,
    workspaceId: c.workspace.id, academicYearId: c.year?.id ?? "",
  };
}
export function timetableJson(document: TimetableDocument): Json {
  return JSON.parse(JSON.stringify(document)) as Json;
}
