import {describe,expect,it} from "vitest";
import {emptyEducationRequirements,emptyRequirementScope,importLegacyCrossCurricular,schoolEducationRequirementsSchema,type EducationRequirement,type EducationRule,type SchoolEducationRequirements} from "../../src/lib/school-education-requirements";
import {schoolCrossCurricularSchema} from "../../src/lib/school-cross-curricular";
const id=()=>crypto.randomUUID();
const rule=(title:string,metric:EducationRule["metric"],period:EducationRule["period"]["kind"]="academic_year",scope=emptyRequirementScope()):EducationRule=>({id:id(),title,strength:"unconfirmed",source_ids:[],scope,period:{kind:period,start:null,end:null,description:period==="specific_window"?"5월 넷째 주":""},metric,original_text:"",interpretation_note:""});
const requirement=(name:string,rules:EducationRule[]):EducationRequirement=>({id:id(),name,active:true,tags:[],description:"",sources:[],rules,legacy_topic_id:null});
const quantity=(unit:"lesson"|"hour"|"minute"|"occurrence",amount:number):EducationRule["metric"]=>({kind:"quantity",unit,comparison:"at_least",amount});
const catalog=(requirements:EducationRequirement[]):SchoolEducationRequirements=>({...emptyEducationRequirements(2026),requirements});
describe("open school education requirement catalogue",()=>{
 it("represents new freely named education requirements and multiple independent metrics",()=>{
  const r=requirement("새로운 인식개선교육",[rule("연간 교육 시간",quantity("hour",1)),rule("학기별 실시 횟수",quantity("occurrence",1),"semester")]);
  r.tags=["학교 자체 분류"];
  expect(schoolEducationRequirementsSchema.parse(catalog([r])).requirements[0]).toEqual(r);
 });
 it("retains separate school level, minimum grade count, class scope, cohort and calendar windows",()=>{
  const health=rule("보건교육",quantity("lesson",17),"academic_year",{...emptyRequirementScope(),school_levels:["중학교"],grades:[1,2,3],counting_unit:"grade",minimum_grade_count:1});
  const cohort=rule("정보교과",quantity("hour",68),"cohort",{...emptyRequirementScope(),entry_years:[2025],counting_unit:"student"});
  const week=rule("통일교육주간",{kind:"operation",description:"해당 기간 교육 운영"},"specific_window");
  const cls=rule("학급별 교육",quantity("lesson",11),"academic_year",{...emptyRequirementScope(),counting_unit:"class"});
  expect(schoolEducationRequirementsSchema.safeParse(catalog([requirement("예시",[health,cohort,week,cls])])).success).toBe(true);
  expect(schoolEducationRequirementsSchema.safeParse(catalog([requirement("잘못된 범위",[{...health,scope:{...health.scope,minimum_grade_count:4}}])])).success).toBe(false);
 });
 it("supports original text and independent sources without inventing legal authority",()=>{
  const r=requirement("예시",[rule("학교 운영 기준",{kind:"manual",description:"담당자 확인"})]);
  const source={id:id(),kind:"local_guidance" as const,title:"학교 제공 지침",citation:"해당 연도 확인 필요",original_text:"원문 보존",url:"",effective_from:null,effective_until:null,verified_on:null};
  r.sources=[source];r.rules[0].source_ids=[source.id];
  expect(schoolEducationRequirementsSchema.parse(catalog([r])).requirements[0].sources[0].original_text).toBe("원문 보존");
  r.rules[0].source_ids=[id()];
  expect(schoolEducationRequirementsSchema.safeParse(catalog([r])).success).toBe(false);
 });
 it("models nested and overlapping rules without automatically recognizing duplicate credit",()=>{
  const total=rule("전체 교육",quantity("lesson",10)),sub=rule("세부 교육",quantity("lesson",2));
  const value=catalog([requirement("복합 교육",[total,sub])]);
  value.relations=[{id:id(),from_rule_id:sub.id,to_rule_id:total.id,kind:"included_in",recognition:"unconfirmed",evidence:""}];
  expect(schoolEducationRequirementsSchema.safeParse(value).success).toBe(true);
  value.relations[0].recognition="allowed";
  expect(schoolEducationRequirementsSchema.safeParse(value).success).toBe(false);
  value.relations[0].evidence="담당자가 확인한 근거";
  expect(schoolEducationRequirementsSchema.safeParse(value).success).toBe(true);
  value.relations.push({id:id(),from_rule_id:total.id,to_rule_id:sub.id,kind:"included_in",recognition:"unconfirmed",evidence:""});
  expect(schoolEducationRequirementsSchema.safeParse(value).success).toBe(false);
 });
 it("rejects unknown relation endpoints, invalid dates and duplicate IDs",()=>{
  const r=requirement("교육",[rule("특정 기간",{kind:"operation",description:"운영"},"specific_window")]);
  const v=catalog([r]);v.relations=[{id:id(),from_rule_id:r.rules[0].id,to_rule_id:id(),kind:"possible_overlap",recognition:"unconfirmed",evidence:""}];
  expect(schoolEducationRequirementsSchema.safeParse(v).success).toBe(false);
  v.relations=[];r.rules[0].period={kind:"specific_window",start:"2026-12-02",end:"2026-12-01",description:""};
  expect(schoolEducationRequirementsSchema.safeParse(v).success).toBe(false);
  r.rules[0].period={kind:"academic_year",start:null,end:null,description:""};v.requirements.push({...r});
  expect(schoolEducationRequirementsSchema.safeParse(v).success).toBe(false);
 });
 it("imports legacy targets without modifying the original or labelling them verified legal duties",()=>{
  const topic=id();const legacy=schoolCrossCurricularSchema.parse({schema_version:1,counting_note:"학교 집계 유의사항",topics:[{id:topic,name:"기존 주제",active:false,source_note:"기존 출처 설명",targets:[{grade:1,minimum_hours:2},{grade:2,minimum_hours:0},{grade:3,minimum_hours:null}]}]});
  const original=structuredClone(legacy);const migrated=importLegacyCrossCurricular(legacy,2026,id);
  expect(legacy).toEqual(original);expect(migrated.counting_note).toBe(legacy.counting_note);
  const r=migrated.requirements[0];expect(r.id).toBe(topic);expect(r.legacy_topic_id).toBe(topic);expect(r.active).toBe(false);
  expect(r.rules.map(x=>x.strength)).toEqual(["unconfirmed","unconfirmed","unconfirmed"]);
  expect(r.rules[0].metric).toEqual(quantity("lesson",2));expect(r.rules[1].metric).toEqual({kind:"manual",description:"기존 학교 목표 0차시"});expect(r.rules[2].metric).toEqual({kind:"manual",description:"기존 학교 목표 미설정"});
 });
});
