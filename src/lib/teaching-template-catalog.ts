import { z } from "zod";
import { columnTypes, type DynamicTable } from "./dynamic-table";
import { defaultReportFormat, type ReportFormat } from "./teaching-format";

const types = columnTypes.map(t=>t.id);
const optionsSchema=z.object({
  choices:z.array(z.string().trim().min(1).max(160)).max(100).optional(),
  multiple:z.boolean().optional(),allowCustom:z.boolean().optional(),required:z.boolean().optional(),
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
  const ids=[...t.columns,...t.retiredColumns].map(c=>c.id);
  if(new Set(ids).size!==ids.length)ctx.addIssue({code:"custom",message:"열 ID가 중복됩니다."});
  for(const list of [t.scope.semesters,t.scope.grades,t.scope.subjectNames])if(new Set<string|number>(list).size!==list.length)ctx.addIssue({code:"custom",message:"적용 범위가 중복됩니다."});
});
export const templateCatalogSchema=z.object({schema_version:z.literal(1),templates:z.array(templateSchema).max(40)}).strict().superRefine((c,ctx)=>{
  if(new Set(c.templates.map(t=>t.id)).size!==c.templates.length)ctx.addIssue({code:"custom",message:"양식 ID가 중복됩니다."});
});
export type TeachingTemplate=z.infer<typeof templateSchema>;
export type TemplateCatalog=z.infer<typeof templateCatalogSchema>;
export const emptyCatalog=():TemplateCatalog=>({schema_version:1,templates:[]});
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
