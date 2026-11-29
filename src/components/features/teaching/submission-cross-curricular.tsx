"use client";
import {useEffect,useState} from "react";
import {Disclosure} from "@/components/ui/disclosure";
import {Button} from "@/components/ui/button";
import {readSchoolCrossCurricular} from "@/app/school-cross-curricular-actions";
import type {SubmissionDetail} from "@/lib/teaching-submissions";
import type {SchoolCrossCurricular} from "@/lib/school-cross-curricular";
import {submissionCrossCurricular,crossCurricularChanges} from "@/lib/submission-cross-curricular";
export function SubmissionCrossCurricular({detail,workspace,yearId}:{detail:SubmissionDetail;workspace:string;yearId:string}){
 const historic=submissionCrossCurricular(detail);
 const [current,setCurrent]=useState<{version:number;settings:SchoolCrossCurricular|null}|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState("");
 useEffect(()=>{setCurrent(null);setError("");},[detail.id]);
 if(historic.kind==="not_applicable")return null;
 if(historic.kind==="error")return <p role="alert">제출 당시 범교과 자료의 저장 형식을 확인할 수 없습니다.</p>;
 const compare=async()=>{setBusy(true);setError("");setCurrent(null);try{const r=await readSchoolCrossCurricular(workspace,yearId);if(r.ok)setCurrent(r.data);else setError(r.error);}catch{setError("현재 운영 기준을 불러오지 못했습니다.");}finally{setBusy(false);}};
 const differences=historic.version!==null&&current?crossCurricularChanges(historic.settings,current.settings,historic.entries.map(e=>e.allocation.topic_id),detail.course.grade):[];
 const label=historic.version===null?"기존 제출본 · 기준 기록 없음":historic.version===0?"제출 당시 미설정":"제출 당시 기준 v"+historic.version;
 return <Disclosure compact label={"제출 당시 범교과 편성 · "+historic.entries.length+"건"}>
 <p className="muted-small">{label} · 저장된 수업·학급 원본만 표시합니다. 현재 기준을 소급 적용하지 않으며 공식 인정·실시 시수는 아닙니다.</p>
 <p>연결 학급: {historic.classes.map(c=>c.grade+"-"+c.class_number).join(", ")||"저장된 학급 없음"}</p>
 {historic.settings?.counting_note&&<p>당시 집계 유의사항: {historic.settings.counting_note}</p>}
 {historic.entries.map(e=><article className="panel" key={e.key}><strong>{e.topicName} · {e.allocation.hours===null?"차시 미정":e.allocation.hours+"차시"}</strong><p>{e.period||e.start} · {e.unitTitle||"단원명 미입력"}</p>{e.topicName!==e.allocation.topic_name&&<p className="muted-small">작성 시 주제명: {e.allocation.topic_name}</p>}<p className="muted-small">당시 연간 목표: {e.target===null?"미설정":e.target+"차시"} · {e.active===null?"당시 주제 확인 불가":e.active?"사용":"사용 중지"}</p>{e.sourceNote&&<p>{e.sourceNote}</p>}{e.allocation.note&&<p>{e.allocation.note}</p>}</article>)}
 {!historic.entries.length&&<p>제출본에 등록한 범교과 편성 정보가 없습니다.</p>}
 <Button type="button" variant="outline" size="sm" disabled={busy} onClick={()=>void compare()}>현재 운영 기준과 비교</Button>
 {error&&<p role="alert">{error}</p>}
 {current&&<div><p>현재 기준: {current.version?"v"+current.version:"미설정"} · {historic.version===null?"이전 기준 미기록으로 비교 불가":current.version===historic.version?"같은 버전":"제출 이후 기준 버전 변경"}</p>
 {historic.version!==null&&current.version!==historic.version&&<><p className="muted-small">현재 기준과 비교한 참고 정보이며 제출 원본은 변경하지 않습니다.</p>{differences.map(d=><p key={d.id}>{d.name} · {d.changes.join(" / ")}</p>)}{historic.settings?.counting_note!==current.settings?.counting_note&&<p>학교 집계 유의사항 변경</p>}{!differences.length&&<p className="muted-small">등록된 주제의 이름·사용 여부·학년 목표·근거 변경 없음</p>}</>}
 </div>}
 </Disclosure>;
}
