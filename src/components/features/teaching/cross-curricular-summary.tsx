"use client";
import {useMemo,useState} from "react";
import {Disclosure} from "@/components/ui/disclosure";
import {Button} from "@/components/ui/button";
import type {Context} from "@/lib/models";
import type {SchoolCrossCurricular} from "@/lib/school-cross-curricular";
import {aggregateCrossCurricular,type AggregateCourse} from "@/lib/cross-curricular-aggregate";
import {teachingDocumentSchema} from "@/lib/teaching";
import {linkedTeachingCalendar} from "@/lib/teaching-calendar-context";
import {curriculumTeachingTargets} from "@/lib/teaching-targets";
import "./cross-curricular-summary.css";
export function CrossCurricularSummary({context:c,settings,version,onOpenCourse,onRefresh}:{context:Context;settings:SchoolCrossCurricular|null;version:number;onOpenCourse:(id:string)=>void;onRefresh:()=>void}){
 const [grade,setGrade]=useState("all"),[topic,setTopic]=useState("all"),[classId,setClassId]=useState("all"),[subject,setSubject]=useState("all"),[status,setStatus]=useState("all");
 const targets=useMemo(()=>curriculumTeachingTargets(c),[c]);
 const result=useMemo(()=>{
  const data=c.teaching;
  const courses:AggregateCourse[]=(data?.courses??[]).filter(p=>p.academic_year_id===c.year?.id&&p.workspace_id===c.workspace.id&&p.visibility==="workspace"&&!p.archived).map(p=>{
   const parsed=teachingDocumentSchema.safeParse(data?.plans.find(x=>x.course_id===p.id)?.document);
   const calendar=linkedTeachingCalendar(c,p.semester,p.grade);
   return {...p,classIds:(data?.classes??[]).filter(l=>l.course_id===p.id).map(l=>l.class_id),document:parsed.success?parsed.data:null,weeks:calendar.weeks,calendarIssue:calendar.issue};
  });
  return aggregateCrossCurricular(settings,c.classes,courses,c.semesters,targets);
 },[c,settings,targets]);
 const inScope=(r:{grade:number;topicId:string})=>(grade==="all"||String(r.grade)===grade)&&(topic==="all"||r.topicId===topic);
 const gradeRows=result.gradeRows.filter(inScope);
 const classRows=result.topicRows.filter(r=>inScope(r)&&(classId==="all"||r.classId===classId));
 const entries=result.entries.filter(r=>inScope(r)&&(classId==="all"||r.classId===classId)&&(subject==="all"||JSON.stringify([r.subjectId,r.subjectName])===subject)&&(status==="all"||r.status===status));
 const subjects=[...new Map(result.entries.map(e=>[JSON.stringify([e.subjectId,e.subjectName]),e.subjectName])).entries()];
 const topics=[...new Map([...(settings?.topics??[]).map(t=>[t.id,t.name] as const),...result.entries.map(e=>[e.topicId,e.topicName] as const)]).entries()];
 const show=(n:number|null)=>n===null?"미설정":n.toLocaleString("ko-KR",{maximumFractionDigits:6});
 const clsName=(id:string|null)=>{const x=c.classes.find(x=>x.id===id);return x?x.grade+"-"+x.class_number:"학급 확인 필요";};
 const statusLabel={confirmed:"수업계획 확정",draft:"작성·검토 중",review:"집계 보류"};
 const grouped=new Map<string,{grade:number;classId:string|null;subjectName:string;topicName:string;confirmed:number;draft:number;review:number;pending:number}>();
 for(const e of entries){const k=JSON.stringify([e.grade,e.classId,e.subjectId,e.subjectName,e.topicId]);const g=grouped.get(k)??{grade:e.grade,classId:e.classId,subjectName:e.subjectName,topicName:e.topicName,confirmed:0,draft:0,review:0,pending:0};g[e.status]+=e.allocation.hours??0;if(e.status==="review")g.pending++;grouped.set(k,g);}
 return <section className="panel cross-curricular-summary"><div className="section-title"><div><h2>범교과 편성 현황</h2><p className="muted-small">저장된 학교 공유 계획 {result.sharedCourseCount}건 · 기준 {version||"미설정"} 버전</p></div><Button type="button" variant="outline" size="sm" onClick={onRefresh}>계획 새로고침</Button></div>
 <p className="muted-small">저장된 학교 공유 계획의 연간 편성 차시입니다. 개인·보관 계획 제외, 학급별 집계. 확정/작성 중을 구분하되 실제 실시 및 공식 인정 시수가 아닙니다. 확정 시간표의 실현 가능성 및 전체 교육과정 충족 여부는 보장하지 않습니다.</p>
 {!settings&&<p role="status">학교 운영 기준이 미설정입니다. 기존 연결은 확인 대상으로만 표시합니다.</p>}
 {!!result.invalidPlans.length&&<p role="alert">원본 확인이 필요한 공유 계획 {result.invalidPlans.length}건 · 합계 미포함</p>}
 {!!result.unlinkedCourses.length&&<p role="status">학급 미연결 공유 계획 {result.unlinkedCourses.length}건 · 학급 합계 미포함</p>}
 <p className="muted-small">교육과정 작성 대상 참고: {targets.length?"학급·학기·교과 기준 공유 계획 미등록/중복/원본 확인 "+result.missingCoverage.length+"건 (선택 과목·그룹 배정은 별도 확인)":"편성 대상 원본 확인 필요"}</p>
 <div className="cross-curricular-filters"><label>학년<select value={grade} onChange={e=>{setGrade(e.target.value);setClassId("all");}}><option value="all">전체</option>{c.grades.map(g=><option key={g} value={g}>{g}학년</option>)}</select></label><label>주제<select value={topic} onChange={e=>setTopic(e.target.value)}><option value="all">전체</option>{topics.map(([id,name])=><option key={id} value={id}>{name}</option>)}</select></label></div>
 <h3>학년별 연간 편성 범위</h3><div className="table-scroll"><table className="teaching-grid"><thead><tr>{["학년","주제","목표","학급별 편성 범위","목표 미만 학급","확인 필요 학급"].map(s=><th key={s}>{s}</th>)}</tr></thead><tbody>{gradeRows.map(r=><tr key={r.topicId+":"+r.grade}><td>{r.grade}학년</td><td>{r.topicName}</td><td>{show(r.target)}</td><td>{show(r.min)}{r.min!==r.max?" ~ "+show(r.max):""}</td><td>{r.target===null?"—":r.belowTarget+"/"+r.classCount}</td><td>{r.reviewClasses}</td></tr>)}</tbody></table></div>
 {!gradeRows.length&&<p className="muted-small">현재 조건의 활성 주제와 학급이 없습니다.</p>}
 <h3>학급별 편성 현황</h3><label>학급<select value={classId} onChange={e=>setClassId(e.target.value)}><option value="all">전체</option>{c.classes.filter(x=>grade==="all"||String(x.grade)===grade).map(x=><option key={x.id} value={x.id}>{clsName(x.id)}</option>)}</select></label>
 <div className="table-scroll"><table className="teaching-grid"><thead><tr>{["학급","주제","목표","확정 계획","작성 중","편성 합계","목표 대비 부족","보류 건수"].map(s=><th key={s}>{s}</th>)}</tr></thead><tbody>{classRows.map(r=><tr key={r.topicId+":"+r.classId}><td>{clsName(r.classId)}</td><td>{r.topicName}</td><td>{show(r.target)}</td><td>{show(r.confirmed)}</td><td>{show(r.draft)}</td><td>{show(r.planned)}</td><td>{show(r.remaining)}</td><td>{r.pendingCount}{r.unresolved?" · 미확인 연결":""}{r.coverageIssues?" · 계획 범위 확인":""}</td></tr>)}</tbody></table></div>
 <p className="muted-small">편성 합계 0은 현재 집계 가능한 입력이 없다는 뜻이며 미편성 확정이 아닙니다. 목표 대비 부족은 현재 확인 가능한 편성의 차이입니다.</p>
 <Disclosure compact label="교과별 편성 내역 및 집계 보류 근거"><div className="cross-curricular-filters"><label>교과<select value={subject} onChange={e=>setSubject(e.target.value)}><option value="all">전체</option>{subjects.map(([id,name])=><option key={id} value={id}>{name}</option>)}</select></label><label>계획 상태<select value={status} onChange={e=>setStatus(e.target.value)}><option value="all">전체</option>{Object.entries(statusLabel).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label></div>
 <div className="table-scroll"><table className="teaching-grid"><thead><tr>{["학급","교과","주제","확정 계획","작성 중","보류 입력 차시","보류 건수"].map(x=><th key={x}>{x}</th>)}</tr></thead><tbody>{[...grouped.entries()].map(([k,g])=><tr key={k}><td>{g.classId?clsName(g.classId):g.grade+"학년 학급 미연결"}</td><td>{g.subjectName}</td><td>{g.topicName}</td><td>{show(g.confirmed)}</td><td>{show(g.draft)}</td><td>{show(g.review)}</td><td>{g.pending}</td></tr>)}</tbody></table></div>
 {entries.map((e,i)=><article className="cross-curricular-detail" key={e.courseId+":"+e.unitId+":"+e.topicId+":"+e.classId+":"+i}><strong>{e.grade}학년 · {clsName(e.classId)} · {e.subjectName} · {e.topicName}</strong><p>{e.start||"날짜 미정"} ~ {e.end||e.start} · {e.unitTitle||"단원명 미입력"} · {e.allocation.hours===null?"차시 미정":show(e.allocation.hours)+"차시"} · {statusLabel[e.status]}</p>{e.problems.length>0&&<p className="muted-small">{e.problems.join(" · ")}</p>}{e.allocation.note&&<p>{e.allocation.note}</p>}<Button type="button" size="sm" variant="outline" onClick={()=>onOpenCourse(e.courseId)}>수업계획 확인</Button></article>)}
 {!entries.length&&<p>조건에 해당하는 편성 내역이 없습니다.</p>}
 {result.missingCoverage.length>0&&<Disclosure compact label="학급별 공유 계획 범위 확인">{result.missingCoverage.filter(r=>(grade==="all"||String(r.grade)===grade)&&(classId==="all"||classId===r.classId)).map((r,i)=><p key={i}>{clsName(r.classId)} · {r.semester}학기 · {r.subjectName} · {r.reason}</p>)}</Disclosure>}
 {[...result.invalidPlans,...result.unlinkedCourses].filter(r=>grade==="all"||String(r.grade)===grade).map((p,i)=><p key={p.id+":"+i}>{p.grade}학년 {p.subject} · {p.reason} <Button type="button" size="sm" variant="outline" onClick={()=>onOpenCourse(p.id)}>계획 확인</Button></p>)}
 </Disclosure></section>;
}
