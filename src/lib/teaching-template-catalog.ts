import {mondayOf} from "./teaching-calendar-grid";
import {columnAppearanceSchema} from "./dynamic-column-appearance";
import { z } from "zod";
import { columnTypes, type DynamicTable } from "./dynamic-table";
import { defaultReportFormat, type ReportFormat } from "./teaching-format";

import {headerLayoutSchema} from "./teaching-document-metadata";
import {schoolAssessmentFieldsSchema} from "./school-assessment-fields";

const types = columnTypes.map(t=>t.id);
const optionsSchema=z.object({
  choices:z.array(z.string().trim().min(1).max(160)).max(100).optional(),
  appearance:columnAppearanceSchema.optional(),multiple:z.boolean().optional(),allowCustom:z.boolean().optional(),required:z.boolean().optional(),
}).strict().refine(o=>!o.choices||new Set(o.choices).size===o.choices.length,"선택지가 중복됩니다.");
export const templateColumnSchema=z.object({
  id:z.string().min(1).max(100),name:z.string().trim().min(1).max(160),
  type:z.string().refine(t=>types.includes(t),"지원하지 않는 열 유형입니다."),
  typeVersion:z.literal(1),width:z.number().int().min(60).max(600),options:optionsSchema,
}).strict();
export const templateSchema=z.object({
  id:z.uuid(),name:z.string().trim().min(1).max(160),archived:z.boolean(),
  scope:z.object({semesters:z.array(z.number().int().min(1).max(2)).max(2),grades:z.array(z.number().int().min(1).max(6)).max(6),subjectNames:z.array(z.string().trim().min(1).max(120)).max(60)}).strict(),
  columns:z.array(templateColumnSchema).min(1).max(60),
  retiredColumns:z.array(templateColumnSchema).max(120),
}).strict().superRefine((t,ctx)=>{
  if(!t.columns.some(c=>c.options.appearance?.print!==false))ctx.addIssue({code:"custom",message:"출력할 열을 하나 이상 유지하세요."});
  const ids=[...t.columns,...t.retiredColumns].map(c=>c.id);
  if(new Set(ids).size!==ids.length)ctx.addIssue({code:"custom",message:"열 ID가 중복됩니다."});
  for(const list of [t.scope.semesters,t.scope.grades,t.scope.subjectNames])if(new Set<string|number>(list).size!==list.length)ctx.addIssue({code:"custom",message:"적용 범위가 중복됩니다."});
});
const dateText=z.union([z.literal(""),z.iso.date()]);
export const weekRowSchema=z.object({id:z.uuid(),month:z.number().int().min(1).max(12).nullable(),week:z.number().int().min(1).max(53).nullable(),start:dateText,end:dateText,note:z.string().max(3000)}).strict().refine(r=>!r.start||!r.end||r.start<=r.end,"종료일이 시작일보다 빠릅니다.");
export const weekPlanSchema=z.object({semester:z.union([z.literal(1),z.literal(2)]),rows:z.array(weekRowSchema).max(80)}).strict().refine(p=>new Set(p.rows.map(r=>r.id)).size===p.rows.length,"주차 행 ID가 중복됩니다.");
export const distributionSchema=z.object({semester:z.union([z.literal(1),z.literal(2)]),grade:z.number().int().min(1).max(6),subjectId:z.uuid(),templateId:z.uuid(),sourceVersion:z.number().int().positive()}).strict();
export const templateCatalogSchema=z.object({schema_version:z.literal(1),assessmentFields:schoolAssessmentFieldsSchema.optional(),headerFields:headerLayoutSchema.optional(),templates:z.array(templateSchema).max(40),weekPlans:z.array(weekPlanSchema).max(2).default([]),distributions:z.array(distributionSchema).max(500).default([])}).strict().superRefine((c,ctx)=>{
  if(new Set(c.weekPlans.map(p=>p.semester)).size!==c.weekPlans.length)ctx.addIssue({code:"custom",message:"학기별 기본 행이 중복됩니다."});
  if(new Set(c.distributions.map(distributionKey)).size!==c.distributions.length)ctx.addIssue({code:"custom",message:"교과별 배부 대상이 중복됩니다."});
  if(new Set(c.templates.map(t=>t.id)).size!==c.templates.length)ctx.addIssue({code:"custom",message:"양식 ID가 중복됩니다."});
});
export type TeachingTemplate=z.infer<typeof templateSchema>;
export type TemplateCatalog=z.infer<typeof templateCatalogSchema>;
export const emptyCatalog=():TemplateCatalog=>({schema_version:1,templates:[],weekPlans:[],distributions:[]});
export function newTemplate(id:string,name="교수학습계획 기본 양식",format:ReportFormat=defaultReportFormat()):TeachingTemplate{
  const map:Record<string,string>={month:"month",week:"week",day:"range",standards:"standards",alignment:"assessment",note:"calendar",lessons:"hours"};
  return {id,name,archived:false,scope:{semesters:[],grades:[],subjectNames:[]},columns:format.lesson_columns.filter(c=>c.enabled).map(c=>({id:"base:"+c.key,name:c.label,type:map[c.key]??"text",typeVersion:1,width:Math.max(85,Math.min(300,c.width*12)),options:{}})),retiredColumns:[]};
}
export function duplicateTemplate(template:TeachingTemplate,id:string):TeachingTemplate{
  return {...structuredClone(template),id,name:(template.name+" 복사본").slice(0,160),archived:false};
}
export function templateTable(template:TeachingTemplate):DynamicTable{
  return {version:1,columns:template.columns,retiredColumns:template.retiredColumns,rows:[{id:"preview",cells:{}}],retiredRows:[]};
}
// No example cell values are persisted in the school catalog. Week rows are a separate next-stage entity.
export function applyTable(template:TeachingTemplate,table:DynamicTable):TeachingTemplate{
  return {...template,columns:table.columns.map(c=>({...c,typeVersion:1 as const})),retiredColumns:table.retiredColumns.map(c=>({...c,typeVersion:1 as const}))};
}
export function scopeSummary(t:TeachingTemplate){
  return [t.scope.semesters.length?t.scope.semesters.map(n=>n+"학기").join(", "):"전체 학기",t.scope.grades.length?t.scope.grades.map(n=>n+"학년").join(", "):"전체 학년",t.scope.subjectNames.length?t.scope.subjectNames.join(", "):"전체 교과"].join(" · ");
}

