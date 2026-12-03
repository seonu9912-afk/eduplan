import { z } from "zod";
import { cellText, isRange, isReference, type CellValue } from "./dynamic-table";
import { personalDraft, dynamicDraftTableSchema, type DraftPayload } from "./dynamic-teaching-draft";
import type { TeachingUnit } from "./teaching";

type Term = 1 | 2;
type TermDates = { number: number; start_date: string; end_date: string };
export const lessonTablesSchema = z.array(z.object({
  semester: z.union([z.literal(1), z.literal(2)]),
  table: dynamicDraftTableSchema,
  references: z.array(z.object({id:z.uuid(),label:z.string()})).optional(),
})).max(2);
export type LessonTables = z.infer<typeof lessonTablesSchema>;

export function unitTerm(unit: TeachingUnit, fixed: number, terms: TermDates[]): Term {
  if (fixed === 1 || fixed === 2) return fixed;
  const date = unit.start || unit.end;
  const found = date && terms.find(t => date >= t.start_date && date <= t.end_date);
  if (found) return found.number === 2 ? 2 : 1;
  const month = Number(unit.month?.match(/\d{1,2}/)?.[0] ?? unit.period.match(/(\d{1,2})월/)?.[1]);
  return month >= 8 || (month >= 1 && month <= 2) ? 2 : 1;
}

function values(unit: TeachingUnit): Record<string, CellValue> {
  const month = Number(unit.month?.match(/\d{1,2}/)?.[0] ?? unit.start.slice(5, 7));
  const week = Number(unit.week?.match(/\d{1,2}/)?.[0]);
  return {
    month: month >= 1 && month <= 12 ? month : null, week: week >= 1 && week <= 53 ? week : null,
    day: { start: unit.start, end: unit.end }, title: unit.title, content: unit.content,
    standards: { ids: unit.standard_ids, note: "" }, method: unit.method,
    assessment_method: unit.assessment_method ?? "",
    alignment: { ids: [...new Set((unit.assessment_links ?? []).map(x => x.assessment_id))], note: unit.alignment },
    note: { ids: [], note: unit.note }, lessons: unit.lessons,
    period: unit.period, dayText: unit.day ?? "",
  };
}

export function importLegacyLesson(units: TeachingUnit[], id: () => string): DraftPayload {
  const draft = personalDraft(id);
  const columns = draft.table.columns;
  if (!units.length) return draft;
  for (const [key, name] of Object.entries({period:"수업 시기",dayText:"날짜 설명",lessons:"시수·차시"})) {
    if (!columns.some(c => c.id === "base:"+key) && units.some(u => values(u)[key] !== "" && values(u)[key] !== null)) {
      columns.push({id:"base:"+key,name,type:key==="lessons"?"hours":"text",typeVersion:1,width:140,options:{}});
    }
  }
  return {...draft,table:{...draft.table,rows:units.map(unit=>({
    id:unit.id,cells:Object.fromEntries(columns.flatMap(col=>{
      const val=values(unit)[col.id.slice(5)];
      return val===undefined?[]:[[col.id,val]];
    })),
  }))}};
}

export function projectLessonTable(table: DraftPayload["table"], previous: TeachingUnit[]): TeachingUnit[] {
  const before = new Map(previous.map(u => [u.id,u]));
  return table.rows.flatMap((row, index) => {
    const old = before.get(row.id);
    const typed = (type: string) => table.columns.filter(c => c.type===type);
    const reference = (type: string) => typed(type).map(c => row.cells[c.id]).filter(isReference);
    const text = (key: string, fallback = "") => {
      const col=table.columns.find(c=>c.id==="base:"+key);
      if (!col) return fallback;
      const value=row.cells[col.id];
      return isReference(value) ? value.note : cellText(col,value);
    };
    const refs = reference("assessment");
    const selected = new Set(refs.flatMap(v=>v.ids));
    const assessment_links = (old?.assessment_links ?? []).filter(l => selected.has(l.assessment_id));
    for (const assessment_id of selected)
      if (!assessment_links.some(l=>l.assessment_id===assessment_id)) assessment_links.push({assessment_id,phase:"실시"});
    const hasContent = table.educationLinks?.links.some(link=>link.row_id===row.id&&table.columns.some(c=>c.id===link.column_id)) || table.columns.some(col =>
      !["month","week","date","range","calendar"].includes(col.type) && cellText(col,row.cells[col.id]).trim());
    if (!hasContent && !old?.cross_curricular?.length) return [];
    const range=typed("range").map(c=>row.cells[c.id]).find(isRange);
    const single=typed("date").map(c=>row.cells[c.id]).find((v):v is string=>typeof v==="string"&&!!v);
    const hours=typed("hours").map(c=>row.cells[c.id]).find((v):v is number=>typeof v==="number");
    const firstContent=table.columns.filter(c=>!["month","week","date","range","calendar"].includes(c.type))
      .map(c=>cellText(c,row.cells[c.id])).find(t=>t.trim());
    return [{
      id:row.id,title:(text("title")|| (hasContent ? firstContent||`${index+1}행` : old?.title||"")).slice(0,200),
      period:text("period", old?.period).slice(0,100), month:(text("month")||String(typed("month").map(c=>row.cells[c.id]).find(v=>typeof v==="number")??"")).slice(0,20),
      week:(text("week")||String(typed("week").map(c=>row.cells[c.id]).find(v=>typeof v==="number")??"")).slice(0,40),
      day:text("dayText",old?.day).slice(0,100), start:range?.start||single||"", end:range?.end||single||"",
      standard_ids:[...new Set(reference("standards").flatMap(v=>v.ids))].slice(0,50),
      content:text("content",old?.content).slice(0,5000), method:text("method",old?.method).slice(0,1000),
      assessment_method:text("assessment_method",old?.assessment_method).slice(0,2000),
      alignment:(text("alignment")||refs.map(v=>v.note).filter(Boolean).join("\n")).slice(0,2000),
      note:text("note",old?.note).slice(0,2000), lessons:hours===undefined?null:Math.min(10000,hours),
      kind:old?.kind??"lesson",...(old?.cross_curricular?{cross_curricular:old.cross_curricular}:{}),assessment_links,
    }];
  });
}
