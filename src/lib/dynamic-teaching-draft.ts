import {tablePresentationSchema,validPresentation,normalizePresentation} from "./dynamic-table-presentation";
import {z} from "zod";
import {educationRowLinkDraftSchema,validTableEducationLinks} from "./education-row-links";
import {defaultColumnRegistry,type DynamicTable} from "./dynamic-table";
import {templateColumnSchema,newTemplate,distributedTable,type TemplateCatalog,type TemplateDistribution} from "./teaching-template-catalog";
const cellValue=z.union([z.string().max(15000),z.number().finite(),z.boolean(),z.null(),z.array(z.string().max(300)).max(100),z.object({ids:z.array(z.uuid()).max(100),note:z.string().max(15000)}).strict(),z.object({start:z.string().max(10),end:z.string().max(10)}).strict()]);
const row=z.object({id:z.uuid(),cells:z.record(z.string().min(1).max(100),cellValue)}).strict();
export const dynamicDraftTableSchema=z.object({version:z.literal(1),educationLinks:educationRowLinkDraftSchema.optional(),presentation:tablePresentationSchema.optional(),columns:z.array(templateColumnSchema).min(1).max(60),retiredColumns:z.array(templateColumnSchema).max(120),rows:z.array(row).max(500),retiredRows:z.array(row).max(500)}).strict().superRefine((table,ctx)=>{
 if(!validTableEducationLinks(table))ctx.addIssue({code:"custom",message:"교육 의무 연결의 행·열 또는 이름을 확인하세요."});
 if(!table.columns.some(c=>c.options.appearance?.print!==false))ctx.addIssue({code:"custom",message:"출력할 열을 하나 이상 유지하세요."});
 if(!validPresentation(table))ctx.addIssue({code:"custom",message:"병합·서식의 행 또는 열 범위를 확인하세요."});
 const cols=[...table.columns,...table.retiredColumns],rows=[...table.rows,...table.retiredRows];
 if(new Set(cols.map(c=>c.id)).size!==cols.length||new Set(rows.map(r=>r.id)).size!==rows.length)ctx.addIssue({code:"custom",message:"행 또는 열 ID가 중복됩니다."});
 for(const r of rows)for(const [id,v] of Object.entries(r.cells)){
  const c=cols.find(c=>c.id===id),type=c&&defaultColumnRegistry.get(c.type);
  if(!c||!type||!type.valid(v,c.options))ctx.addIssue({code:"custom",message:"셀 입력값 또는 열 구성을 확인하세요."});
 }
});
export const dynamicDraftSourceSchema=z.object({templateId:z.uuid(),sourceVersion:z.number().int().positive()}).strict().nullable();
export const dynamicDraftPayloadSchema=z.object({source:dynamicDraftSourceSchema,table:dynamicDraftTableSchema}).strict();
export type DraftSource=z.infer<typeof dynamicDraftSourceSchema>;
export type DraftPayload=z.infer<typeof dynamicDraftPayloadSchema>;
export const draftSnapshotSchema=z.object({version:z.number().int().nonnegative(),payload:dynamicDraftPayloadSchema.nullable(),updated_at:z.string().nullable()});
export type DraftSnapshot=z.infer<typeof draftSnapshotSchema>;
export function personalDraft(id:()=>string):DraftPayload{
 const t=newTemplate(id());
 return {source:null,table:{version:1,columns:t.columns,retiredColumns:[],rows:[{id:id(),cells:{}}],retiredRows:[]}};
}
export function assignedDraft(c:TemplateCatalog,a:TemplateDistribution):DraftPayload{
 return {source:{templateId:a.templateId,sourceVersion:a.sourceVersion},table:distributedTable(c,a) as DraftPayload["table"]};
}
export function sameDraftColumns(a:DynamicTable,b:DynamicTable):boolean{
 return JSON.stringify(a.columns)===JSON.stringify(b.columns)&&JSON.stringify(a.retiredColumns)===JSON.stringify(b.retiredColumns);
}

/** Calendar is a one-time starting point, never a constraint on later editing. */
export function personalWeeklyDraft(weeks:readonly import("./teaching-calendar-grid").TeachingWeek[],id:()=>string):DraftPayload{
 const draft=personalDraft(id);
 return weeks.length?{...draft,table:replacePersonalWeeks(draft.table, weeks, id, false)}:draft;
}
/** Keep prior authored cells and reference IDs in the archive. Do not copy
 * a multi-week unit's assessment, hours or text into every generated week. */
export function replacePersonalWeeks(table:DraftPayload["table"],weeks:readonly import("./teaching-calendar-grid").TeachingWeek[],id:()=>string,preserve=true):DraftPayload["table"]{
 if(!weeks.length)throw Error("학사일정에 수업 주차가 없습니다.");
 const retiredRows=preserve?[...table.retiredRows,...table.rows]:table.retiredRows;
 if(retiredRows.length>500||weeks.length>500)throw Error("행 보관 한도를 초과합니다.");
 const dateColumns=table.columns.filter(c=>["month","week","range","date","calendar"].includes(c.type));
 if(!dateColumns.some(c=>["week","range","date"].includes(c.type)))throw Error("주차 또는 날짜 열을 먼저 추가하세요.");
 const rows=weeks.map(w=>({id:id(),cells:Object.fromEntries(dateColumns.map(c=>[c.id,
 c.type==="month"?Number(w.month):c.type==="week"?Number(w.week):c.type==="range"?{start:w.start,end:w.end}:c.type==="date"?w.start:{ids:[],note:w.calendarNotes.join("\n").slice(0,15000)}
 ]))}));
 // Keep archived cell styles; obsolete active merges are removed by normalization.
 return dynamicDraftTableSchema.parse(normalizePresentation({...table,rows,retiredRows}));
}
