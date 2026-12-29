import {z} from "zod";

export const schoolAssessmentFieldLimit=8;
export const schoolAssessmentValueLimit=2000;
export const schoolAssessmentFixedLabels=["평가 유형","평가명","실시 예정 시기","배점","반영 비율","세부 작성"] as const;
const normalize=(name:string)=>name.normalize("NFKC").trim().replace(/\s+/g,"").toLowerCase();
const fixed=new Set([...schoolAssessmentFixedLabels,"평가명칭","평가 시기","평가 예정 시기","영역 배점","평가 유형","반영비율"].map(normalize));

export const schoolAssessmentFieldsSchema=z.array(z.object({
  id:z.uuid(),name:z.string().trim().min(1,"추가 항목 이름을 입력하세요.").max(60),
}).strict()).max(schoolAssessmentFieldLimit).superRefine((fields,ctx)=>{
  const labels=new Set<string>();
  const ids=new Set<string>();
  fields.forEach(({id,name},i)=>{
    const key=normalize(name);
    if(fixed.has(key)||labels.has(key))ctx.addIssue({code:"custom",path:[i,"name"],message:"고정 항목이나 다른 추가 항목과 이름이 겹칩니다."});
    if(ids.has(id.toLowerCase()))ctx.addIssue({code:"custom",path:[i,"id"],message:"추가 항목 ID가 중복됩니다."});
    labels.add(key);ids.add(id.toLowerCase());
  });
});

export const schoolAssessmentValuesSchema=z.record(z.uuid(),z.string().max(schoolAssessmentValueLimit))
  .refine(o=>Object.keys(o).length<=schoolAssessmentFieldLimit,"학교 추가 항목 수가 너무 많습니다.");
export type SchoolAssessmentField=z.infer<typeof schoolAssessmentFieldsSchema>[number];

export function setSchoolAssessmentValue(input:Record<string,string>|undefined,id:string,value:string){
  const values={...input};
  if(value)values[id]=value;else delete values[id];
  return Object.keys(values).length?values:undefined;
}
