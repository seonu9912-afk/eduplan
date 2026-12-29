"use client";
import { confirmDialog } from "@/components/ui/feedback-dialog";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Plus, RefreshCw, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/common";
import { emptySchoolAssessmentRules, schoolAssessmentRulesSchema, type SchoolAssessmentRules } from "@/lib/school-assessment-rules";
import { readSchoolAssessmentRules, listSchoolAssessmentRuleVersions, saveSchoolAssessmentRules } from "@/app/school-assessment-rules-actions";
import "./school-assessment-rules-panel.css";

type Snapshot = { version: number; rules: SchoolAssessmentRules | null; updated_at: string | null };
type HistoryRow = { version: number; updated_at: string; updated_by: string };
const basisLabels = { each_exam: "개별 정기시험 배점 기준", exam_total: "지필평가 전체 반영 비율 기준", semester_total: "학기말 전체 성적 기준" };
const basicLabels = { unspecified: "별도 공통 기준 없음", allowed: "기본점수 부여 허용", required: "학교 규정에 따라 부여", prohibited: "기본점수 부여 금지" };
const dateLabel = (value: string) => new Date(value).toLocaleString("ko-KR", { timeZone: "Asia/Seoul", dateStyle: "medium", timeStyle: "short" });
function percentValue(value: number | null) { return value === null || !Number.isFinite(value) ? "" : value; }
function percentText(value: number | null) { return value === null ? "미설정" : value + "%"; }
function Summary({ rules }: { rules: SchoolAssessmentRules }) {
  return <div className="assessment-rule-history-detail">
    <p>수행평가 최소 반영 비율: {percentText(rules.performance_minimum)}</p>
    <p>{rules.written_rule?.category==="response"?"서답형":"서·논술형"}: {rules.written_rule ? rules.written_rule.minimum + "% · " + basisLabels[rules.written_rule.basis] : "미설정"}</p>
    {rules.written_rule && <p>수행평가 포함: {rules.written_rule.include_performance ? "예" : "아니요"} · 지필 미실시 예외: {rules.written_rule.exempt_without_exam ? "적용" : "없음"}</p>}
    {rules.achievement_profiles.map(profile => <p key={profile.id}>{profile.name}: {profile.bands.map(b => b.label + " " + b.minimum + "% 이상").join(" / ")}</p>)}
    <p>기본점수: {basicLabels[rules.basic_score_policy]}</p>
    {rules.basic_score_note && <p>{rules.basic_score_note}</p>}
    {rules.additional_note && <p>{rules.additional_note}</p>}
  </div>;
}

