"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { confirmDialog } from "@/components/ui/feedback-dialog";
import { Notice } from "@/components/common";
import { emptySchoolTeachingFormat, schoolTeachingFormatSchema, type SchoolTeachingFormat } from "@/lib/school-teaching-format";
import { readSchoolTeachingFormat, listSchoolTeachingFormatVersions, saveSchoolTeachingFormat } from "@/app/school-teaching-format-actions";
import { ReportFormatFields } from "./report-format-editor";
import { defaultReportFormat } from "@/lib/teaching-format";
import type { Context } from "@/lib/models";
import { TeachingTemplateCatalogPanel } from "./teaching-template-catalog-panel";
import "./school-assessment-rules-panel.css";

type Snapshot = { version: number; settings: SchoolTeachingFormat | null; updated_at: string | null };
type HistoryRow = { version: number; updated_at: string; updated_by: string };
const dateLabel = (value: string) => new Date(value).toLocaleString("ko-KR", { timeZone: "Asia/Seoul", dateStyle: "medium", timeStyle: "short" });
function Summary({ settings }: {settings:SchoolTeachingFormat}) {
  const f=settings.format;
  if(!f)return <p className="muted-small">공통 양식 사용 안 함</p>;
  return <div className="assessment-rule-history-detail">
    <h4>{f.name}</h4>
    <p>{f.lesson_title} · {f.lesson_orientation==="landscape"?"가로":"세로"}</p>
    <p>{f.assessment_title} · {f.assessment_orientation==="landscape"?"가로":"세로"}</p>
    <p>수업표 열: {f.lesson_columns.filter(c=>c.enabled).map(c=>c.label).join(" / ")}</p>
    <p>평가계획 항목: {f.sections.filter(s=>s.enabled).map(s=>s.title).join(" / ")}</p>
    <ReportFormatFields format={f} editable={false} onChange={()=>{}}/>
  </div>;
}

