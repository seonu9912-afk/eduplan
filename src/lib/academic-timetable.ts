import type { AcademicDay, AcademicTimetableLookup, AcademicTimetableSlot } from "./academic";
import type { OperationsData } from "./staffing";
import { catalogAcademicArea, publicationActivityArea, type ActivityCatalog } from "./curriculum-activity-link";
import { curriculumPublicationAt } from "./school-publications";
import { timetableDocumentSchema, type TimetableDocument } from "./timetable-bridge";
type TimetableSources = Pick<OperationsData, "effectiveTimetables">;
const kinds: Record<string, AcademicTimetableSlot["area"]> = {
  creative_self: "자율·자치", creative_club: "동아리", sports: "동아리",
  creative_career: "진로", creative_volunteer: "봉사", autonomous: "학교자율시간",
};
function areaFor(subject: TimetableDocument["subjects"][number]): AcademicTimetableSlot["area"] | null {
  if(subject.kind==="creative_unassigned")return null;
  if (Object.hasOwn(kinds,subject.kind)) return kinds[subject.kind];
  const name = subject.label.replace(/\s/g, "");
  if (/^(학교)?스포츠클럽(활동)?$/.test(name)) return "동아리";
  if (/^(자율|자율[·ㆍ]자치|자치)(활동)?$/.test(name)) return "자율·자치";
  if (/^동아리(활동)?$/.test(name)) return "동아리";
  if (/^진로(활동)?$/.test(name)) return "진로";
  if (/^봉사(활동)?$/.test(name)) return "봉사";
  if (/^학교자율시간$/.test(name)) return "학교자율시간";
  return "교과";
}
const key = (weekday: number, classId: string, period: number) => `${weekday}:${classId}:${period}`;
type IndexedSlot={area:AcademicTimetableSlot["area"]|null;title:string;sourceId:string};
function indexDocument(document: TimetableDocument) {
  const slots = new Map<string, Map<string, IndexedSlot>>();
  const subjects = new Map(document.subjects.map(subject => [subject.id, subject]));
  const groups = new Map(document.groups.map(group => [group.id, group.classIds]));
  for (const lesson of document.weekly) {
    const subject = subjects.get(lesson.subjectId);
    if (!subject) continue;
    const scope = lesson.scope === "class" ? [lesson.scopeId] : groups.get(lesson.scopeId) ?? [];
    for (const classId of new Set(scope)) {
      const id = key(lesson.weekday, classId, lesson.period);
      const candidates = slots.get(id) ?? new Map<string, AcademicTimetableSlot>();
      candidates.set(subject.id, { area: areaFor(subject), title: subject.label, sourceId: subject.id });
      slots.set(id, candidates);
    }
  }
  return slots;
}
/** The effective published base timetable supplies unallocated slots.
 * Calendar dates, weekday changes and period limits govern the plan.
 * Operational swaps/substitutions remain separate from the planning count. */
export function academicTimetableLookup(year: number, operations?: TimetableSources, catalog?:ActivityCatalog): AcademicTimetableLookup | undefined {
  const versions = (operations?.effectiveTimetables ?? [])
    .filter(version => !!version.starts_on)
    .sort((a, b) => b.starts_on.localeCompare(a.starts_on) || (b.published_at ?? "").localeCompare(a.published_at ?? ""));
  if (!versions.length) return undefined;
  const indexed = versions.map(version => {
    const parsed = timetableDocumentSchema.safeParse(version.document);
    return { start: version.starts_on, slots: parsed.success && parsed.data.year === year ? indexDocument(parsed.data) : null,
      grades:new Map(parsed.success?parsed.data.classes.map(c=>[c.id,c.grade]):[]) };
  });
  return (day: AcademicDay, classId: string, period: number) => {
    const current = indexed.find(version => version.start <= day.date);
    const grade=current?.grades.get(classId);
    const publication=catalog&&grade?curriculumPublicationAt(catalog.curriculumPublications??[],year-grade+1,day.date):undefined;
    const candidates = [...(current?.slots?.get(key(day.weekday, classId, period))?.values() ?? [])].map(slot=>{
      const area=catalog&&grade?publicationActivityArea(catalog,slot.sourceId,publication,grade,day.semester):undefined;
      // Do not read current drafts to reinterpret an already published timetable.
      // Without a matching publication use the stored timetable classification.
      const fallback=catalog&&!publication?catalogAcademicArea(catalog,slot.sourceId):undefined;
      return {...slot,area:area!==undefined?area:fallback===null?null:slot.area};
    });
    if (!candidates.length) return undefined;
    const areas = new Set(candidates.map(slot => slot.area));
    const area=candidates[0].area;
    if (area===null||areas.size > 1) return { conflict: true };
    return { area, title: [...new Set(candidates.map(slot => slot.title))].sort().join(" / "), sourceId: candidates.map(slot => slot.sourceId).sort().join(":") };
  };
}
