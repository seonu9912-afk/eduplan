"use client";
import { confirmDialog } from "@/components/ui/feedback-dialog";
import {useState,useRef,useEffect,type ChangeEvent} from "react";
import { PageToolbar, ToolbarGroup } from "@/components/ui/page-toolbar";
import { SearchField } from "@/components/ui/search-field";
import { ListTable, ListTableSurface, SummaryMetrics } from "@/components/ui/workspace-content";
import {Button} from "@/components/ui/button";
import {Drawer} from "@/components/ui/drawer";
import {Notice} from "@/components/common";
import {readSchoolEducationRequirements,saveSchoolEducationRequirements,listSchoolEducationRequirementVersions} from "@/app/school-education-requirements-actions";
import {readSchoolCrossCurricular} from "@/app/school-cross-curricular-actions";
import {emptyEducationRequirements,educationRequirementSchema,importLegacyCrossCurricular,type EducationRequirement,type EducationRule,type SchoolEducationRequirements} from "@/lib/school-education-requirements";
import {relationKinds,recognitionLabels} from "@/lib/education-overlap";
import {newRequirement,newRule,ruleSummary,filterRequirements,parseRequirementDraft,requirementStrengthLabels as strengths,requirementPeriodLabels as periods,requirementUnitLabels as units,requirementComparisonLabels as comparisons,requirementSourceLabels as sources,requirementScopeLabels as scopes} from "@/lib/education-requirements-editor";
import "./education-requirements-panel.css";
type Props={workspace:string;yearId:string;year:number;onDirtyChange:(v:boolean)=>void;onSavingChange:(v:boolean)=>void};
type Source=EducationRequirement["sources"][number];
const uid=()=>crypto.randomUUID();
const list=(v:string)=>[...new Set(v.split(",").map(x=>x.trim()).filter(Boolean))];
function Options({labels}:{labels:Record<string,string>}){return <>{Object.entries(labels).map(([key,label])=><option key={key} value={key}>{label||"정확히"}</option>)}</>;}
export function EducationRequirementsPanel({workspace,yearId,year,onDirtyChange,onSavingChange}:Props){
 const [draft,setDraft]=useState<SchoolEducationRequirements>(()=>emptyEducationRequirements(year));
 const [baseline,setBaseline]=useState(()=>JSON.stringify(emptyEducationRequirements(year)));
 const [query,setQuery]=useState(""),[strength,setStrength]=useState("all"),[inactive,setInactive]=useState(false);
 const [editor,setEditor]=useState<EducationRequirement|null>(null),[editorBaseline,setEditorBaseline]=useState("");
 const [notice,setNotice]=useState(""),[error,setError]=useState(""),[busy,setBusy]=useState(false);
 const upload=useRef<HTMLInputElement>(null);
 const [version,setVersion]=useState<number|null>(null),[loading,setLoading]=useState(true),[history,setHistory]=useState<{version:number;updated_at:string;updated_by:string}[]>([]),[historyRevision,setHistoryRevision]=useState(""),[historyView,setHistoryView]=useState<SchoolEducationRequirements|null>(null);
 const loaded=useRef(false);
 useEffect(()=>{let active=true;loaded.current=false;
  void readSchoolEducationRequirements(workspace,yearId).then(result=>{
   if(!active)return;
   if(!result.ok){setError(result.error);return;}
   const data=result.data.settings??emptyEducationRequirements(year);
   const checked=parseRequirementDraft(data,year);
   setDraft(checked);setBaseline(JSON.stringify(checked));setVersion(result.data.version);loaded.current=true;
  }).catch(e=>{if(active)setError(e instanceof Error?e.message:"저장된 기준을 불러오지 못했습니다.");}).finally(()=>{if(active)setLoading(false);});
  void listSchoolEducationRequirementVersions(workspace,yearId).then(r=>{if(active&&r.ok)setHistory(r.data);}).catch(()=>{});
  return()=>{active=false;loaded.current=false;};
 },[workspace,yearId,year]);
 const save=async()=>{
  if(busy||version===null||!loaded.current)return;
  setBusy(true);onSavingChange(true);setError("");
  try{
   const data=parseRequirementDraft(draft,year);
   const result=await saveSchoolEducationRequirements(workspace,yearId,version,data);
   if(!result.ok){setError(result.error);return;}
   setDraft(data);setBaseline(JSON.stringify(data));setVersion(result.data);onDirtyChange(false);setNotice("학교 공동 기준을 저장했습니다. v"+result.data);
   const h=await listSchoolEducationRequirementVersions(workspace,yearId);if(h.ok)setHistory(h.data);
  }catch(e){setError(e instanceof Error?e.message:"공동 저장에 실패했습니다.");}finally{setBusy(false);onSavingChange(false);}
 };
 const reload=async()=>{
  if(busy||editor)return;
  if(JSON.stringify(draft)!==baseline&&!(await confirmDialog("저장하지 않은 변경을 버리고 최신 기준을 불러올까요?")))return;
  setBusy(true);onSavingChange(true);setError("");
  try{const r=await readSchoolEducationRequirements(workspace,yearId);if(!r.ok){setError(r.error);return;}
   const data=parseRequirementDraft(r.data.settings??emptyEducationRequirements(year),year);
   setDraft(data);setBaseline(JSON.stringify(data));setVersion(r.data.version);loaded.current=true;onDirtyChange(false);setNotice("최신 학교 기준을 불러왔습니다.");
   const h=await listSchoolEducationRequirementVersions(workspace,yearId);if(h.ok)setHistory(h.data);
  }catch(e){setError(e instanceof Error?e.message:"최신 기준을 불러오지 못했습니다.");}finally{setBusy(false);onSavingChange(false);}
 };
 const readHistory=async(rev:string)=>{
  setHistoryRevision(rev);setHistoryView(null);
  if(!rev)return;
  setBusy(true);onSavingChange(true);setError("");
  try{const r=await readSchoolEducationRequirements(workspace,yearId,Number(rev));if(!r.ok){setError(r.error);return;}setHistoryView(r.data.settings?parseRequirementDraft(r.data.settings,year):null);}
  catch(e){setError(e instanceof Error?e.message:"이전 기준을 불러오지 못했습니다.");}finally{setBusy(false);onSavingChange(false);}
 };
 const dirty=JSON.stringify(draft)!==baseline;
 const change=(next:SchoolEducationRequirements)=>{setDraft(next);onDirtyChange(JSON.stringify(next)!==baseline);setNotice("");setError("");};
 const open=(item:EducationRequirement)=>{setEditor(structuredClone(item));setEditorBaseline(JSON.stringify(item));setError("");};
 const close=async ()=>{if(editor&&JSON.stringify(editor)!==editorBaseline&&!(await confirmDialog("입력 중인 항목을 버릴까요?")))return;setEditor(null);onDirtyChange(dirty);};
 const edit=(next:EducationRequirement)=>{setEditor(next);onDirtyChange(dirty||JSON.stringify(next)!==editorBaseline);};
 const apply=()=>{
  if(!editor)return;
  const parsed=educationRequirementSchema.safeParse(editor);
  if(!parsed.success){setError(parsed.error.issues[0]?.message??"입력값을 확인하세요.");return;}
  const exists=draft.requirements.some(r=>r.id===editor.id);
  const next={...draft,requirements:exists?draft.requirements.map(r=>r.id===editor.id?parsed.data:r):[...draft.requirements,parsed.data]};
  try{parseRequirementDraft(next,year);change(next);setEditor(null);}catch(e){setError(e instanceof Error?e.message:"기준을 확인하세요.");}
 };
 const exportDraft=()=>{
  try{
   const valid=parseRequirementDraft(draft,year);
   const url=URL.createObjectURL(new Blob([JSON.stringify(valid,null,2)],{type:"application/json"}));
   const a=document.createElement("a");a.href=url;a.download=year+"-학교교육의무-작성본.json";document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
   setNotice("작성본 파일을 내보냈습니다. 공동 저장 여부는 변경되지 않습니다.");setError("");
  }catch(e){setError(e instanceof Error?e.message:"작성본을 확인하세요.");}
 };
 const importFile=async(e:ChangeEvent<HTMLInputElement>)=>{
  const file=e.target.files?.[0];e.target.value="";if(!file)return;
  if(draft.requirements.length&&!(await confirmDialog("현재 화면의 작성본을 파일 내용으로 교체할까요? 기존 범교과 자료에는 영향이 없습니다.")))return;
  setBusy(true);onSavingChange(true);
  try{if(file.size>5000000)throw Error("5MB 이하의 작성본 파일을 선택하세요.");const data=parseRequirementDraft(JSON.parse(await file.text()),year);change(data);setNotice("작성본 파일을 불러왔습니다. 학교에 반영하려면 공동 저장하세요.");}
  catch(e){setError(e instanceof Error?e.message:"작성본을 불러오지 못했습니다.");}finally{setBusy(false);onSavingChange(false);}
 };
 const importLegacy=async()=>{
  if(busy)return;
  setBusy(true);onSavingChange(true);setError("");
  try{const result=await readSchoolCrossCurricular(workspace,yearId);if(!result.ok){setError(result.error);return;}
   if(!result.data.settings){setNotice("기존 범교과 기준이 없습니다.");return;}
   const converted=importLegacyCrossCurricular(result.data.settings,year,uid);
   const existing=new Set(draft.requirements.flatMap(r=>[r.id,r.legacy_topic_id].filter(Boolean)));
   const additions=converted.requirements.filter(r=>!existing.has(r.id));
   const next={...draft,counting_note:draft.counting_note||converted.counting_note,requirements:[...draft.requirements,...additions]};
   parseRequirementDraft(next,year);change(next);setNotice(additions.length+"개 기존 주제를 가져왔습니다. 법정 기준은 미확인 상태로 유지됩니다.");
  }catch(e){setError(e instanceof Error?e.message:"기존 기준을 가져오지 못했습니다.");}finally{setBusy(false);onSavingChange(false);}
 };
 const ruleChoices=draft.requirements.flatMap(r=>r.rules.map(rule=>({id:rule.id,label:r.name+" · "+rule.title+(r.active?"":" (사용 중지)")})));
 const patchRelation=(id:string,patch:Partial<SchoolEducationRequirements["relations"][number]>)=>change({...draft,relations:draft.relations.map(r=>r.id===id?{...r,...patch}:r)});
 const filtered=filterRequirements(draft.requirements,query,strength,inactive);
 const patchRule=(rule:EducationRule)=>{if(editor)edit({...editor,rules:editor.rules.map(r=>r.id===rule.id?rule:r)});};
 const patchSource=(source:Source)=>{if(editor)edit({...editor,sources:editor.sources.map(s=>s.id===source.id?source:s)});};
 return <section className="education-requirements-panel"><fieldset className="er-editor-controls" disabled={busy||loading}>
  <div className="section-title"><div><h2>학교 의무교육 기준</h2><p className="muted-small">{year}학년도 · {loading?"불러오는 중":version===null?"공동 저장 미연결":version===0?"미등록":"저장 v"+version}</p></div><Button type="button" disabled={busy||draft.requirements.length>=500} onClick={()=>open(newRequirement(uid))}>＋ 교육 의무 등록</Button></div>
  <p className="muted-small">법령·지침·학교 계획에 따른 교육 요구를 등록합니다. 영역은 자유롭게 추가할 수 있으며, 이 화면의 기준은 법령 충족 판정을 의미하지 않습니다.</p>
  <PageToolbar slots={{
    search:<SearchField aria-label="교육 의무 검색" placeholder="교육 영역·기준·근거 검색" value={query} onValueChange={setQuery}/>,
    actions:<ToolbarGroup>
      <select aria-label="의무 여부 필터" value={strength} onChange={e=>setStrength(e.target.value)}><option value="all">전체 기준</option><Options labels={strengths}/></select>
      <label className="er-check"><input type="checkbox" checked={inactive} onChange={e=>setInactive(e.target.checked)}/> 사용 중지 포함</label>
    </ToolbarGroup>,
   }}/>
   <SummaryMetrics label="교육 의무 기준 요약" layout="inline" items={[
      {label:"사용 중인 교육 의무",value:draft.requirements.filter(r=>r.active).length},
      {label:"세부 기준",value:draft.requirements.filter(r=>r.active).reduce((n,r)=>n+r.rules.length,0)},
      {label:"근거 또는 의무 여부 확인 필요",value:draft.requirements.filter(r=>r.active&&(!r.rules.length||r.rules.some(x=>x.strength==="unconfirmed"||!x.source_ids.length))).length}
   ]}/>
   <ListTableSurface><ListTable className="er-table"><thead><tr><th>연번</th><th>교육 영역</th><th>대상 및 교육 기준</th><th>필수 여부</th><th>근거</th><th>관리</th></tr></thead><tbody>
   {filtered.map((r,i)=><tr key={r.id}><td>{i+1}</td><td><button type="button" className="er-title-link" onClick={()=>open(r)}>{r.name}</button>{!r.active&&<small>사용 중지</small>}{r.tags.length>0&&<small>{r.tags.join(" · ")}</small>}</td><td>{r.rules.length?r.rules.map(rule=><div key={rule.id} className="er-rule-summary"><strong>{rule.title}</strong><span>{ruleSummary(rule)}</span></div>):<span className="muted-small">기준 미등록</span>}</td><td>{[...new Set(r.rules.map(rule=>strengths[rule.strength]))].join(" · ")||"미확인"}</td><td>{r.sources.length?r.sources.map(s=><div key={s.id}>{sources[s.kind]} · {s.title}{s.citation?" "+s.citation:""}</div>):"근거 확인 필요"}</td><td><Button type="button" variant="ghost" size="sm" onClick={()=>open(r)}>편집</Button></td></tr>)}
   {!filtered.length&&<tr><td colSpan={6} className="er-empty">{draft.requirements.length?"검색 조건에 맞는 교육 의무가 없습니다.":"교육 의무를 등록하거나 기존 범교과 기준을 가져오세요."}</td></tr>}
  </tbody></ListTable></ListTableSurface>
  <details><summary>기준 간 관계 및 중복 인정 근거 ({draft.relations.length})</summary><p className="muted-small">포함·추가·통합 운영 관계를 기록합니다. 인정 가능은 등록한 근거에 따른 담당자 판단이며 개별 활동의 인정 확정을 의미하지 않습니다.</p>
  {draft.relations.map(r=><div className="er-detail er-fields" key={r.id}><div className="er-pair"><label>기준 A<select value={r.from_rule_id} onChange={e=>patchRelation(r.id,{from_rule_id:e.target.value})}>{ruleChoices.map(x=><option key={x.id} value={x.id}>{x.label}</option>)}</select></label><label>기준 B<select value={r.to_rule_id} onChange={e=>patchRelation(r.id,{to_rule_id:e.target.value})}>{ruleChoices.map(x=><option key={x.id} value={x.id}>{x.label}</option>)}</select></label></div>
  <div className="er-pair"><label>관계 (포함: A가 B에 포함)<select value={r.kind} onChange={e=>patchRelation(r.id,{kind:e.target.value as typeof r.kind})}><Options labels={relationKinds}/></select></label><label>중복 인정 여부<select value={r.recognition} onChange={e=>patchRelation(r.id,{recognition:e.target.value as typeof r.recognition})}><Options labels={recognitionLabels}/></select></label></div>
  <label>근거 및 인정 조건<textarea rows={2} maxLength={3000} value={r.evidence} onChange={e=>patchRelation(r.id,{evidence:e.target.value})}/></label><Button type="button" variant="ghost" size="sm" onClick={()=>change({...draft,relations:draft.relations.filter(x=>x.id!==r.id)})}>관계 제거</Button></div>)}
  <Button type="button" variant="outline" size="sm" disabled={ruleChoices.length<2||draft.relations.length>=2000} onClick={()=>{if(ruleChoices.length>=2)change({...draft,relations:[...draft.relations,{id:uid(),from_rule_id:ruleChoices[0].id,to_rule_id:ruleChoices[1].id,kind:"possible_overlap",recognition:"unconfirmed",evidence:""}]});}}>＋ 기준 관계 추가</Button></details>
  <details><summary>학교 공통 집계 유의사항</summary><textarea aria-label="학교 공통 집계 유의사항" maxLength={3000} rows={3} value={draft.counting_note} onChange={e=>change({...draft,counting_note:e.target.value})}/></details>
  <div className="er-actions"><Button type="button" variant="outline" disabled={busy} onClick={()=>void importLegacy()}>{busy?"불러오는 중…":"기존 범교과 기준 가져오기"}</Button><Button type="button" variant="outline" onClick={()=>upload.current?.click()}>작성본 불러오기</Button><input ref={upload} type="file" accept=".json,application/json" hidden onChange={e=>void importFile(e)}/><span className="er-spacer"/><span className="muted-small">{dirty?"공동 저장하지 않은 변경 있음":"저장 기준과 동일"}</span><Button type="button" variant="outline" onClick={exportDraft}>작성본 파일 내보내기</Button><Button type="button" variant="outline" onClick={()=>void reload()}>최신 불러오기</Button><Button type="button" disabled={version===null||!dirty} onClick={()=>void save()}>학교 공동 저장</Button></div>
  <p className="muted-small">{version===null?"공동 저장이 설치되지 않았거나 불러오기에 실패한 환경입니다. 작성본 파일을 별도로 보존하세요.":"학교·학년도별 기준을 저장합니다. 기존 범교과 집계와는 아직 연결하지 않습니다."}</p>
  {history.length>0&&<details><summary>변경 이력</summary><select aria-label="교육 의무 이전 버전" value={historyRevision} onChange={e=>void readHistory(e.target.value)}><option value="">버전 선택</option>{history.map(h=><option key={h.version} value={h.version}>v{h.version} · {new Date(h.updated_at).toLocaleString("ko-KR")}</option>)}</select>{historyView&&<div>{historyView.requirements.map(r=><article key={r.id}><strong>{r.name}</strong>{r.rules.map(rule=><p key={rule.id}>{rule.title} · {ruleSummary(rule)}</p>)}</article>)}</div>}</details>}
  </fieldset>
  {!editor&&<><Notice message={error} error/><Notice message={notice}/></>}
  <Drawer
   open={!!editor}
   onOpenChange={v=>{if(!v)close();}}
   size="lg"
   title={editor?.name||"교육 의무 등록"}
   description="기준과 출처를 독립적으로 등록하세요. 확인되지 않은 의무 여부는 미확인으로 남겨 두세요."
   footer={
    <>
     <Button type="button" variant="outline" onClick={close}>취소</Button>
     <Button type="button" onClick={apply}>작성본에 반영</Button>
    </>
   }
  >
   {editor&&<div className="er-dialog-body">
    <label>교육 영역명<input value={editor.name} maxLength={160} onChange={e=>edit({...editor,name:e.target.value})}/></label>
    <label>분류 태그 (쉼표로 구분)<Delimited value={editor.tags} onChange={v=>edit({...editor,tags:v})}/></label>
    <label className="er-check"><input type="checkbox" checked={editor.active} onChange={e=>edit({...editor,active:e.target.checked})}/> 현재 사용</label>
    <label>설명 및 학교 적용 유의사항<textarea maxLength={3000} rows={2} value={editor.description} onChange={e=>edit({...editor,description:e.target.value})}/></label>
    <div className="er-section-head"><h3>근거 문서 ({editor.sources.length})</h3><Button type="button" variant="outline" size="sm" disabled={editor.sources.length>=30} onClick={()=>edit({...editor,sources:[...editor.sources,{id:uid(),kind:"local_guidance",title:"",citation:"",original_text:"",url:"",effective_from:null,effective_until:null,verified_on:null}]})}>＋ 근거 추가</Button></div>
    {editor.sources.map(s=><details key={s.id} className="er-detail"><summary>{s.title||"새 근거"} · {sources[s.kind]}</summary><div className="er-fields">
     <div className="er-pair"><label>근거 유형<select value={s.kind} onChange={e=>patchSource({...s,kind:e.target.value as Source["kind"]})}><Options labels={sources}/></select></label><label>문서·법령명<input value={s.title} maxLength={300} onChange={e=>patchSource({...s,title:e.target.value})}/></label></div>
     <label>조항·문서번호<input value={s.citation} maxLength={200} onChange={e=>patchSource({...s,citation:e.target.value})}/></label><label>원문 링크<input value={s.url} onChange={e=>patchSource({...s,url:e.target.value})}/></label>
     <label>근거 원문<textarea value={s.original_text} maxLength={20000} rows={4} onChange={e=>patchSource({...s,original_text:e.target.value})}/></label>
     <div className="er-pair"><label>적용 시작일<input type="date" value={s.effective_from??""} onChange={e=>patchSource({...s,effective_from:e.target.value||null})}/></label><label>적용 종료일<input type="date" value={s.effective_until??""} onChange={e=>patchSource({...s,effective_until:e.target.value||null})}/></label></div>
     <label>확인일<input type="date" value={s.verified_on??""} onChange={e=>patchSource({...s,verified_on:e.target.value||null})}/></label>
     <Button type="button" size="sm" variant="outline" disabled={editor.rules.some(r=>r.source_ids.includes(s.id))} onClick={()=>edit({...editor,sources:editor.sources.filter(x=>x.id!==s.id)})}>근거 제거</Button>
    </div></details>)}
    <div className="er-section-head"><h3>세부 운영 기준 ({editor.rules.length})</h3><Button type="button" variant="outline" size="sm" disabled={editor.rules.length>=100} onClick={()=>edit({...editor,rules:[...editor.rules,newRule(uid)]})}>＋ 기준 추가</Button></div>
    {editor.rules.map(r=><RuleEditor key={r.id} rule={r} sources={editor.sources} patch={patchRule} removeDisabled={draft.relations.some(x=>x.from_rule_id===r.id||x.to_rule_id===r.id)} remove={()=>edit({...editor,rules:editor.rules.filter(x=>x.id!==r.id)})}/>)}
    <Notice message={error} error/>
   </div>}
  </Drawer>
 </section>;
}
function Delimited({value,onChange}:{value:string[];onChange:(v:string[])=>void}){
 const [raw,setRaw]=useState(value.join(", "));
 return <input value={raw} onChange={e=>{setRaw(e.target.value);onChange(list(e.target.value));}}/>;
}
function NumberList({value,onChange}:{value:number[];onChange:(v:number[])=>void}){
 const [raw,setRaw]=useState(value.join(", "));
 return <input value={raw} onChange={e=>{setRaw(e.target.value);onChange(list(e.target.value).map(Number).filter(Number.isFinite));}}/>;
}
function RuleEditor({rule:r,sources:docs,patch,remove,removeDisabled}:{rule:EducationRule;sources:Source[];patch:(r:EducationRule)=>void;remove:()=>void;removeDisabled:boolean}){
 const metric=r.metric,scope=r.scope,period=r.period;
 return <details className="er-detail" open><summary>{r.title||"새 기준"} · {strengths[r.strength]}</summary><div className="er-fields">
 <div className="er-pair"><label>기준 명칭<input value={r.title} maxLength={200} onChange={e=>patch({...r,title:e.target.value})}/></label><label>의무 여부<select value={r.strength} onChange={e=>patch({...r,strength:e.target.value as EducationRule["strength"]})}><Options labels={strengths}/></select></label></div>
 <label>기준 유형<select value={metric.kind} onChange={e=>patch({...r,metric:e.target.value==="quantity"?{kind:"quantity",unit:"lesson",comparison:"at_least",amount:1}:{kind:e.target.value==="operation"?"operation":"manual",description:""}})}><option value="quantity">시간·차시·횟수</option><option value="operation">운영 의무</option><option value="manual">별도 확인 기준</option></select></label>
 {metric.kind==="quantity"?<div className="er-triple"><label>기준량<input type="number" min={0.01} max={100000} step="any" value={Number.isFinite(metric.amount)?metric.amount:""} onChange={e=>{if(Number.isFinite(e.target.valueAsNumber)&&e.target.valueAsNumber>0)patch({...r,metric:{...metric,amount:e.target.valueAsNumber}});}}/></label><label>단위<select value={metric.unit} onChange={e=>patch({...r,metric:{...metric,unit:e.target.value as keyof typeof units}})}><Options labels={units}/></select></label><label>비교<select value={metric.comparison} onChange={e=>patch({...r,metric:{...metric,comparison:e.target.value as keyof typeof comparisons}})}><Options labels={comparisons}/></select></label></div>:<label>운영 내용<textarea value={metric.description} maxLength={2000} rows={2} onChange={e=>patch({...r,metric:{...metric,description:e.target.value}})}/></label>}
 <div className="er-pair"><label>적용 주기<select value={period.kind} onChange={e=>patch({...r,period:{...period,kind:e.target.value as typeof period.kind}})}><Options labels={periods}/></select></label><label>집계 단위<select value={scope.counting_unit} onChange={e=>patch({...r,scope:{...scope,counting_unit:e.target.value as typeof scope.counting_unit}})}><Options labels={scopes}/></select></label></div>
 <label>시기 설명<input value={period.description} maxLength={500} placeholder="예: 5월 넷째 주" onChange={e=>patch({...r,period:{...period,description:e.target.value}})}/></label>
 {period.kind==="specific_window"&&<div className="er-pair"><label>시작일<input type="date" value={period.start??""} onChange={e=>patch({...r,period:{...period,start:e.target.value||null}})}/></label><label>종료일<input type="date" value={period.end??""} onChange={e=>patch({...r,period:{...period,end:e.target.value||null}})}/></label></div>}
 <div className="er-pair"><label>학교급 (쉼표 구분)<Delimited value={scope.school_levels} onChange={v=>patch({...r,scope:{...scope,school_levels:v}})}/></label><label>적용 학년 (숫자, 쉼표 구분)<NumberList value={scope.grades} onChange={v=>patch({...r,scope:{...scope,grades:v}})}/></label></div>
 <div className="er-pair"><label>입학년도 (쉼표 구분)<NumberList value={scope.entry_years} onChange={v=>patch({...r,scope:{...scope,entry_years:v}})}/></label><label>최소 대상 학년 수<input type="number" min={1} max={12} value={scope.minimum_grade_count??""} onChange={e=>{if(e.target.value==="")patch({...r,scope:{...scope,minimum_grade_count:null}});else if(Number.isFinite(e.target.valueAsNumber)&&e.target.valueAsNumber>=1&&e.target.valueAsNumber<=12)patch({...r,scope:{...scope,minimum_grade_count:Math.trunc(e.target.valueAsNumber)}});}}/></label></div>
 <label>대상 학생·집단 설명<input value={scope.audience} maxLength={500} onChange={e=>patch({...r,scope:{...scope,audience:e.target.value}})}/></label>
 <div>연결할 근거 {docs.length?docs.map(s=><label key={s.id} className="er-check"><input type="checkbox" checked={r.source_ids.includes(s.id)} onChange={e=>patch({...r,source_ids:e.target.checked?[...r.source_ids,s.id]:r.source_ids.filter(id=>id!==s.id)})}/>{s.title||"이름 없는 근거"}</label>):<p className="muted-small">등록된 근거가 없습니다.</p>}</div>
 <label>기준 원문<textarea rows={3} maxLength={20000} value={r.original_text} onChange={e=>patch({...r,original_text:e.target.value})}/></label>
 <label>해석·확인 사항<textarea rows={2} maxLength={3000} value={r.interpretation_note} onChange={e=>patch({...r,interpretation_note:e.target.value})}/></label>
 <Button type="button" variant="outline" size="sm" disabled={removeDisabled} onClick={remove}>기준 제거</Button>
 </div></details>;
}
