import {tablePresentationSchema,validPresentation} from "./dynamic-table-presentation";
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