export type WeekRow=z.infer<typeof weekRowSchema>;
export type WeekPlan=z.infer<typeof weekPlanSchema>;
export type TemplateDistribution=z.infer<typeof distributionSchema>;
export type DistributionTarget={semester:1|2;grade:number;subjectId:string;subjectName:string};
export const distributionKey=(d:{semester:number;grade:number;subjectId:string})=>d.semester+":"+d.grade+":"+d.subjectId;
export function blankWeek(id:string):WeekRow{return {id,month:null,week:null,start:"",end:"",note:""};}
type CalendarWeekSource = {month:string;week:string;start:string;end:string;calendarNotes:readonly string[]};
export function copiedWeeks(weeks:readonly CalendarWeekSource[],id:()=>string,includeNotes=true):WeekRow[]{
 return weeks.map(w=>({id:id(),month:Number(w.month),week:Number(w.week),start:w.start,end:w.end,note:includeNotes?w.calendarNotes.join("\n"):""}));
}
export function planCalendarWeekImport(
 rows:readonly WeekRow[],weeks:readonly CalendarWeekSource[],mode:"append"|"replace",
 includeNotes:boolean,id:()=>string,
){
 const dateKey=(row:{start:string;end:string})=>mondayOf(row.start||row.end);
 const used=new Set(mode==="append"?rows.map(dateKey).filter((key):key is string=>!!key):[]);
 const copies=weeks.filter(week=>{
   const key=dateKey(week);
   if(!key||used.has(key))return false;
   used.add(key);
   return true;
 });
 const imported=copiedWeeks(copies,id,includeNotes);
 const next=mode==="append"?[...rows,...imported]:imported;
 if(next.length>80)throw Error("한 학기 기본 행은 최대 80개입니다. 주차를 줄인 뒤 다시 가져오세요.");
 if(imported.some(row=>row.note.length>3000))throw Error("비고가 3,000자를 넘는 주차가 있습니다. 날짜만 가져온 뒤 필요한 내용을 직접 적으세요.");
 return {rows:next,added:imported.length,skipped:weeks.length-copies.length};
}
export function setWeekPlan(c:TemplateCatalog,semester:1|2,rows:WeekRow[]):TemplateCatalog{
 return {...c,weekPlans:[...c.weekPlans.filter(p=>p.semester!==semester),{semester,rows}].sort((a,b)=>a.semester-b.semester)};
}
export function matchesTemplate(t:TeachingTemplate,target:DistributionTarget):boolean{
 return !t.archived&&(!t.scope.semesters.length||t.scope.semesters.includes(target.semester))&&(!t.scope.grades.length||t.scope.grades.includes(target.grade))&&(!t.scope.subjectNames.length||t.scope.subjectNames.includes(target.subjectName));
}
export function setDistribution(c:TemplateCatalog,target:DistributionTarget,templateId:string|null,source:TemplateCatalog,version:number):TemplateCatalog{
 const key=distributionKey(target);const remaining=c.distributions.filter(d=>distributionKey(d)!==key);
 if(templateId===null)return {...c,distributions:remaining};
 const template=source.templates.find(t=>t.id===templateId);
 if(version<1||!template||!matchesTemplate(template,target))throw Error("저장된 양식 및 적용 범위를 확인하세요.");
 if(!source.weekPlans.find(p=>p.semester===target.semester)?.rows.length)throw Error("해당 학기 기본 행을 먼저 저장하세요.");
 return {...c,distributions:[...remaining,{semester:target.semester,grade:target.grade,subjectId:target.subjectId,templateId,sourceVersion:version}]};
}
export function distributedTable(c:TemplateCatalog,assignment:TemplateDistribution):DynamicTable{
 const t=c.templates.find(t=>t.id===assignment.templateId),plan=c.weekPlans.find(p=>p.semester===assignment.semester);
 if(!t||!plan)throw Error("배부 원본을 확인하세요.");
 return {version:1,columns:structuredClone(t.columns),retiredColumns:structuredClone(t.retiredColumns),retiredRows:[],rows:plan.rows.map(r=>{
  const cells:DynamicTable["rows"][number]["cells"]={};
  for(const col of t.columns){
   if(col.type==="month"&&r.month!==null)cells[col.id]=r.month;
   else if(col.type==="week"&&r.week!==null)cells[col.id]=r.week;
   else if(col.type==="range")cells[col.id]={start:r.start,end:r.end};
   else if(col.type==="calendar")cells[col.id]={ids:[],note:r.note};
  }
  return {id:r.id,cells};
 })};
}

/** Explicit manual targets are independent of the curriculum plan and timetable. */
export function distributionTargets(grades:readonly number[],subjects:readonly {id:string;name:string}[],semester:1|2):DistributionTarget[]{
 return grades.flatMap(grade=>subjects.map(subject=>({semester,grade,subjectId:subject.id,subjectName:subject.name})));
}
