"use client";
import {useState} from "react";
import {Button} from "@/components/ui/button";
import {Disclosure} from "@/components/ui/disclosure";
import {prepareFinalSubmissionExport} from "@/app/final-submission-export-actions";
import {saveDownload} from "./report-format-editor";
export function FinalSubmissionExport({workspace,yearId,year,term,grade,scope}:{workspace:string;yearId:string;year:number;term:number;grade:string;scope:string}){
 const [busy,setBusy]=useState(false),[error,setError]=useState(""),[summary,setSummary]=useState<{included:{id:string;version:number;label:string}[];issues:{label:string;reason:string}[];warnings:{label:string;reason:string}[]}|null>(null);
 const prepare=async()=>{
  if(busy)return;
  setBusy(true);setError("");setSummary(null);
  try{
   const r=await prepareFinalSubmissionExport({workspace,yearId,year,term,grade,scope:scope==="all"?"all":scope==="lesson"?"lesson":"assessment"});
   if(!r.ok){setError(r.error);return;}
   setSummary(r.data);
   if(!r.data.included.length){setError("출력 가능한 검토 완료 자료가 없습니다. 확인 목록을 참고하세요.");return;}
   if(!window.confirm("검토 완료 자료 "+r.data.included.length+"건 · 확인/누락 "+r.data.issues.length+"건을 "+(r.data.issues.length||r.data.warnings.length?"부분 취합본":"취합본")+"으로 내려받을까요?"))return;
   const {exportTeachingHwpx}=await import("@/lib/teaching-hwpx");
   const bytes=await exportTeachingHwpx(r.data.report);
   saveDownload(new Blob([new Uint8Array(bytes)],{type:"application/hwp+zip"}),r.data.filename);
  }catch{setError("한글 문서 생성 또는 다운로드를 완료하지 못했습니다.");}finally{setBusy(false);}
 };
 return <section className="panel"><h3>검토 완료 자료 취합</h3><p className="muted-small">{year}학년도 {term}학기 · {grade==="all"?"전체 학년":grade+"학년"} · {scope==="all"?"교수학습 및 평가":scope==="lesson"?"교수학습":"평가계획"}</p><p className="muted-small">현재 학년·제출 범위를 기준으로 서버에서 다시 선별합니다. 화면의 검색어 및 상태 필터는 출력 범위에 적용하지 않습니다. 확인 또는 누락 자료는 표지에 명시하며, 제출 당시 양식과 방침을 사용합니다.</p><Button type="button" disabled={busy} onClick={()=>void prepare()}>{busy?"최신 자료 확인 중…":"검토 완료 자료 한글(HWPX) 취합"}</Button>{error&&<p role="alert">{error}</p>}{summary&&<><p>포함 {summary.included.length}건 · 확인/누락 {summary.issues.length}건</p><Disclosure compact label="포함 문서">{summary.included.map(r=><p key={r.id}>{r.label} · v{r.version}</p>)}</Disclosure><Disclosure compact label="확인·누락 및 출력 참고사항">{[...summary.issues,...summary.warnings].map((r,i)=><p key={i}>{r.label} · {r.reason}</p>)}</Disclosure></>}</section>;
}
