import {z} from "zod";
import type {DynamicTable} from "./dynamic-table";
import type {EducationAssignment} from "./education-operation-editor";
const unit=z.enum(["lesson","hour","minute","occurrence"]);
const link=z.object({id:z.uuid(),assignment_id:z.uuid(),row_id:z.uuid(),column_id:z.string().min(1).max(100),amount:z.number().finite().positive().max(100000).nullable(),unit:unit.nullable(),note:z.string().max(2000),label:z.string().trim().min(1).max(160).optional()}).strict().refine(v=>(v.amount===null)===(v.unit===null),"반영량과 단위를 함께 지정하세요.");
export const educationRowLinkDraftSchema=z.object({schema_version:z.literal(1),workspace_id:z.uuid(),academic_year_id:z.uuid(),course_id:z.uuid(),semester:z.union([z.literal(1),z.literal(2)]),operation_version:z.number().int().positive(),links:z.array(link).max(5000)}).strict().superRefine((v,ctx)=>{
 if(new Set(v.links.map(l=>l.id)).size!==v.links.length||new Set(v.links.map(l=>l.assignment_id+":"+l.row_id)).size!==v.links.length)ctx.addIssue({code:"custom",message:"같은 주차에 동일 배정을 중복 연결할 수 없습니다."});
});
export type EducationRowLinkDraft=z.infer<typeof educationRowLinkDraftSchema>;
export type EducationRowLink=EducationRowLinkDraft["links"][number];
export type LinkScope=Omit<EducationRowLinkDraft,"schema_version"|"links">;
export function emptyRowLinks(scope:LinkScope):EducationRowLinkDraft{return {schema_version:1,...scope,links:[]};}
export function eligibleLinkColumns(table:DynamicTable){return table.columns.filter(c=>["text","calendar","assessment"].includes(c.type));}
export function validateRowLinks(value:unknown,scope:LinkScope,table:DynamicTable,assignments:readonly EducationAssignment[]){
 const draft=educationRowLinkDraftSchema.parse(value);
 for(const k of Object.keys(scope) as (keyof LinkScope)[])if(draft[k]!==scope[k])throw Error("학교·학년도·교과·학기 또는 배정 버전이 다릅니다.");
 const byId=new Map(assignments.map(a=>[a.id,a]));
 const rows=new Set([...table.rows,...table.retiredRows].map(r=>r.id));
 const cols=new Set([...table.columns,...table.retiredColumns].filter(c=>["text","calendar","assessment"].includes(c.type)).map(c=>c.id));
 for(const l of draft.links){
  const a=byId.get(l.assignment_id);if(!a||!rows.has(l.row_id)||!cols.has(l.column_id))throw Error("현재 배정 또는 문서 행·열과 연결되지 않은 항목이 있습니다.");
  const metric=a.planned_metric;
  if(metric?.kind==="quantity"){if(l.unit!==metric.unit||l.amount===null)throw Error("배정량과 동일한 단위로 반영량을 입력하세요.");}
  else if(l.amount!==null||l.unit!==null)throw Error("정량 기준이 아닌 배정은 수량을 입력하지 않습니다.");
 }
 return draft;
}
export function linkProgress(draft:EducationRowLinkDraft,table:DynamicTable,assignment:EducationAssignment){
 const rows=new Set(table.rows.map(r=>r.id)),cols=new Set(eligibleLinkColumns(table).map(c=>c.id));
 const related=draft.links.filter(l=>l.assignment_id===assignment.id);
 const active=related.filter(l=>rows.has(l.row_id)&&cols.has(l.column_id));
 const metric=assignment.planned_metric;
 const measurable=metric?.kind==="quantity";
 const matched=measurable?active.filter(l=>l.unit===metric.unit&&l.amount!==null):[];
 const amount=measurable?matched.reduce((n,l)=>n+(l.amount??0),0):null;
 return {amount,target:measurable?metric.amount:null,unit:measurable?metric.unit:null,linkedRows:active.length,excluded:related.length-active.length,unitMismatch:measurable?active.length-matched.length:0,annual:!assignment.semester};
}

/** Frozen labels keep historical output independent of the current school plan. */
export function educationCellLabels(table:DynamicTable,rowId:string,columnId:string):string[]{
 if(!table.rows.some(r=>r.id===rowId)||!eligibleLinkColumns(table).some(c=>c.id===columnId))return [];
 return (table.educationLinks?.links??[]).filter(l=>l.row_id===rowId&&l.column_id===columnId).map(l=>"★ "+(l.label??"교육 의무 연결 확인 필요")+(l.amount!==null&&l.unit?" ("+l.amount+({lesson:"차시",hour:"시간",minute:"분",occurrence:"회"}[l.unit])+")":"")+(l.note?" · "+l.note:""));
}
export function validTableEducationLinks(table:DynamicTable):boolean{
 if(!table.educationLinks)return true;
 const rows=new Set([...table.rows,...table.retiredRows].map(r=>r.id));
 const cols=new Set([...table.columns,...table.retiredColumns].filter(c=>["text","calendar","assessment"].includes(c.type)).map(c=>c.id));
 return table.educationLinks.links.every(l=>rows.has(l.row_id)&&cols.has(l.column_id)&&!!l.label);
}
