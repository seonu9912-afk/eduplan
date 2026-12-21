import {mondayOf,type TeachingWeek} from "./teaching-calendar-grid";
import {appendCalendarNotes} from "./teaching-calendar-choices";
import {isReference, isRange} from "./dynamic-table";
import {normalizePresentation} from "./dynamic-table-presentation";
import type {DraftPayload} from "./dynamic-teaching-draft";
import {projectLessonTable, unitTerm, type LessonTables} from "./dynamic-lesson-bridge";
import {reconcileAssessmentLinks} from "./teaching-authoring";
import type {TeachingDocument} from "./teaching";

export type PlanTable = DraftPayload["table"];
export type Evaluation = TeachingDocument["evaluations"][number];
export const taskColumns = (table:PlanTable) => table.columns.filter(c=>c.type==="assessment");

export function weekLinks(table:PlanTable){
  const columns=taskColumns(table);
  const column=(type:string)=>table.columns.find(c=>c.type===type)?.id;
  const month=column("month"),week=column("week"),range=column("range");
  return table.rows.map(({id,cells},index)=>{
    const dates=range?cells[range]:null;
    const period=isRange(dates)?[dates.start,dates.end].filter(Boolean).join(" ~ "):"";
    const label=[month&&cells[month]?cells[month]+"월":"",week&&cells[week]?cells[week]+"주":""].filter(Boolean).join(" ")||period||index+1+"행";
    const ids=columns.flatMap(c=>{const value=cells[c.id];return isReference(value)?value.ids:[];});
    const standards=table.columns.filter(c=>c.type==="standards").flatMap(c=>{
      const value=cells[c.id];return isReference(value)?[value.note,...value.ids]:[];
    });
    return {id,label,period,ids,standards,title:String(cells["base:title"]??"")};
  });
}

// Preserve notes and every unrelated reference, including those in custom columns.
// Changing part of a merged range splits only incompatible merges.
export function linkWeeks(table:PlanTable,task:string,selected:Set<string>):PlanTable{
  const columns=taskColumns(table);
  if(!columns.length)throw Error("주차표에 평가 연결 열을 추가하세요.");
  const rows=table.rows.map(row=>{
    const linked=columns.some(c=>{const v=row.cells[c.id];return isReference(v)&&v.ids.includes(task);});
    const add=selected.has(row.id);
    if(add===linked)return row;
    const cells={...row.cells};
    for(const col of columns){
      const value=cells[col.id];
      const ref=isReference(value)?value:{ids:[],note:""};
      if(add){cells[col.id]={...ref,ids:[...ref.ids,task]};break;}
      if(ref.ids.includes(task))cells[col.id]={...ref,ids:ref.ids.filter(id=>id!==task)};
    }
    return {...row,cells};
  });
  return normalizePresentation({...table,rows}) as PlanTable;
}

export function projectOperatingPlan(doc:TeachingDocument,table:PlanTable,tables:LessonTables,
  semester:1|2,fixed:number,terms:Parameters<typeof unitTerm>[2]):TeachingDocument{
  const termIds=new Set(tables.find(x=>x.semester===semester)?.table.rows.map(row=>row.id)??[]);
  const otherIds=new Set(tables.filter(x=>x.semester!==semester).flatMap(x=>x.table.rows.map(row=>row.id)));
  const current=(u:TeachingDocument["units"][number])=>termIds.has(u.id)||(!otherIds.has(u.id)&&unitTerm(u,fixed,terms)===semester);
  const units=[...doc.units.filter(u=>!current(u)),...projectLessonTable(table,doc.units.filter(current))];
  return reconcileAssessmentLinks({...doc,units,lesson_status:"작성 중",evaluations:doc.evaluations.map(e=>
    e.status==="확정"&&JSON.stringify(units)!==JSON.stringify(doc.units)?{...e,status:"작성 중"}:e)});
}

export function updateEvaluation(doc:TeachingDocument,next:Evaluation){
  return reconcileAssessmentLinks({...doc,evaluations:doc.evaluations.map(e=>e.semester===next.semester?
    {...next,status:next.status==="확정"?"작성 중" as const:next.status}:e)});
}

// Only compare rows that identify one unambiguous calendar week. A teacher's
// freeform notes are never replaced by a later calendar version.
export function calendarDifferences(table:PlanTable,weeks:readonly TeachingWeek[]){
  const range=table.columns.find(c=>c.type==="range");
  const note=table.columns.find(c=>c.type==="calendar");
  if(!range)return [];
  const calendar=new Map(weeks.map(w=>[w.anchor,w]));
  return table.rows.flatMap(row=>{
    const dates=row.cells[range.id];
    if(!isRange(dates)||!dates.start||!dates.end)return [];
    const anchor=mondayOf(dates.start);
    if(!anchor||mondayOf(dates.end)!==anchor)return [];
    const current=calendar.get(anchor);
    if(!current)return [];
    const additions:PlanTable["rows"][number]["cells"]={};
    if(dates.start!==current.start||dates.end!==current.end)additions[range.id]={start:current.start,end:current.end};
    const entry=note?row.cells[note.id]:null;
    const original=isReference(entry)?entry:{ids:[],note:""};
    const added=note?appendCalendarNotes(original.note,current.calendarNotes):original.note;
    if(note&&added!==original.note)additions[note.id]={...original,note:added};
    if(!Object.keys(additions).length)return [];
    return [{id:row.id,from:dates,to:current,extra:added.slice(original.note.length).trim(),additions}];
  });
}

export function applyCalendarDifferences(table:PlanTable,changes:ReturnType<typeof calendarDifferences>):PlanTable{
  const selected=new Map(changes.map(c=>[c.id,c.additions]));
  return normalizePresentation({...table,rows:table.rows.map(row=>selected.has(row.id)?
    {...row,cells:{...row.cells,...selected.get(row.id)}}:row)}) as PlanTable;
}

// Notes are a separate source of truth. Flag wording differences even when the
// same curriculum code occurs in both documents; never replace teacher text.
export function standardWordings(text:string){
  return new Map(Array.from(text.matchAll(/\[([^\]]+)\]([^[]*)/g),m=>[m[1].trim(),m[2].replace(/\s/g,"")]));
}
export function differentWording(lesson:string,task:string){
  const a=standardWordings(lesson),b=standardWordings(task);
  return [...a].some(([key,words])=>!!words&&!!b.get(key)&&b.get(key)!==words);
}

// Carry the same unlink rule as the revision reader into the draft, including
// archived rows and columns. Never strip notes or standard references.
export function reconcilePlanTable(table:PlanTable,evaluation:Evaluation):PlanTable{
  const ids=new Set(evaluation.items.map(a=>a.id));
  const cols=[...table.columns,...table.retiredColumns].filter(c=>c.type==="assessment");
  const clean=(row:PlanTable["rows"][number])=>{
    const cells={...row.cells};
    for(const col of cols){
      const value=cells[col.id];
      if(isReference(value)&&value.ids.some(i=>!ids.has(i)))cells[col.id]={...value,ids:value.ids.filter(i=>ids.has(i))};
    }
    return {...row,cells};
  };
  return normalizePresentation({...table,rows:table.rows.map(clean),retiredRows:table.retiredRows.map(clean)}) as PlanTable;
}
