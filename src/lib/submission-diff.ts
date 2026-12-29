import type {SubmissionDetail,TeachingSubmission} from "./teaching-submissions";
import {emptyTeachingDocument,teachingDocumentSchema} from "./teaching";

export function earlierSubmissions(records:readonly TeachingSubmission[],row:TeachingSubmission){
 // The server already orders submitted_at DESC, id DESC. Preserve its tie break.
 const matching=records.filter(r=>r.course_id===row.course_id&&r.scope===row.scope);
 const index=matching.findIndex(r=>r.id===row.id);
 return index<0?[]:matching.slice(index+1);
}
type Kind="added"|"removed"|"modified"|"reordered";
export type SubmissionChange={group:string;path:string[];kind:Kind;before:unknown;after:unknown};
const object=(x:unknown):x is Record<string,unknown>=>x!==null&&typeof x==="object"&&!Array.isArray(x);
export const diffLabels:Record<string,string>={
 units:"주차별 수업",items:"평가과제",id:"고유 ID",topic_id:"주제 ID",key:"항목 키",period:"기간",month:"월",week:"주",day:"일",start:"시작일",end:"종료일",title:"제목·단원명",name:"이름",content:"학습 내용·평가요소",standard_ids:"연결 성취기준 ID",standard_id:"성취기준 ID",lessons:"차시",method:"방법",assessment_method:"평가방법",alignment:"수업·평가 연계 주안점",note:"비고",notes:"유의사항",kind:"유형",assessment_links:"평가 연계",assessment_id:"평가과제 ID",phase:"연계 단계",stage_id:"진행 단계 ID",cross_curricular:"범교과 편성",topic_name:"주제명",hours:"편성 차시",type:"평가 유형",task:"수행 과제",evidence:"평가 증거",stages:"진행 단계",element:"평가·채점 요소",count:"횟수",ratio:"반영비율",points:"배점",score_policy:"점수 처리 방침",response_points:"서답형 배점",response_points_mode:"서답형 배점 방식",written_points:"서·논술형 배점",written_points_mode:"서·논술형 배점 방식",rubric:"채점 요소",levels:"수준별 채점 기준",label:"수준·항목명",description:"진술문",detail:"세부 내용",unit_content:"관련 단원",methods:"수업 방법",competencies:"역량",standard_levels:"성취기준별 성취수준",semester_levels:"학기 단위 성취수준",score_bands:"성취도 구간",purpose:"평가 목적",direction:"평가 방향",policy:"평가 방침",absence_policy:"미응시 처리",ai_policy:"AI 활용 방침",additional:"추가 사항",mode:"평가 방식",status:"계획 상태",semester:"학기",grade:"학년",class_number:"학급 번호",classes:"연결 학급",subject_name:"교과명",teacher_name:"담당 교사명",submitted_subject_id:"등록 과목 ID",submitted_visibility:"공유 범위",weekly_hours:"주당 차시",format:"교과 저장 양식",teaching_format_version:"학교 양식 버전",teaching_format_source:"양식 적용 범위",teaching_format_snapshot:"적용 출력 양식",assessment_rule_version:"학교 평가 규정 버전",assessment_policy_version:"평가 방침 버전",assessment_policy_snapshot:"공통 평가 방침",cross_curricular_version:"범교과 운영 기준 버전",cross_curricular_snapshot:"범교과 운영 기준",counting_note:"공통 집계 기준",topics:"범교과 주제",active:"사용 여부",source_note:"근거",targets:"학년별 목표",minimum_hours:"목표 차시",origin:"성취수준 출처",source_sha256:"자료 해시",original_description:"참고 원문",original_label:"원래 수준명",pdf_pages:"PDF 쪽",page_offset:"페이지 오프셋",version:"양식 규격 버전",schema_version:"자료 규격 버전",lesson_columns:"교수학습 열",sections:"평가 문서 항목",width:"열 너비",enabled:"표시 여부",lesson_title:"교수학습 문서 제목",assessment_title:"평가 문서 제목",lesson_orientation:"교수학습 용지 방향",assessment_orientation:"평가 용지 방향",footer:"하단 문구",basic_mode:"기본점수 방식",basic_points:"기본점수",basic_note:"기본점수 근거",absence_note:"미응시 처리",non_submission_note:"미제출 처리"
};
export function diffLabel(key:string){return diffLabels[key]??key;}
function canonical(x:unknown):unknown{
 if(Array.isArray(x))return x.map(canonical);
 if(object(x))return Object.fromEntries(Object.keys(x).sort().map(k=>[k,canonical(x[k])]));
 return x;
}
const equal=(a:unknown,b:unknown)=>JSON.stringify(canonical(a))===JSON.stringify(canonical(b));
const keyed:Record<string,string>={units:"id",items:"id",stages:"id",rubric:"id",levels:"id",cross_curricular:"topic_id",classes:"id",topics:"id",targets:"grade",lesson_columns:"key",sections:"key"};
function rowName(x:Record<string,unknown>,field:string,id:string){
 const name=x.title??x.name??x.element??x.label??x.topic_name??(field==="classes"?String(x.grade)+"-"+String(x.class_number):field==="targets"?String(x.grade)+"학년":undefined);
 return typeof name==="string"&&name.trim()?name:diffLabel(field)+" ("+id+")";
}
function keyedMap(values:unknown[],key:string){
 const map=new Map<string,Record<string,unknown>>();
 for(const v of values){
  if(!object(v)||!(typeof v[key]==="string"||typeof v[key]==="number"))return null;
  const id=String(v[key]);if(!id||map.has(id))return null;map.set(id,v);
 }
 return map;
}
function collect(group:string,path:string[],before:unknown,after:unknown,changes:SubmissionChange[],field:string){
 if(equal(before,after))return;
 const push=(kind:Kind,b:unknown,a:unknown,p=path)=>changes.push({group,path:p,kind,before:b,after:a});
 if(before===undefined||after===undefined){push(before===undefined?"added":"removed",before,after);return;}
 if(Array.isArray(before)&&Array.isArray(after)){
  const key=keyed[field];
  if(key){
   const b=keyedMap(before,key),a=keyedMap(after,key);
   if(b&&a){
    for(const [id,v] of b)if(!a.has(id))push("removed",v,undefined,[...path,rowName(v,field,id)]);
    for(const [id,v] of a){
     const old=b.get(id),p=[...path,rowName(v,field,id)];
     if(!old)push("added",undefined,v,p);else collect(group,p,old,v,changes,"");
    }
    const oldCommon=[...b.keys()].filter(id=>a.has(id)),newCommon=[...a.keys()].filter(id=>b.has(id));
    if(!equal(oldCommon,newCommon))push("reordered",oldCommon.map(id=>rowName(b.get(id)!,field,id)),newCommon.map(id=>rowName(a.get(id)!,field,id)),[...path,"기존 항목 순서"]);
    return;
   }
  }
  // No stable identity (including duplicate keys): compare the whole array.
  // Do not falsely align narrative rows by index or by similar wording.
  push("modified",before,after);return;
 }
 if(object(before)&&object(after)){
  for(const k of new Set([...Object.keys(before),...Object.keys(after)]))collect(group,[...path,diffLabel(k)],before[k],after[k],changes,k);
  return;
 }
 push("modified",before,after);
}
function parseContent(d:SubmissionDetail){
 const lesson=d.scope==="lesson",term=lesson?d.course.semester:Number(d.scope.slice(-1));
 if(![0,1,2].includes(term))return false;
 const parsed=teachingDocumentSchema.safeParse({...emptyTeachingDocument(term),...(d.report!=null?{report:d.report}:{}),...(lesson?{units:d.content}:{evaluations:[d.content]})});
 return parsed.success&&(lesson||parsed.data.evaluations[0].semester===term);
}
type Metadata=Pick<TeachingSubmission,"id"|"course_id"|"scope"|"submitted_subject_id"|"submitted_visibility">;
export function compareSubmissions(before:SubmissionDetail,after:SubmissionDetail,oldRow:Metadata,newRow:Metadata){
 if(before.id!==oldRow.id||after.id!==newRow.id||before.id===after.id||oldRow.course_id!==newRow.course_id||before.scope!==after.scope||before.scope!==oldRow.scope||after.scope!==newRow.scope||!parseContent(before)||!parseContent(after))return {kind:"error" as const};
 const changes:SubmissionChange[]=[];
 const compare=(group:string,field:string,b:unknown,a:unknown)=>collect(group,[diffLabel(field)],b,a,changes,field);
 compare("제출 내용",after.scope==="lesson"?"units":"평가계획",before.content,after.content);
 compare("제출 범위","제출 당시 수업 설정",before.course,after.course);
 compare("제출 범위","submitted_subject_id",oldRow.submitted_subject_id,newRow.submitted_subject_id);
 compare("제출 범위","submitted_visibility",oldRow.submitted_visibility,newRow.submitted_visibility);
 compare("저장 양식","교과 보고서 설정",before.report,after.report);
 const schoolFields=after.scope==="lesson"?["cross_curricular_version","cross_curricular_snapshot"] as const:["assessment_rule_version","assessment_policy_version","assessment_policy_snapshot"] as const;
 for(const field of schoolFields)compare("학교 공통 기준",field,before[field],after[field]);
 for(const field of ["teaching_format_version","teaching_format_source","teaching_format_snapshot"] as const)compare("학교 공통 기준",field,before[field],after[field]);
 return {kind:"ready" as const,changes};
}
export function diffValue(value:unknown,depth=0):string{
 if(value===undefined)return "기록 없음";
 if(value===null)return "미설정(null)";
 if(value==="")return "빈 입력";
 if(typeof value==="boolean")return value?"예":"아니요";
 if(Array.isArray(value))return value.length?value.map((v,i)=>Array.isArray(v)||object(v)?String(i+1)+". "+diffValue(v,depth+1):diffValue(v,depth+1)).join("\n"):"빈 목록";
 if(object(value))return Object.entries(value).map(([k,v])=>diffLabel(k)+": "+diffValue(v,depth+1)).join("\n");
 return String(value);
}
