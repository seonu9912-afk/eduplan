"use client";
import { confirmDialog } from "@/components/ui/feedback-dialog";
import {useState} from "react";
import {Button} from "@/components/ui/button";
import {Disclosure} from "@/components/ui/disclosure";
import {prepareFinalSubmissionExport} from "@/app/final-submission-export-actions";
import {saveDownload} from "./report-format-editor";
import {TeachingReportView} from "./teaching-print";
import {teachingPrintHtml} from "@/lib/teaching-print-html";

type Prepared=Extract<Awaited<ReturnType<typeof prepareFinalSubmissionExport>>,{ok:true}>["data"];

export function FinalSubmissionExport({workspace,yearId,year,term,grade,scope,selection}:{selection?:{subject:string;entries:{id:string;version:number}[]};workspace:string;yearId:string;year:number;term:number;grade:string;scope:string}){
 const [busy,setBusy]=useState<"prepare"|"download"|null>(null),[error,setError]=useState(""),[prepared,setPrepared]=useState<Prepared|null>(null),[section,setSection]=useState(0);
 const prepare=async()=>{
  if(busy)return;
  setBusy("prepare");setError("");setPrepared(null);setSection(0);
  try{
   const r=await prepareFinalSubmissionExport({workspace,yearId,year,term,grade,selection,scope:scope==="all"?"all":scope==="lesson"?"lesson":"assessment"});
   if(!r.ok){setError(r.error);return;}
   setPrepared(r.data);
   if(!r.data.included.length)setError("출력 가능한 검토 완료 자료가 없습니다. 확인 목록을 참고하세요.");
  }catch{setError("최신 취합 자료를 준비하지 못했습니다. 다시 시도해 주세요.");}finally{setBusy(null);}
 };
 const download=async()=>{
  if(busy||!prepared?.included.length)return;
  const partial=prepared.issues.length>0||prepared.warnings.length>0;
  if(!(await confirmDialog("미리 본 "+(partial?"부분 취합본":"취합본")+" "+prepared.included.length+"건을 내려받을까요? 확인/누락 "+prepared.issues.length+"건, 참고사항 "+prepared.warnings.length+"건이 문서 앞부분에 표시됩니다.")))return;
  setBusy("download");setError("");
  try{
   const {exportTeachingHwpx}=await import("@/lib/teaching-hwpx");
   const bytes=await exportTeachingHwpx(prepared.report);
   saveDownload(new Blob([new Uint8Array(bytes)],{type:"application/hwp+zip"}),prepared.filename);
  }catch{setError("한글 문서 생성 또는 다운로드를 완료하지 못했습니다.");}finally{setBusy(null);}
 };
 const print=async ()=>{
  if(busy||!prepared?.included.length)return;
  const partial=prepared.issues.length>0||prepared.warnings.length>0;
  if(!(await confirmDialog((partial?"부분 취합본":"취합본")+" "+prepared.included.length+"건을 인쇄할까요? 누락·참고사항이 문서 앞부분에 포함됩니다.")))return;
  setError("");
  let popup:Window|null=null;
  try{
   popup=window.open("","_blank");
   if(!popup){setError("인쇄 창을 열 수 없습니다. 팝업 차단을 해제한 뒤 다시 시도하세요.");return;}
   popup.opener=null;
   const doc=popup.document;
   doc.open();
   doc.write(teachingPrintHtml(prepared.report));
   doc.close();
   const printWindow=popup;
   const printButton=doc.getElementById("print-report");
   if(!printButton)throw Error("인쇄 버튼 없음");
   printButton.addEventListener("click",()=>{printWindow.focus();printWindow.print();});
   popup.focus();
  }catch{popup?.close();setError("인쇄 문서를 열지 못했습니다. 다시 시도해 주세요.");}
 };
 const active=prepared?.report.sections[section];
 return <section className="panel">
  <h3>검토 완료 자료 취합</h3>
  <p className="muted-small">{year}학년도 {term}학기 · {grade==="all"?"전체 학년":grade+"학년"} · {scope==="all"?"교수학습 및 평가":scope==="lesson"?"교수학습":"평가계획"}</p>
  <p className="muted-small">{selection?selection.subject+" 선택본 "+selection.entries.length+"건의 버전과 검토 상태를 서버에서 다시 확인합니다.":"현재 학년·제출 범위를 기준으로 서버에서 다시 선별합니다. 검색어와 상태 필터는 출력 범위에 적용되지 않습니다."}</p>
  <div className="teaching-actions">
   <Button type="button" disabled={!!busy||!!selection&&!selection.entries.length} onClick={()=>void prepare()}>{busy==="prepare"?"최신 자료 확인 중…":prepared?"최신 자료 다시 확인":"취합 자료 미리보기"}</Button>
   {prepared&&<Button type="button" variant="outline" disabled={!!busy||!prepared.included.length} onClick={()=>void download()}>{busy==="download"?"HWPX 만드는 중…":"미리 본 자료 HWPX 다운로드"}</Button>}
   {prepared&&<Button type="button" variant="outline" disabled={!!busy||!prepared.included.length} onClick={print}>통합 인쇄 / PDF 저장</Button>}
  </div>
  {error&&<p role="alert">{error}</p>}
  {prepared&&<>
   <p role="status"><strong>{prepared.issues.length||prepared.warnings.length?"부분 취합본":"검토 완료 자료 취합본"}</strong> · 포함 {prepared.included.length}건 · 확인/누락 {prepared.issues.length}건 · 참고사항 {prepared.warnings.length}건</p>
   <p className="muted-small">준비 시각: {new Date(prepared.preparedAt).toLocaleString("ko-KR",{timeZone:"Asia/Seoul"})} · 미리보기와 다운로드는 동일한 준비 자료를 사용합니다. 이후 제출이나 학교 기준이 변경되었다면 최신 자료를 다시 확인하세요.</p>
   <Disclosure compact label="포함 문서 · 목차">{prepared.included.map(r=><div key={r.id} className="teaching-actions"><Button type="button" variant="outline" size="sm" onClick={()=>setSection(r.firstSection-1)}>구역 {r.firstSection}{r.lastSection!==r.firstSection?"–"+r.lastSection:""} 이동</Button><span>{r.label} · v{r.version}</span></div>)}{!prepared.included.length&&<p>포함 문서 없음</p>}</Disclosure>
   <Disclosure compact label="확인·누락 및 출력 참고사항">{prepared.issues.map((r,i)=><p key={"issue"+i}>{r.label} · {r.reason}</p>)}{prepared.warnings.map((r,i)=><p key={"warning"+i}>{r.label} · {r.reason}</p>)}{!prepared.issues.length&&!prepared.warnings.length&&<p>확인된 항목 없음</p>}</Disclosure>
   {active&&<Disclosure compact label="취합 문서 미리보기" open>
    <div className="teaching-actions">
     <label>문서 구역 <select aria-label="취합 문서 구역" value={section} onChange={e=>setSection(Number(e.target.value))}>{prepared.report.sections.map((s,i)=><option key={i} value={i}>{i===0?"1 · 표지":(i+1)+" · "+s.title} ({s.orientation==="landscape"?"가로":"세로"})</option>)}</select></label>
     <Button type="button" variant="outline" size="sm" disabled={section===0} onClick={()=>setSection(n=>Math.max(0,n-1))}>이전</Button>
     <Button type="button" variant="outline" size="sm" disabled={section>=prepared.report.sections.length-1} onClick={()=>setSection(n=>Math.min(prepared.report.sections.length-1,n+1))}>다음</Button>
    </div>
    <p className="muted-small">{section+1} / {prepared.report.sections.length} 구역 · 표 내용 미리보기이며 한글의 실제 페이지 나눔과 다를 수 있습니다.</p>
    <div className="table-scroll"><TeachingReportView preview report={{...prepared.report,sections:[active]}}/></div>
   </Disclosure>}
  </>}
 </section>;
}
