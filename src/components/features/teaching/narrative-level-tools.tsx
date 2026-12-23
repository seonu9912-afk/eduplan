"use client";
import { confirmDialog } from "@/components/ui/feedback-dialog";
import {useState} from "react";
import {Disclosure} from "@/components/ui/disclosure";
import {Button} from "@/components/ui/button";
import {inspectLevelRows,planLevelTemplate,appendLevelTemplate,levelPresets,type LevelScope} from "@/lib/narrative-level-authoring";
import type {LevelRow} from "@/lib/reference-level-authoring";
type Standard={id:string;code:string;content:string;curriculum_version:string};
type Template="five"|"three"|"custom"|"bands"|"existing";
export function NarrativeLevelTools({rows,standards,scoreBandLabels,editable,onChange}:{rows:LevelRow[];standards?:Standard[];scoreBandLabels?:string[];editable:boolean;onChange:(rows:LevelRow[])=>void}){
 const [mode,setMode]=useState<Template>("five"),[custom,setCustom]=useState(""),[target,setTarget]=useState(""),[origin,setOrigin]=useState("");
 const ids=standards?.map(s=>s.id);
 const scope:LevelScope=standards?{kind:"standard",id:target}:{kind:"semester"};
 const source=mode==="five"||mode==="three"?levelPresets[mode]:mode==="bands"?scoreBandLabels??[]:mode==="existing"?rows.filter(r=>r.standard_id===origin).map(r=>r.label):custom.split(/\r?\n/);
 const labels=source.filter(s=>s.trim());
 const plan=planLevelTemplate(rows,labels,scope,ids);
 const checks=inspectLevelRows(rows,ids);
 const complete=checks.filter(r=>r.complete).length;
 const incomplete=checks.filter(r=>!r.complete);
 return <Disclosure compact className="narrative-level-tools" label={"성취수준 작성 보조 · 입력 확인 "+complete+"/"+rows.length+"행"}>
 <p className="muted-small">수준명만 추가하며 진술문은 직접 작성합니다. 수준 수와 체계는 교과와 학교 방침에 맞게 정하세요. 작성 여부를 점검할 뿐 성취수준의 타당성이나 필수 수준 수를 판단하지 않습니다.</p>
 {incomplete.length>0&&<div className="narrative-level-issues">{incomplete.map(r=><p key={r.index} className="muted-small">{r.index+1}번 행 · {[r.missingLabel?"수준명 미입력":"",r.missingDescription?"진술문 미입력":"",r.unresolved?"성취기준 연결 확인":"",r.overlap?"같은 범위 내 수준명 중복·겹침":""].filter(Boolean).join(" · ")}</p>)}</div>}
 {editable&&<>
 {standards&&<label>수준 구성을 추가할 성취기준<select value={target} onChange={e=>{setTarget(e.target.value);setOrigin("");if(mode==="existing")setMode("five");}}><option value="">기준 선택</option>{standards.map(s=><option key={s.id} value={s.id}>{s.code} · {s.curriculum_version} · {s.content}</option>)}</select></label>}
 <label>수준명 구성<select value={mode} onChange={e=>setMode(e.target.value as Template)}><option value="five">A · B · C · D · E</option><option value="three">A · B · C</option><option value="custom">직접 입력</option>{!!scoreBandLabels?.length&&<option value="bands">작성된 성취도 수준명 참고</option>}{standards&&<option value="existing">다른 성취기준의 수준명 참고</option>}</select></label>
 {mode==="custom"&&<label>수준명 (한 줄에 하나)<textarea rows={4} value={custom} onChange={e=>setCustom(e.target.value)} maxLength={8000} placeholder={"A\nB\nC"}/></label>}
 {mode==="existing"&&<label>참고할 기준<select value={origin} onChange={e=>setOrigin(e.target.value)}><option value="">선택</option>{standards?.filter(s=>s.id!==target&&rows.some(r=>r.standard_id===s.id&&r.label.trim())).map(s=><option key={s.id} value={s.id}>{s.code} · {s.curriculum_version}</option>)}</select></label>}
 <p className="muted-small">기존 수준과 겹치는 행은 추가하지 않습니다. A·B 같은 묶음 수준도 기존 A 또는 B와 겹치면 그대로 보존합니다.</p>
 <div className="narrative-level-preview">{plan.candidates.map((c,i)=><span key={i}>{c.label||"빈 수준"} · {c.invalid?"표기 확인":c.overlap?"기존/중복":c.eligible?"추가 가능":"기준 선택 필요"}</span>)}</div>
 {plan.exceeds&&<p role="alert">작성 가능한 최대 행 수({standards?50:30}행)를 초과합니다.</p>}
 <Button type="button" size="sm" variant="outline" disabled={!plan.additions.length||plan.exceeds||!plan.scopeValid} onClick={async ()=>{if((await confirmDialog("수준명 "+plan.additions.length+"행을 빈 진술문으로 추가할까요? 기존 작성 내용은 유지됩니다."))){const next=appendLevelTemplate(rows,labels,scope,ids);if(next!==rows)onChange(next);}}}>수준명 {plan.additions.length}행 추가</Button>
 </>}
 </Disclosure>;
}
