"use client";
import { confirmDialog } from "@/components/ui/feedback-dialog";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/common";
import { emptySchoolAssessmentPolicy, schoolAssessmentPolicySchema, schoolPolicyFields, schoolPolicySections, type SchoolAssessmentPolicy } from "@/lib/school-assessment-policy";
import { readSchoolAssessmentPolicy, listSchoolAssessmentPolicyVersions, saveSchoolAssessmentPolicy } from "@/app/school-assessment-policy-actions";
import "./school-assessment-rules-panel.css";

type Snapshot = { version: number; policy: SchoolAssessmentPolicy | null; updated_at: string | null };
type HistoryRow = { version: number; updated_at: string; updated_by: string };
const dateLabel = (value: string) => new Date(value).toLocaleString("ko-KR", { timeZone: "Asia/Seoul", dateStyle: "medium", timeStyle: "short" });
function Summary({ policy }: { policy: SchoolAssessmentPolicy }) {
  const sections=schoolPolicySections(policy);
  return <div className="assessment-rule-history-detail">
    {sections.length===0&&<p className="muted-small">작성된 공통 평가 방침이 없습니다.</p>}
    {sections.map(section=><div key={section.key}><h4>{section.label}</h4><p>{section.text}</p></div>)}
  </div>;
}

export function SchoolAssessmentPolicyPanel({workspace,yearId,year,onDirtyChange,onSavingChange}:{workspace:string;yearId:string;year:number;onDirtyChange:(dirty:boolean)=>void;onSavingChange:(saving:boolean)=>void}) {
  const [snapshot,setSnapshot] = useState<Snapshot | null>(null);
  const [draft,setDraft] = useState<SchoolAssessmentPolicy>(emptySchoolAssessmentPolicy);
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
  const mounted = useRef(false);
  useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
  const baseline = snapshot?.policy ?? emptySchoolAssessmentPolicy();
  const dirty = !!snapshot && JSON.stringify(draft) !== JSON.stringify(baseline);

  useEffect(() => {
    let active = true;
    Promise.all([readSchoolAssessmentPolicy(workspace,yearId),listSchoolAssessmentPolicyVersions(workspace,yearId)]).then(([current,versions])=>{
      if (!active) return;
      if (current.ok) { setSnapshot(current.data); setDraft(current.data.policy ?? emptySchoolAssessmentPolicy()); setError(""); }
      else { setSnapshot(null); setError(current.error); }
      if (versions.ok) { setHistory(versions.data); setHistoryError(""); }
      else setHistoryError(versions.error);
      setLoading(false);
    }).catch(()=>{ if(active){setError("공통 평가 방침을 불러오지 못했습니다.");setLoading(false);} });
    return ()=>{active=false;};
  },[workspace,yearId,reload]);

  useEffect(()=>{
    if (!previousVersion) return;
    let active=true;
    readSchoolAssessmentPolicy(workspace,yearId,Number(previousVersion)).then(result=>{
      if(!active)return;
      if(result.ok)setPrevious(result.data);else setPreviousError(result.error);
      setPending(false);
    }).catch(()=>{if(active){setPreviousError("이전 방침을 불러오지 못했습니다.");setPending(false);}});
    return ()=>{active=false;};
  },[workspace,yearId,previousVersion]);

  function change(next: SchoolAssessmentPolicy) {
    setDraft(next); setMessage(""); setError("");
    onDirtyChange(JSON.stringify(next)!==JSON.stringify(baseline));
  }
  async function retry() {
    if(dirty && !(await confirmDialog("입력 중인 방침을 버리고 최신 방침을 불러올까요?")))return;
    onDirtyChange(false); setLoading(true); setSnapshot(null); setError("");setMessage("");
    setPrevious(null);setPreviousVersion("");setPreviousError("");setPending(false);
    setReload(n=>n+1);
  }
  async function save() {
    if(!snapshot || saving)return;
    const parsed=schoolAssessmentPolicySchema.safeParse(draft);
    if(!parsed.success){setError(parsed.error.issues[0]?.message??"설정값을 확인하세요.");return;}
    setSaving(true);onSavingChange(true);setError("");setMessage("");
    try {
      const result=await saveSchoolAssessmentPolicy(workspace,yearId,snapshot.version,parsed.data);
      if(!mounted.current)return;
      if(!result.ok){setError(result.error);return;}
      const [current,versions]=await Promise.all([readSchoolAssessmentPolicy(workspace,yearId),listSchoolAssessmentPolicyVersions(workspace,yearId)]);
      if(!mounted.current)return;
      if(current.ok){
        setSnapshot(current.data);setDraft(current.data.policy??emptySchoolAssessmentPolicy());onDirtyChange(false);
        setMessage(current.data.version===result.data?"공통 평가 방침을 저장했습니다.":"저장 후 다른 변경이 확인되어 최신 방침을 표시합니다.");
      } else {
        setSnapshot({version:result.data,policy:parsed.data,updated_at:null});setDraft(parsed.data);onDirtyChange(false);
        setMessage("저장했습니다. 최신 방침과 저장 시각을 다시 확인하려면 새로고침하세요.");setError(current.error);
      }
      if(versions.ok){setHistory(versions.data);setHistoryError("");}else setHistoryError(versions.error);
    }catch{if(mounted.current)setError("저장 결과를 확인하지 못했습니다. 입력을 유지했으니 최신 방침을 확인해 주세요.");}
    finally{if(mounted.current){setSaving(false);onSavingChange(false);}}
  }
  if(loading)return <p role="status">공통 평가 방침을 불러오는 중…</p>;
  if(!snapshot)return <section className="panel"><Notice message={error} error/><Button type="button" variant="outline" onClick={retry}>다시 불러오기</Button></section>;
  return <section className="assessment-rules-panel">
    <div className="section-title assessment-rules-heading"><div><h2>공통 평가 방침</h2><p className="muted-small">{year}학년도 · {snapshot.version? "버전 "+snapshot.version:"미설정"}{snapshot.updated_at?" · "+dateLabel(snapshot.updated_at):""}</p></div><Button type="button" variant="outline" size="sm" onClick={retry} disabled={saving}>최신 방침 불러오기</Button></div>
    <p className="muted-small">학교 전체에 공통 적용할 서술형 방침만 작성합니다. 교과별 내용은 각 교과에서 별도로 작성하며, 기존 계획은 덮어쓰지 않습니다. 공란은 설정하지 않은 항목입니다. 교과 담당자는 작성 화면에서 이 방침을 조회할 수 있습니다. 현재 작성본 인쇄·HWPX에 반영되며, 제출 당시 방침 버전과 문구는 제출본에 보존됩니다.</p>
    <form className="form-stack" onSubmit={event=>{event.preventDefault();void save();}}>
      <fieldset disabled={saving} className="assessment-rules-fields">
        {schoolPolicyFields.map(field=><section className="panel assessment-rule-section" key={field.key}>
          <label htmlFor={"common-policy-"+field.key}><strong>{field.label}</strong><span className="muted-small">선택 입력 · 학교 공통 문구만 작성</span></label>
          <textarea id={"common-policy-"+field.key} rows={field.key==="policy"||field.key==="absence_policy"?7:4} maxLength={15000} value={draft[field.key]} onChange={event=>change({...draft,[field.key]:event.target.value})} placeholder="학교 공통 방침 입력"/>
          <p className="muted-small">{draft[field.key].length.toLocaleString("ko-KR")} / 15,000자</p>
        </section>)}
      </fieldset>
      <Notice message={error} error/><Notice message={message}/>
      <div className="assessment-rule-save"><span className="muted-small">{dirty?"저장되지 않은 변경 있음":"저장된 방침과 동일"}</span><Button type="submit" disabled={saving||!dirty}>{saving?"저장 중…":"공통 평가 방침 저장"}</Button></div>
    </form>
    <section className="panel assessment-rule-section">
      <h3>변경 이력</h3>
      <Notice message={historyError} error/>
      {history.length===0&&!historyError&&<p className="muted-small">저장된 변경 이력이 없습니다.</p>}
      {history.length>0&&<label>저장 버전 조회<select value={previousVersion} onChange={e=>{setPrevious(null);setPreviousError("");setPreviousVersion(e.target.value);setPending(!!e.target.value);}}><option value="">버전 선택</option>{history.map(row=><option key={row.version} value={row.version}>버전 {row.version} · {dateLabel(row.updated_at)}</option>)}</select></label>}
      {pending&&<p role="status">이전 방침을 불러오는 중…</p>}
      <Notice message={previousError} error/>
      {previous?.policy&&<div><p className="muted-small">버전 {previous.version} · 조회 전용</p><Summary policy={previous.policy}/></div>}
    </section>
  </section>;
}
