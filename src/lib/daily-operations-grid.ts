import { occupiedTeachers } from "../../legacy/workspace/lib/lesson-domain.js";
import {addDays} from "./domain";
import type { Context } from "./models";
import { timetableAt, timetableDay, timetableWeek, type TimetableCell } from "./timetable-view";

export type DailyGridView = "teacher" | "class" | "date" | "room" | "group";
export type DailyGridLesson = TimetableCell & { key: string; date: string; activity?: string; compactClasses?: string };
export type DailyGridSlot = { date: string; period: number; lessons: DailyGridLesson[]; available: boolean };

/** A digital working sheet shows the effective arrangement, not superseded assignments.
 * Retain unresolved conflicts; the operational source and history remain unchanged. */
export function dailySheetVisible(cell:TimetableCell) {
  return cell.badges?.includes("확인 필요") || (!cell.id.startsWith("original:") && !cell.badges?.includes("미실시"));
}
export function compactDailyClasses(cell:Pick<TimetableCell,"classIds"|"classes">, labels:ReadonlyMap<string,string>) {
  const values=cell.classIds.map(id=>labels.get(id));
  return values.length&&values.every(Boolean)?[...new Set(values)].join(", "):cell.classes;
}
export function dailyOperationsGrid(context: Context, date: string, view: DailyGridView, weeks:1|2|3=1, activeOnly=false) {
  const dated = view === "date" ? timetableDay(context, date, true, true) :
    timetableWeek(context, date, "weekly", true, true);
  const weekdays=[...dated.weekdays];
  if(view!=="date") for(let i=1;i<weeks;i++){
    const anchor=addDays(date,i*7);
    weekdays.push(...timetableWeek(context,anchor,"weekly",true,true).weekdays.filter(day=>!context.year || day.date<`${context.year.year+1}-03-01`));
  }
  // Include rows from all editions that apply during the displayed week.
  const documents = weekdays.map(day => timetableAt(context, day.date).document);
  const roster = new Map<string, string>();
  const classGrades = new Map(context.classes.map(cls => [cls.id, cls.grade]));
  const classLabels = new Map(context.classes.map(cls=>[cls.id,`${cls.grade}-${cls.class_number}`]));
  const byClass = view === "class";
  for (const doc of documents) {
    if(view==="room"){for(const id of doc?.rooms??[])roster.set(id,doc?.roomLabels?.[id]??id);}
    else for(const entry of (byClass?doc?.classes:view==="group"?doc?.groups:doc?.teachers)??[])roster.set(entry.id,entry.label);
  }
  const representative = dated.schedule.document;
  const weeklyHours = new Map<string, number>();
  if (!byClass) {
    for (const lesson of representative?.weekly ?? []) {
      for(const id of occupiedTeachers(lesson))weeklyHours.set(id,(weeklyHours.get(id)??0)+1);
    }
  }
  const dayLessons = weekdays.map((day, index) => {
    const doc = documents[index];
    const sources = new Map([...(doc?.weekly ?? []), ...(doc?.overrides.filter(entry => entry.date === day.date) ?? [])].map(entry => [entry.id, entry]));
    const groups = new Map(doc?.groups.map(group => [group.id, group.label]));
    const indexed = new Map<string, DailyGridLesson[]>();
    for (const cell of day.cells) {
      if(activeOnly&&!dailySheetVisible(cell))continue;
      const source = sources.get(cell.id.startsWith("original:") ? cell.id.slice(9) : cell.id);
      const activity = source?.scope === "group" ? groups.get(source.scopeId) : undefined;
      const lesson = { ...cell, key: JSON.stringify([day.date, cell.id]), date: day.date, activity, ...(activeOnly?{compactClasses:compactDailyClasses(cell,classLabels)}:{}) };
      const ids=byClass?cell.classIds:view==="room"?(cell.roomId?[cell.roomId]:[]):view==="group"?(source?.scope==="group"?[source.scopeId]:[]):cell.teacherIds??[cell.teacherId];
      for (const id of ids) {
        const key = JSON.stringify([id, cell.period]);
        const list = indexed.get(key) ?? [];
        list.push(lesson);
        indexed.set(key, list);
      }
    }
    return indexed;
  });
  const representativeTeachers = new Set(representative?.teachers.map(teacher => teacher.id));
  const days = weekdays.map(day => ({
    date: day.date,
    notice: day.notice,
    reference: !!day.referenceOnly,
    start: day.firstPeriod,
    ranges: day.operatingRanges,
    periods: Math.max(day.periodCount, 1),
    teaching: day.teaching,
  }));
  const rows = [...roster].map(([id, label]) => ({
    id, label, hours: representativeTeachers.has(id) ? (weeklyHours.get(id) ?? 0) : undefined,
    slots: days.flatMap((day, index) => Array.from({ length: day.periods }, (_, offset): DailyGridSlot => {
      const period = offset + 1;
      const inRange = day.ranges.some(range => (!byClass || range.grade === classGrades.get(id)) &&
        period >= range.start && period <= range.end);
      return {
        date: day.date, period, lessons: dayLessons[index].get(JSON.stringify([id, period])) ?? [],
        available: day.teaching && period >= day.start && (day.reference || inRange),
      };
    })),
  }));
  return { days, rows };
}

export function relatedDailyLesson(a: DailyGridLesson, b: DailyGridLesson) {
  return (!!a.teacherId && a.teacherId === b.teacherId) || a.classIds.some(id => b.classIds.includes(id));
}

export function matchesDailyGridRow(row: ReturnType<typeof dailyOperationsGrid>["rows"][number], query: string) {
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!terms.length) return true;
  const entries = row.slots.flatMap(slot => slot.lessons).map(l => [row.label, l.teacher, l.classes, l.compactClasses, l.subject, l.activity].join(" ").toLowerCase());
  return terms.every(term => row.label.toLowerCase().includes(term)) || entries.some(entry => terms.every(term => entry.includes(term)));
}
