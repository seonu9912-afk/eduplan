import {z} from "zod";
import type {SubmissionScope,SubmissionDetail} from "./teaching-submissions";
export const correctionInputSchema=z.object({target_id:z.uuid(),field:z.string().min(1).max(40),note:z.string().trim().min(1).max(1000)}).strict();
export const correctionSchema=correctionInputSchema.extend({target_label:z.string().max(200)}).strict();
export const correctionInputsSchema=z.array(correctionInputSchema).min(1).max(20).refine(rows=>new Set(rows.map(r=>r.target_id.toLowerCase()+":"+r.field)).size===rows.length,"같은 항목의 의견을 합쳐 작성하세요.");
export type CorrectionInput=z.infer<typeof correctionInputSchema>;
export type Correction=z.infer<typeof correctionSchema>;
const lesson=["all","period","title","standard_ids","content","lessons","method","assessment_method","alignment","cross_curricular","note"];
const assessment=["all","name","standard_ids","task","element","method","period","ratio","points","rubric","detail","score_policy","notes"];
export const correctionFields=(scope:SubmissionScope)=>scope==="lesson"?lesson:assessment;
export const correctionFieldLabel=(f:string)=>({all:"항목 전체",period:"기간",title:"단원명",standard_ids:"성취기준",content:"평가요소·학습 내용",lessons:"차시",method:"방법",assessment_method:"평가방법",alignment:"수업·평가 연계",cross_curricular:"범교과 편성",note:"비고",name:"평가명",task:"수행 과제",element:"평가요소",ratio:"반영비율",points:"배점",rubric:"채점 기준",detail:"세부 계획",score_policy:"점수 처리",notes:"유의사항"} as Record<string,string>)[f]??f;
export function correctionTargets(scope:SubmissionScope,content:unknown){
 const raw=scope==="lesson"?content:content&&typeof content==="object"&&"items" in content?content.items:null;
 if(!Array.isArray(raw))return [];
 const rows=raw.flatMap((r:unknown)=>{
  if(!r||typeof r!=="object"||!("id" in r)||typeof r.id!=="string")return [];
  const parsed=z.uuid().safeParse(r.id);if(!parsed.success)return [];
  const name=scope==="lesson"&&"title" in r?r.title:"name" in r?r.name:"";
  return [{id:parsed.data,label:typeof name==="string"&&name.trim()?name:"이름 미입력",row:r}];
 });
 return rows.filter(r=>rows.filter(x=>x.id.toLowerCase()===r.id.toLowerCase()).length===1);
}
export function latestCorrections(detail:SubmissionDetail){
 return [...detail.events].reverse().find(e=>e.status==="changes_requested")?.comments??[];
}
export function validCorrectionDraft(scope:SubmissionScope,content:unknown,rows:CorrectionInput[]){
 const ids=new Set(correctionTargets(scope,content).map(t=>t.id.toLowerCase()));
 return correctionInputsSchema.safeParse(rows).success&&rows.every(r=>ids.has(r.target_id.toLowerCase())&&correctionFields(scope).includes(r.field));
}
