import {z} from "zod";
import type {EducationAssignment} from "./education-operation-editor";
const unit=z.enum(["lesson","hour","minute","occurrence"]);
export const educationEventLinkSchema=z.object({assignment_id:z.uuid(),event_id:z.uuid(),event_version:z.number().int().positive(),date:z.iso.date(),amount:z.number().finite().positive().max(100000).nullable(),unit:unit.nullable(),note:z.string().max(2000)}).strict().refine(v=>(v.amount===null)===(v.unit===null),"반영량과 단위를 함께 지정하세요.");
export const educationEventDraftSchema=z.object({operation_version:z.number().int().positive(),links:z.array(educationEventLinkSchema).max(5000)}).strict().refine(v=>new Set(v.links.map(l=>l.assignment_id+":"+l.event_id+":"+l.date)).size===v.links.length,"같은 배정·행사·일자는 한 번만 연결하세요.");
export const educationEventSnapshotSchema=z.object({version:z.number().int().nonnegative(),draft:educationEventDraftSchema.nullable(),events:z.array(z.object({id:z.uuid(),title:z.string(),version:z.number().int().positive(),start_date:z.iso.date(),end_date:z.iso.date(),target_grades:z.array(z.number().int()),target_class_ids:z.array(z.uuid()),event_type:z.string(),activity_area:z.string()}))});
export type EducationEventDraft=z.infer<typeof educationEventDraftSchema>;
export type EducationEventLink=z.infer<typeof educationEventLinkSchema>;
export type EducationEventSnapshot=z.infer<typeof educationEventSnapshotSchema>;
export type EducationEvent=EducationEventSnapshot["events"][number];
export function validateEventLink(link:EducationEventLink,a:EducationAssignment,event:EducationEvent,term?:{start:string;end:string}){
 if(a.method==="subject"||link.assignment_id!==a.id||link.event_id!==event.id||link.event_version!==event.version)throw Error("현재 교과 외 배정 및 행사 버전을 확인하세요.");
 if(link.date<event.start_date||link.date>event.end_date||a.period.start&&link.date<a.period.start||a.period.end&&link.date>a.period.end||a.semester&&(!term||link.date<term.start||link.date>term.end))throw Error("행사와 배정의 실시 기간을 확인하세요.");
 if(a.grade!==null&&event.target_grades.length&&!event.target_grades.includes(a.grade)||a.class_id&&event.target_class_ids.length&&!event.target_class_ids.includes(a.class_id))throw Error("행사 대상과 배정 대상이 일치하지 않습니다.");
 const metric=a.planned_metric;
 if(metric?.kind==="quantity"?link.unit!==metric.unit||link.amount===null:link.unit!==null||link.amount!==null)throw Error("배정의 단위와 반영량을 확인하세요.");
 return educationEventLinkSchema.parse(link);
}
export function eventLinkStatus(snapshot:EducationEventSnapshot|null,version:number,assignmentId:string){
 const links=snapshot?.draft?.links.filter(l=>l.assignment_id===assignmentId)??[];
 const stale=links.length>0&&snapshot?.draft?.operation_version!==version;
 return {links,stale,changed:links.filter(l=>!snapshot?.events.some(e=>e.id===l.event_id&&e.version===l.event_version)).length};
}
