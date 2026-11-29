"use client";
import {useState} from "react";
import {Button} from "@/components/ui/button";
import {Modal} from "@/components/common";
import {reusableWeekFields,weekReuseOptions,reuseWeeklyContent,type ReusableWeekField} from "@/lib/weekly-content-reuse";
import type {TeachingWeek} from "@/lib/teaching-calendar-grid";
import type {TeachingUnit} from "@/lib/teaching";
const fallback:Record<ReusableWeekField,string>={title:"단원명",standard_ids:"성취기준",content:"평가요소",method:"수업방법",assessment_method:"평가방법",alignment:"수업·평가 연계 주안점"};
export function WeeklyContentReuse({weeks,units,terms,editable,onChange,fieldLabels}:{weeks:TeachingWeek[];units:TeachingUnit[];terms:{number:number;start_date:string;end_date:string}[];editable:boolean;onChange:(units:TeachingUnit[])=>void;fieldLabels:Partial<Record<ReusableWeekField,string>>}){
 const [open,setOpen]=useState(false),[source,setSource]=useState(""),[fields,setFields]=useState<ReusableWeekField[]>(["title","standard_ids","method"]),[selected,setSelected]=useState<string[]>([]);
 const label=(key:ReusableWeekField)=>fieldLabels[key]??fallback[key];
 const result=weekReuseOptions(weeks,units,terms,source,fields);
 const targets=result.rows.filter(r=>r.eligible&&selected.includes(r.week.anchor));
 const count=targets.reduce((n,r)=>n+r.fill.length,0);
 const exceeds=units.length+targets.filter(r=>!r.unit).length>500;
 return <><Button type="button" size="sm" variant="outline" disabled={!editable||!units.length||weeks.length<2} onClick={()=>{setSource("");setSelected([]);setOpen(true);}}>주차 내용 가져오기</Button>
 <Modal open={open} onOpenChange={setOpen} title="주차 내용 가져오기" description="같은 학기의 다른 주차에 선택한 항목을 복사합니다." wide>
 <p className="muted-small">비어 있는 항목만 채웁니다. 날짜·수업 시수·평가과제 연결·비고는 복사하지 않습니다. 기존 계획을 덮어쓰지 않습니다.</p>
 <label>원본 주차<select value={source} disabled={!editable} onChange={e=>{setSource(e.target.value);setSelected([]);}}><option value="">선택</option>{weeks.map(w=>{const r=weekReuseOptions(weeks,units,terms,w.anchor,reusableWeekFields);return r.source&&r.keys.length?<option key={w.anchor} value={w.anchor}>{w.period} · {r.source.title||"단원명 미입력"}</option>:null;})}</select></label>
 <div className="weekly-reuse-fields">{reusableWeekFields.map(key=><label key={key}><input type="checkbox" checked={fields.includes(key)} disabled={!editable} onChange={e=>{setFields(old=>e.target.checked?[...new Set([...old,key])]:old.filter(k=>k!==key));setSelected([]);}}/>{label(key)}</label>)}</div>
 {source&&<><p className="muted-small">원본에 입력된 선택 항목 {result.keys.length}개</p><div className="weekly-reuse-targets">{result.rows.filter(r=>r.sameTerm).map(r=><label key={r.week.anchor}><input type="checkbox" disabled={!editable||!r.eligible} checked={r.eligible&&selected.includes(r.week.anchor)} onChange={e=>setSelected(old=>e.target.checked?[...new Set([...old,r.week.anchor])]:old.filter(k=>k!==r.week.anchor))}/><span><strong>{r.week.period} · {r.week.day}</strong><small>{r.conflict?"기존 주차 범위 확인 필요":r.eligible?r.fill.map(label).join(" · ")+" 채우기":"복사할 빈 항목 없음"}</small></span></label>)}</div>
 <div className="teaching-actions"><Button type="button" size="sm" variant="outline" disabled={!editable||!result.rows.some(r=>r.eligible)} onClick={()=>setSelected(result.rows.filter(r=>r.eligible).map(r=>r.week.anchor))}>가능 주차 모두 선택</Button><Button type="button" disabled={!editable||!count||exceeds} onClick={()=>{if(window.confirm(targets.length+"개 주차의 빈 항목 "+count+"개를 채울까요?")){const next=reuseWeeklyContent(weeks,units,terms,source,fields,selected);if(next!==units){onChange(next);setOpen(false);}}}}>{targets.length}주 · {count}개 항목 채우기</Button></div>{exceeds&&<p role="alert">수업 계획 최대 500개를 초과합니다.</p>}</>}
 </Modal></>;
}
