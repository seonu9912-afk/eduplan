"use client";
import {useEffect,useState} from "react";
import {Disclosure} from "@/components/ui/disclosure";
import {Button} from "@/components/ui/button";
import {readTeachingSubmission} from "@/app/teaching-actions";
import {submissionStatusLabels,type SubmissionDetail,type TeachingSubmission} from "@/lib/teaching-submissions";
import {earlierSubmissions,compareSubmissions,diffValue} from "@/lib/submission-diff";
import "./submission-diff.css";
const labels={added:"추가",removed:"삭제",modified:"수정",reordered:"순서 변경"} as const;
const time=(s:string)=>new Date(s).toLocaleString("ko-KR",{timeZone:"Asia/Seoul"});
export function SubmissionDiff({detail,row,records}:{detail:SubmissionDetail;row:TeachingSubmission;records:TeachingSubmission[]}){
 const previous=earlierSubmissions(records,row);
 const [selected,setSelected]=useState(previous[0]?.id??"");
 const [response,setResponse]=useState<{key:string;detail?:SubmissionDetail;error?:string}|null>(null),[retry,setRetry]=useState(0),[group,setGroup]=useState("all"),[page,setPage]=useState(0),[enabled,setEnabled]=useState(false);
 const base=previous.find(r=>r.id===selected)??previous[0];
 const baseId=base?.id;
 const requestKey=baseId+":"+retry;
 const loaded=response?.key===requestKey?response.detail:null;
 const error=response?.key===requestKey?response.error:"";
 const busy=enabled&&!!baseId&&response?.key!==requestKey;
 useEffect(()=>{
  if(!enabled||!baseId)return;
  let active=true;
  readTeachingSubmission(baseId).then(r=>{if(active)setResponse(r.ok?{key:requestKey,detail:r.data}:{key:requestKey,error:r.error});}).catch(()=>{if(active)setResponse({key:requestKey,error:"이전 제출본을 불러오지 못했습니다."});});
  return()=>{active=false;};
 },[baseId,enabled,requestKey]);
 const result=loaded&&base&&loaded.id===base.id?compareSubmissions(loaded,detail,base,row):null;
 if(!previous.length)return <p className="muted-small">동일 범위의 이전 제출본이 없습니다.</p>;
 const changes=result?.kind==="ready"?result.changes:[];
 const groups=[...new Set(changes.map(c=>c.group))];
 const visible=changes.filter(c=>group==="all"||c.group===group);
 const size=20,last=Math.max(0,Math.ceil(visible.length/size)-1),current=Math.min(page,last);
 return <Disclosure compact label="이전 제출본과 변경 사항 비교">
 <p className="muted-small">같은 교과 계획·제출 범위의 저장된 제출본을 비교합니다. 현재 편집 중인 초안이나 다른 제출 범위는 불러오지 않습니다. 문장 의미나 수정 요청 반영 여부를 자동 판단하지 않습니다.</p>
 <label>비교할 이전 제출본<select value={base?.id??""} onChange={e=>{setSelected(e.target.value);setResponse(null);setGroup("all");setPage(0);}}>{previous.map(r=><option key={r.id} value={r.id}>v{r.version} · {time(r.submitted_at)} · {submissionStatusLabels[r.status]}</option>)}</select></label>
 {base&&<p className="muted-small">v{base.version} ({submissionStatusLabels[base.status]}) → v{row.version} ({submissionStatusLabels[row.status]})</p>}
 {base?.review_note&&<div className="submission-diff-note"><strong>이전 제출본 검토 의견</strong><p>{base.review_note}</p></div>}
 {!enabled?<Button type="button" size="sm" variant="outline" onClick={()=>setEnabled(true)}>변경 사항 비교</Button>:busy?<p role="status">이전 제출본을 불러오는 중…</p>:error?<><p role="alert">{error}</p><Button type="button" size="sm" variant="outline" onClick={()=>setRetry(n=>n+1)}>다시 시도</Button></>:result?.kind==="error"?<p role="alert">비교할 제출본의 범위 또는 저장 형식을 확인할 수 없습니다.</p>:result?.kind==="ready"?<>
 <p>변경 항목 {changes.length}개 · {Object.entries(labels).map(([k,v])=>v+" "+changes.filter(c=>c.kind===k).length+"개").join(" · ")}</p>
 {!changes.length?<p>비교한 저장 항목에 차이가 없습니다. 다른 범위나 현재 참조 자료의 변경까지 없다는 뜻은 아닙니다.</p>:<>
 <label>비교 범위<select value={group} onChange={e=>{setGroup(e.target.value);setPage(0);}}><option value="all">전체</option>{groups.map(g=><option key={g}>{g}</option>)}</select></label>
 {visible.slice(current*size,(current+1)*size).map((change,i)=><article className="submission-diff-entry" key={change.group+":"+change.path.join("/") + ":"+i}><div><strong>{labels[change.kind]} · {change.path.join(" › ")}</strong><small>{change.group}</small></div><div className="submission-diff-pair"><section><h4>이전 제출본</h4><div>{diffValue(change.before)}</div></section><section><h4>현재 제출본</h4><div>{diffValue(change.after)}</div></section></div></article>)}
 {visible.length>size&&<div className="submission-diff-pages"><Button size="sm" variant="outline" disabled={!current} onClick={()=>setPage(current-1)}>이전</Button><span>{current+1} / {last+1}</span><Button size="sm" variant="outline" disabled={current>=last} onClick={()=>setPage(current+1)}>다음</Button></div>}
 </>}
 <p className="muted-small">고유 ID가 없는 성취수준·서술형 목록은 목록 전체를 비교합니다. 평가 규정은 제출 시 보존된 버전 번호만 비교하며, 성취기준 ID가 동일해도 원문 자체가 변경됐는지는 이 화면에서 확인할 수 없습니다.</p>
 </>:null}
 </Disclosure>;
}