export function SchoolTeachingFormatPanel({context,workspace,yearId,year,years,onDirtyChange,onSavingChange}:{context:Context;workspace:string;yearId:string;year:number;years:{id:string;year:number}[];onDirtyChange:(dirty:boolean)=>void;onSavingChange:(saving:boolean)=>void}) {
  const [snapshot,setSnapshot] = useState<Snapshot | null>(null);
  const [draft,setDraft] = useState<SchoolTeachingFormat>(emptySchoolTeachingFormat);
  const [history,setHistory] = useState<HistoryRow[]>([]);
  const [historyError,setHistoryError] = useState("");
  const [previous,setPrevious] = useState<Snapshot | null>(null);
  const [previousError,setPreviousError] = useState("");
  const [previousVersion,setPreviousVersion] = useState("");
  const [loading,setLoading] = useState(true);
  const [pending,setPending] = useState(false);
  const [error,setError] = useState("");
  const [message,setMessage] = useState("");
  const [reload,setReload] = useState(0);
  const [saving,setSaving] = useState(false);
  const [catalogDirty,setCatalogDirty]=useState(false);
  const [catalogSaving,setCatalogSaving]=useState(false);
  const mounted = useRef(false);
  useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
  const baseline = snapshot?.settings ?? emptySchoolTeachingFormat();
  const dirty = !!snapshot && JSON.stringify(draft) !== JSON.stringify(baseline);
  const catalogDirtyChange=useCallback((v:boolean)=>setCatalogDirty(v),[]);
  const catalogSavingChange=useCallback((v:boolean)=>setCatalogSaving(v),[]);
  useEffect(()=>{onDirtyChange(dirty||catalogDirty);},[dirty,catalogDirty,onDirtyChange]);
  useEffect(()=>{onSavingChange(saving||catalogSaving);},[saving,catalogSaving,onSavingChange]);

  useEffect(() => {
    let active = true;
    Promise.all([readSchoolTeachingFormat(workspace,yearId),listSchoolTeachingFormatVersions(workspace,yearId)]).then(([current,versions])=>{
      if (!active) return;
      if (current.ok) { setSnapshot(current.data); setDraft(current.data.settings ?? emptySchoolTeachingFormat()); setError(""); }
      else { setSnapshot(null); setError(current.error); }
      if (versions.ok) { setHistory(versions.data); setHistoryError(""); }
      else setHistoryError(versions.error);
      setLoading(false);
    }).catch(()=>{ if(active){setError("공통 작성·출력 양식을 불러오지 못했습니다.");setLoading(false);} });
    return ()=>{active=false;};
  },[workspace,yearId,reload]);

  useEffect(()=>{
    if (!previousVersion) return;
    let active=true;
    readSchoolTeachingFormat(workspace,yearId,Number(previousVersion)).then(result=>{
      if(!active)return;
      if(result.ok)setPrevious(result.data);else setPreviousError(result.error);
      setPending(false);
    }).catch(()=>{if(active){setPreviousError("이전 양식을 불러오지 못했습니다.");setPending(false);}});
    return ()=>{active=false;};
  },[workspace,yearId,previousVersion]);

  function change(next: SchoolTeachingFormat) {
    setDraft(next); setMessage(""); setError("");

  }
  async function retry() {
    if((dirty||catalogDirty) && !(await confirmDialog("입력 중인 양식을 버리고 최신 양식을 불러올까요?")))return;
    setCatalogDirty(false); setLoading(true); setSnapshot(null); setError("");setMessage("");
    setPrevious(null);setPreviousVersion("");setPreviousError("");setPending(false);
    setReload(n=>n+1);
  }
  async function save() {
    if(!snapshot || saving)return;
    const parsed=schoolTeachingFormatSchema.safeParse(draft);
    if(!parsed.success){setError(parsed.error.issues[0]?.message??"양식 설정값을 확인하세요.");return;}
    setSaving(true);setError("");setMessage("");
    try {
      const result=await saveSchoolTeachingFormat(workspace,yearId,snapshot.version,parsed.data);
      if(!mounted.current)return;
      if(!result.ok){setError(result.error);return;}
      const [current,versions]=await Promise.all([readSchoolTeachingFormat(workspace,yearId),listSchoolTeachingFormatVersions(workspace,yearId)]);
      if(!mounted.current)return;
      if(current.ok){
        setSnapshot(current.data);setDraft(current.data.settings??emptySchoolTeachingFormat());
        setMessage(current.data.version===result.data?"공통 작성·출력 양식을 저장했습니다.":"저장 후 다른 변경이 확인되어 최신 양식을 표시합니다.");
      } else {
        setSnapshot({version:result.data,settings:parsed.data,updated_at:null});setDraft(parsed.data);
        setMessage("저장했습니다. 최신 양식과 저장 시각을 다시 확인하려면 새로고침하세요.");setError(current.error);
      }
      if(versions.ok){setHistory(versions.data);setHistoryError("");}else setHistoryError(versions.error);
    }catch{if(mounted.current)setError("저장 결과를 확인하지 못했습니다. 입력을 유지했으니 최신 양식을 확인해 주세요.");}
    finally{if(mounted.current){setSaving(false);}}
  }
  if(loading)return <p role="status">공통 작성·출력 양식을 불러오는 중…</p>;
  if(!snapshot)return <section className="panel"><Notice message={error} error/><Button type="button" variant="outline" onClick={retry}>다시 불러오기</Button></section>;
  return <section className="assessment-rules-panel">
    <div className="section-title assessment-rules-heading"><div><h2>공통 작성·출력 양식</h2><p className="muted-small">{year}학년도 · {snapshot.version? "버전 "+snapshot.version:"미설정"}{snapshot.updated_at?" · "+dateLabel(snapshot.updated_at):""}</p></div><Button type="button" variant="outline" size="sm" onClick={retry} disabled={saving||catalogSaving}>최신 양식 불러오기</Button></div>
    <p className="muted-small">학교 공통 양식은 교과별 계획 내용과 별도로 관리합니다. 공통 양식을 사용하지 않으면 기존 교과별 양식을 유지합니다. 일반 교사 작성 화면에 공통 양식의 표시 항목을 반영합니다. 현재 작성본의 미리보기·인쇄·HWPX에도 학교 공통 양식을 적용합니다. 제출 시점에 실제 적용한 양식은 제출본에 보존됩니다.</p>
    <TeachingTemplateCatalogPanel context={context} key={workspace+":"+yearId+":"+reload} workspace={workspace} yearId={yearId} year={year} years={years} format={draft.format??defaultReportFormat()} onDirtyChange={catalogDirtyChange} onSavingChange={catalogSavingChange}/>
    <form className="form-stack" onSubmit={event=>{event.preventDefault();void save();}}>
      <fieldset disabled={saving} className="assessment-rules-fields">
        <section className="panel assessment-rule-section">
          <label className="assessment-rule-check"><input type="checkbox" checked={draft.format!==null} onChange={async event=>{
            const checked=event.target.checked;
            if(!checked&& !(await confirmDialog({title:"학교 공통 양식 사용을 해제할까요?",description:"이전 양식은 변경 이력에 보존됩니다.",confirmLabel:"해제",tone:"destructive"})))return;
            change({...draft,format:checked?snapshot.settings?.format??defaultReportFormat():null});
          }}/> 학교 공통 양식 사용</label>
          <p className="muted-small">{draft.format?"학교 공통 양식을 설정합니다.":"기존 교과별 양식을 유지합니다."}</p>
        </section>
        {draft.format&&<section className="panel assessment-rule-section"><ReportFormatFields format={draft.format} editable={!saving} school onChange={format=>change({...draft,format})}/></section>}
      </fieldset>
      <Notice message={error} error/><Notice message={message}/>
      <div className="assessment-rule-save"><span className="muted-small">{dirty?"저장되지 않은 변경 있음":"저장된 양식과 동일"}</span><Button type="submit" loading={saving} disabled={catalogSaving||!dirty}>공통 작성·출력 양식 저장</Button></div>
    </form>
    <section className="panel assessment-rule-section">
      <h3>변경 이력</h3>
      <Notice message={historyError} error/>
      {history.length===0&&!historyError&&<p className="muted-small">저장된 변경 이력이 없습니다.</p>}
      {history.length>0&&<label>저장 버전 조회<select value={previousVersion} onChange={e=>{setPrevious(null);setPreviousError("");setPreviousVersion(e.target.value);setPending(!!e.target.value);}}><option value="">버전 선택</option>{history.map(row=><option key={row.version} value={row.version}>버전 {row.version} · {dateLabel(row.updated_at)}</option>)}</select></label>}
      {pending&&<p role="status">이전 양식을 불러오는 중…</p>}
      <Notice message={previousError} error/>
      {previous?.settings&&<div><p className="muted-small">버전 {previous.version} · 조회 전용</p><Summary settings={previous.settings}/></div>}
    </section>
  </section>;
}
