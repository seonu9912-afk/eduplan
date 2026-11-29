"use client";
import {useMemo,useState} from "react";
import {Disclosure} from "@/components/ui/disclosure";
import {Button} from "@/components/ui/button";
import {courseStandardTrace} from "@/lib/course-standard-trace";
import type {TeachingDocument} from "@/lib/teaching";
import type {TeachingWeek} from "@/lib/teaching-calendar-grid";
import type {Row} from "@/lib/models";
import "./course-standard-trace.css";
const labels={linked:"준비·실시 연결",unlinked:"수업·평가 직접 연결 확인",lesson_only:"수업에만 등록",assessment_only:"평가에만 등록",review:"원본·기간 확인 필요"};
export function CourseStandardTrace({doc,standards,weeks,terms,onOpenLesson,onOpenAssessment}:{doc:TeachingDocument;standards:Row<"achievement_standards">[];weeks:TeachingWeek[];terms:{number:number;start_date:string;end_date:string}[];onOpenLesson:(id:string)=>void;onOpenAssessment:(id:string,semester:number)=>void}){
 const trace=useMemo(()=>courseStandardTrace(doc,standards,weeks,terms),[doc,standards,weeks,terms]);
 const [term,setTerm]=useState("all"),[filter,setFilter]=useState("all"),[query,setQuery]=useState("");
 const scoped=trace.filter(r=>term==="all"||String(r.semester??"unknown")===term);
 const rows=scoped.filter(r=>(filter==="all"||r.state===filter)&&(!query.trim()||[r.standard?.code,r.standard?.content,r.standard?.curriculum_version,r.standard?.subject,r.id].filter(Boolean).join(" ").toLowerCase().includes(query.trim().toLowerCase())));
 return <Disclosure compact className="course-standard-trace no-print" label={"성취기준별 수업·평가 연계 · "+trace.length+"개 학기별 기준"}>
 <p className="muted-small">현재 교과 계획에 실제 등록된 성취기준만 학기별로 집계합니다. 같은 코드라도 등록 ID가 다르면 별도로 표시하며, 국가 교육과정 전체의 이수 여부나 평가 타당성을 판단하지 않습니다. 준비·실시 직접 연결만 연결 현황으로 집계하고 피드백은 별도 표시합니다.</p>
 <div className="course-standard-filters"><label>학기<select value={term} onChange={e=>setTerm(e.target.value)}><option value="all">전체</option>{[...new Set(trace.map(r=>r.semester))].sort((a,b)=>(a??99)-(b??99)).map(s=><option key={s??"unknown"} value={String(s??"unknown")}>{s===null?"학기 확인 필요":s+"학기"}</option>)}</select></label><label>연계 상태<select value={filter} onChange={e=>setFilter(e.target.value)}><option value="all">전체</option>{Object.entries(labels).map(([key,label])=><option key={key} value={key}>{label} ({scoped.filter(r=>r.state===key).length})</option>)}</select></label><label>성취기준 검색<input value={query} onChange={e=>setQuery(e.target.value)} placeholder="코드·본문·교육과정·과목"/></label></div>
 <div className="course-standard-summary">{Object.entries(labels).map(([key,label])=><button type="button" key={key} aria-pressed={filter===key} onClick={()=>setFilter(filter===key?"all":key)}><span>{label}</span><strong>{scoped.filter(r=>r.state===key).length}개</strong></button>)}</div>
 {rows.map(row=><Disclosure compact key={JSON.stringify([row.id,row.semester])} label={<>{row.semester??"학기 확인 필요"}{row.semester!==null?"학기":""} · <strong>{row.standard?.code??"등록 원본 확인 필요"}</strong> <small>{row.standard?.curriculum_version??""} · {labels[row.state as keyof typeof labels]}</small></>}>
 <p>{row.standard?.content??"성취기준 등록 원본을 조회할 수 없습니다."}</p>
 {row.standard&&<p className="muted-small">{[row.standard.school_type,row.standard.subject,row.standard.grade_band,row.standard.source].filter(Boolean).join(" · ")}</p>}
 <h4>교수학습계획 · {row.lessons.length}건</h4>
 {!row.lessons.length&&<p className="muted-small">해당 학기의 연결된 수업 없음</p>}
 {row.lessons.map(({unit,aligned})=><div className="course-standard-entry" key={unit.id}><div><strong>{unit.title||"단원명 미입력"}</strong><small>{unit.start||"날짜 미입력"}{unit.end?" ~ "+unit.end:""} · {aligned?"현재 주차 일치":"주차 범위 확인 필요"}</small></div><Button type="button" size="sm" variant="outline" onClick={()=>onOpenLesson(unit.id)}>수업 열기</Button></div>)}
 <h4>평가계획 · {row.assessments.length}건</h4>
 {!row.assessments.length&&<p className="muted-small">해당 학기의 등록 평가과제 없음</p>}
 {row.assessments.map((a,i)=><article className="course-standard-assessment" key={a.item.id+":"+i}><div className="course-standard-entry"><div><strong>{a.item.name||"평가명 미입력"}</strong><small>{a.item.type}{!a.declared?" · 과제 성취기준 연결 확인 필요":""}</small></div>{row.semester!==null&&<Button type="button" size="sm" variant="outline" onClick={()=>onOpenAssessment(a.item.id,row.semester!)}>평가 열기</Button>}</div>
 <p>직접 연결: {a.learningLinks.length?a.learningLinks.map(l=>l.link.phase+" · "+(l.unit.title||l.unit.period||"수업명 미입력")).join(" / "):"없음"}{a.reviewLinks.length?" · 확인 필요 연결 "+a.reviewLinks.length+"건":""}</p>
 <p>채점 요소: {a.criteria.map(r=>r.element||"요소명 미입력").join(" / ")||"연결 없음"}</p>
 <p>교과 작성 성취수준: {a.levels.map(l=>l.label||"수준명 미입력").join(" / ")||"작성 없음"}</p>
 </article>)}
 </Disclosure>)}
 {!rows.length&&<p className="muted-small">선택 조건에 해당하는 등록 기준이 없습니다.</p>}
 </Disclosure>;
}
