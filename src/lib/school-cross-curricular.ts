import {z} from "zod";
export const crossCurricularTargetSchema=z.object({grade:z.number().int().min(1).max(12),minimum_hours:z.number().finite().min(0).max(10000).nullable()}).strict();
export const crossCurricularTopicSchema=z.object({id:z.uuid(),name:z.string().min(1).max(160).refine(s=>!!s.trim(),"주제명을 입력하세요."),active:z.boolean(),source_note:z.string().max(2000),targets:z.array(crossCurricularTargetSchema).max(12)}).strict().refine(t=>new Set(t.targets.map(g=>g.grade)).size===t.targets.length,"학년별 목표가 중복되었습니다.");
export const schoolCrossCurricularSchema=z.object({schema_version:z.literal(1),counting_note:z.string().max(3000),topics:z.array(crossCurricularTopicSchema).max(100)}).strict().refine(s=>new Set(s.topics.map(t=>t.id.toLowerCase())).size===s.topics.length&&new Set(s.topics.map(t=>t.name.trim().toLowerCase())).size===s.topics.length,"주제 ID 또는 이름이 중복되었습니다.");
export type SchoolCrossCurricular=z.infer<typeof schoolCrossCurricularSchema>;
export type CrossCurricularTopic=z.infer<typeof crossCurricularTopicSchema>;
export const emptySchoolCrossCurricular=():SchoolCrossCurricular=>({schema_version:1,counting_note:"",topics:[]});
export const newCrossCurricularTopic=():CrossCurricularTopic=>({id:crypto.randomUUID(),name:"",active:true,source_note:"",targets:[]});
export function annualTarget(topic:CrossCurricularTopic,grade:number):number|null{
 return topic.targets.find(t=>t.grade===grade)?.minimum_hours??null;
}
