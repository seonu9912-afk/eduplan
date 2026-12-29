import {isRange,type DynamicTable,type TableRow} from "./dynamic-table";
import {mondayOf} from "./teaching-calendar-grid";

type CalendarEvent={id:string;title:string;start_date:string;end_date:string|null;target_grades:readonly number[]|null;workspace_id:string;academic_year_id:string};
export type CalendarChoice={id:string;label:string;inWeek:boolean};
const short=(date:string)=>Number(date.slice(5,7))+"."+Number(date.slice(8,10))+".";
export function calendarChoices(events:readonly CalendarEvent[],table:DynamicTable,row:TableRow,grade:number,yearId:string|undefined,workspaceId:string):CalendarChoice[]{
 if(!yearId)return [];
 const range=table.columns.filter(c=>c.type==="range").map(c=>row.cells[c.id]).find(isRange);
 const single=table.columns.filter(c=>c.type==="date").map(c=>row.cells[c.id]).find((v):v is string=>typeof v==="string"&&!!v);
 const start=range?.start||range?.end||single||"",end=range?.end||range?.start||single||"";
 const dated=!!mondayOf(start)&&!!mondayOf(end)&&start<=end;
 return events.filter(e=>e.workspace_id===workspaceId&&e.academic_year_id===yearId&&(!e.target_grades?.length||e.target_grades.includes(grade)))
 .filter(e=>!!mondayOf(e.start_date)&&!!mondayOf(e.end_date||e.start_date)&&e.start_date<=(e.end_date||e.start_date))
 .sort((a,b)=>a.start_date.localeCompare(b.start_date)||a.title.localeCompare(b.title,"ko")||a.id.localeCompare(b.id))
 .map(e=>{const last=e.end_date||e.start_date;return {id:e.id,label:e.title+"("+short(e.start_date)+(last===e.start_date?"":"~"+short(last))+")",inWeek:dated&&e.start_date<=end&&last>=start};});
}
export function appendCalendarNotes(note:string,labels:readonly string[]):string{
 const existing=new Set(note.split(/\r?\n/).map(s=>s.trim()));
 const additions=[...new Set(labels.map(s=>s.trim()).filter(s=>s&&!existing.has(s)))];
 if(!additions.length)return note;
 return note+(note&&!note.endsWith("\n")?"\n":"")+additions.join("\n");
}