export function SchoolAssessmentRulesPanel({workspace,yearId,year,onDirtyChange,onSavingChange,yearControl}:{workspace:string;yearId:string;year:number;yearControl?:ReactNode;onDirtyChange:(dirty:boolean)=>void;onSavingChange:(saving:boolean)=>void}) {
  const [snapshot,setSnapshot] = useState<Snapshot | null>(null);
  const [draft,setDraft] = useState<SchoolAssessmentRules>(emptySchoolAssessmentRules);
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
  const baseline = snapshot?.rules ?? emptySchoolAssessmentRules();
  const dirty = !!snapshot && JSON.stringify(draft) !== JSON.stringify(baseline);

  useEffect(() => {
    let active = true;
    Promise.all([readSchoolAssessmentRules(workspace,yearId),listSchoolAssessmentRuleVersions(workspace,yearId)]).then(([current,versions])=>{
      if (!active) return;
      if (current.ok) { setSnapshot(current.data); setDraft(current.data.rules ?? emptySchoolAssessmentRules()); setError(""); }
      else { setSnapshot(null); setError(current.error); }
      if (versions.ok) { setHistory(versions.data); setHistoryError(""); }
      else setHistoryError(versions.error);
      setLoading(false);
    }).catch(()=>{ if(active){setError("평가 운영 기준을 불러오지 못했습니다.");setLoading(false);} });
    return ()=>{active=false;};
  },[workspace,yearId,reload]);

  useEffect(()=>{
    if (!previousVersion) return;
    let active=true;
    readSchoolAssessmentRules(workspace,yearId,Number(previousVersion)).then(result=>{
      if(!active)return;
      if(result.ok)setPrevious(result.data);else setPreviousError(result.error);
      setPending(false);
    }).catch(()=>{if(active){setPreviousError("이전 기준을 불러오지 못했습니다.");setPending(false);}});
    return ()=>{active=false;};
  },[workspace,yearId,previousVersion]);

  function change(next: SchoolAssessmentRules) {
    setDraft(next); setMessage(""); setError("");
    onDirtyChange(JSON.stringify(next)!==JSON.stringify(baseline));
  }
  async function retry() {
    if(dirty && !(await confirmDialog("입력 중인 기준을 버리고 최신 기준을 불러올까요?")))return;
    onDirtyChange(false); setLoading(true); setSnapshot(null); setError("");setMessage("");
    setPrevious(null);setPreviousVersion("");setPreviousError("");setPending(false);
    setReload(n=>n+1);
  }
  async function save() {
    if(!snapshot || saving)return;
    const parsed=schoolAssessmentRulesSchema.safeParse(draft);
    if(!parsed.success){setError(parsed.error.issues[0]?.message??"설정값을 확인하세요.");return;}
    setSaving(true);onSavingChange(true);setError("");setMessage("");
    try {
      const result=await saveSchoolAssessmentRules(workspace,yearId,snapshot.version,parsed.data);
      if(!mounted.current)return;
      if(!result.ok){setError(result.error);return;}
      const [current,versions]=await Promise.all([readSchoolAssessmentRules(workspace,yearId),listSchoolAssessmentRuleVersions(workspace,yearId)]);
      if(!mounted.current)return;
      if(current.ok){
        setSnapshot(current.data);setDraft(current.data.rules??emptySchoolAssessmentRules());onDirtyChange(false);
        setMessage(current.data.version===result.data?"평가 운영 기준을 저장했습니다.":"저장 후 다른 변경이 확인되어 최신 기준을 표시합니다.");
      } else {
        setSnapshot({version:result.data,rules:parsed.data,updated_at:null});setDraft(parsed.data);onDirtyChange(false);
        setMessage("저장했습니다. 최신 기준과 저장 시각을 다시 확인하려면 새로고침하세요.");setError(current.error);
      }
      if(versions.ok){setHistory(versions.data);setHistoryError("");}else setHistoryError(versions.error);
    }catch{if(mounted.current)setError("저장 결과를 확인하지 못했습니다. 입력을 유지했으니 최신 기준을 확인해 주세요.");}
    finally{if(mounted.current){setSaving(false);onSavingChange(false);}}
  }
  function updateProfile(index:number,profile:SchoolAssessmentRules["achievement_profiles"][number]){
    change({...draft,achievement_profiles:draft.achievement_profiles.map((p,i)=>i===index?profile:p)});
  }
  const yearPicker=yearControl??<span className="assessment-rules-year-label">{year}학년도</span>;
  const header=<header className="assessment-rules-heading">
    <h2>평가 운영 기준</h2>
    <div className="assessment-rules-toolbar">
      <div className="assessment-rules-year">{yearPicker}</div>
      <span className="assessment-rules-status" role="status">{loading?"불러오는 중":!snapshot?"조회 실패":snapshot.version?"버전 "+snapshot.version:"미설정"}</span>
      <Button type="button" variant="outline" size="sm" onClick={retry} disabled={saving||loading} aria-label="최신 평가 운영 기준 새로고침"><RefreshCw size={15} aria-hidden="true"/> 새로고침</Button>
    </div>
    {snapshot?.updated_at&&<p className="muted-small assessment-rules-updated">최근 저장 · {dateLabel(snapshot.updated_at)}</p>}
  </header>;
  if(loading)return <section className="assessment-rules-panel">{header}<p role="status">평가 운영 기준을 불러오는 중…</p></section>;
  if(!snapshot)return <section className="assessment-rules-panel">{header}<Notice message={error} error/></section>;
  const written=draft.written_rule;
  return <section className="assessment-rules-panel">
    {header}
    <p className="muted-small assessment-rules-intro">학교 공통 평가 기준만 설정합니다. 교과별 평가 횟수와 실제 반영 비율은 담당 교사가 결정하며, 미설정 항목은 별도 제한을 두지 않습니다.</p>
    <form className="form-stack" onSubmit={event=>{event.preventDefault();void save();}}>
      <fieldset disabled={saving} className="assessment-rules-fields">
        <section className="panel assessment-rule-section">
          <h3>평가 반영 기준</h3>
          <div className="assessment-rule-row"><label htmlFor="rule-performance">수행평가 최소 반영 비율<span className="muted-small">학기말 전체 성적 기준 · 공란은 미설정</span></label><div className="assessment-rule-percent"><input id="rule-performance" type="number" min="0" max="100" step="any" placeholder="미설정" value={percentValue(draft.performance_minimum)} onChange={e=>change({...draft,performance_minimum:e.target.value===""?null:e.target.valueAsNumber})}/><span>%</span></div></div>
          <label className="assessment-rule-check"><input type="checkbox" checked={written!==null} onChange={e=>change({...draft,written_rule:e.target.checked?{minimum:Number.NaN,basis:"semester_total",include_performance:false,exempt_without_exam:false}:null})}/> 문항 유형별 최소 반영 기준 설정</label>
          {written&&<div className="assessment-rule-nested">
            <label>검증할 문항 유형<select value={written.category??"essay"} onChange={e=>change({...draft,written_rule:{...written,category:e.target.value as "essay"|"response"}})}><option value="essay">서·논술형</option><option value="response">서답형 전체</option></select></label><p className="muted-small">학교 규정의 용어에 맞추어 선택하세요. 두 배점은 서로 대체하지 않습니다.</p>
            <div className="assessment-rule-row"><label htmlFor="rule-written">최소 반영 비율</label><div className="assessment-rule-percent"><input id="rule-written" type="number" min="0" max="100" step="any" required value={percentValue(written.minimum)} onChange={e=>change({...draft,written_rule:{...written,minimum:e.target.valueAsNumber}})}/><span>%</span></div></div>
            <label>산정 기준<select value={written.basis} onChange={e=>{const basis=e.target.value as typeof written.basis;change({...draft,written_rule:{...written,basis,include_performance:basis==="semester_total"&&written.include_performance}});}}>{Object.entries(basisLabels).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label>
            {written.basis==="semester_total"&&<label className="assessment-rule-check"><input type="checkbox" checked={written.include_performance} onChange={e=>change({...draft,written_rule:{...written,include_performance:e.target.checked}})}/> 선택한 문항 유형의 수행평가도 포함</label>}
            <label className="assessment-rule-check"><input type="checkbox" checked={written.exempt_without_exam} onChange={e=>change({...draft,written_rule:{...written,exempt_without_exam:e.target.checked}})}/> 지필평가 미실시 교과에는 적용하지 않음</label>
          </div>}
        </section>
        <section className="panel assessment-rule-section">
          <div className="assessment-rule-section-heading"><h3>성취도 산출 기준</h3><Button type="button" variant="outline" size="sm" disabled={draft.achievement_profiles.length>=30} onClick={()=>change({...draft,achievement_profiles:[...draft.achievement_profiles,{id:crypto.randomUUID(),name:"",bands:[{label:"",minimum:0}]}]})}><Plus size={15} aria-hidden="true"/> 유형 추가</Button></div>
          <p className="muted-small">성취도 유형과 단계별 하한을 높은 단계부터 입력하세요. 마지막 단계는 0%이며, 교과별 유형을 강제하지 않습니다.</p>
          {!draft.achievement_profiles.length&&<p className="assessment-rule-empty muted-small">설정된 성취도 유형이 없습니다.</p>}
          {draft.achievement_profiles.map((profile,i)=><div key={profile.id} className="assessment-rule-profile">
            <div className="assessment-rule-profile-heading"><label>유형 이름<input required maxLength={120} placeholder="예: 5단계 성취도" value={profile.name} onChange={e=>updateProfile(i,{...profile,name:e.target.value})}/></label><Button type="button" variant="outline" size="sm" onClick={()=>change({...draft,achievement_profiles:draft.achievement_profiles.filter((_,j)=>i!==j)})}>유형 삭제</Button></div>
            {profile.bands.map((band,j)=><div key={j} className="assessment-rule-band">
              <label>성취도<input required maxLength={30} value={band.label} placeholder="단계명" onChange={e=>updateProfile(i,{...profile,bands:profile.bands.map((b,k)=>k===j?{...b,label:e.target.value}:b)})}/></label>
              <label>기준 성취율(%)<input type="number" required min="0" max="100" step="any" value={percentValue(band.minimum)} onChange={e=>updateProfile(i,{...profile,bands:profile.bands.map((b,k)=>k===j?{...b,minimum:e.target.valueAsNumber}:b)})}/></label>
              <Button type="button" variant="outline" size="sm" disabled={profile.bands.length<=1} aria-label={profile.name+" "+(j+1)+"단계 삭제"} onClick={()=>updateProfile(i,{...profile,bands:profile.bands.filter((_,k)=>k!==j)})}>삭제</Button>
            </div>)}
            <Button type="button" variant="outline" size="sm" disabled={profile.bands.length>=30} onClick={()=>updateProfile(i,{...profile,bands:[...profile.bands,{label:"",minimum:0}]})}>단계 추가</Button>
          </div>)}
        </section>
        <section className="panel assessment-rule-section">
          <h3>수행평가 공통 기준</h3>
          <label>기본점수 부여 규정<select value={draft.basic_score_policy} onChange={e=>change({...draft,basic_score_policy:e.target.value as SchoolAssessmentRules["basic_score_policy"]})}>{Object.entries(basicLabels).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label>
          <label>기본점수 세부 규정<textarea rows={3} maxLength={5000} value={draft.basic_score_note} onChange={e=>change({...draft,basic_score_note:e.target.value})}/></label>
          <label>기타 평가 운영 기준<textarea rows={3} maxLength={5000} value={draft.additional_note} onChange={e=>change({...draft,additional_note:e.target.value})}/></label>
          <p className="muted-small">서술형 규정은 안내용이며 이번 단계에서는 자동 검증하지 않습니다.</p>
        </section>
      </fieldset>
      <Notice message={error} error/><Notice message={message}/>
      <div className="assessment-rule-save"><span className="muted-small">{dirty?"저장되지 않은 변경 있음":"저장된 기준과 동일"}</span><Button type="submit" disabled={saving||(!dirty&&snapshot.version>0)}><Save size={16} aria-hidden="true"/>{saving?"저장 중…":"기준 저장"}</Button></div>
    </form>
    <section className="panel assessment-rule-section">
      <h3>변경 이력</h3>
      <Notice message={historyError} error/>
      {history.length===0&&!historyError&&<p className="muted-small">저장된 변경 이력이 없습니다.</p>}
      {history.length>0&&<label>저장 버전 조회<select value={previousVersion} onChange={e=>{setPrevious(null);setPreviousError("");setPreviousVersion(e.target.value);setPending(!!e.target.value);}}><option value="">버전 선택</option>{history.map(row=><option key={row.version} value={row.version}>버전 {row.version} · {dateLabel(row.updated_at)}</option>)}</select></label>}
      {pending&&<p role="status">이전 기준을 불러오는 중…</p>}
      <Notice message={previousError} error/>
      {previous?.rules&&<div><p className="muted-small">버전 {previous.version} · 조회 전용</p><Summary rules={previous.rules}/></div>}
    </section>
  </section>;
}
