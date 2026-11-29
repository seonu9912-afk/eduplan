"use client";
import {useState} from "react";
import {Button} from "@/components/ui/button";
import {Disclosure} from "@/components/ui/disclosure";
import {weeklyHoursComparison,fillWeeklyHours} from "@/lib/weekly-hours-comparison";
import type {TeachingWeek} from "@/lib/teaching-calendar-grid";
import type {TeachingUnit} from "@/lib/teaching";
import type {TeachingAvailability} from "@/lib/teaching-availability";
export function WeeklyHoursComparison({weeks,units,availability,classes,editable,onChange}:{weeks:TeachingWeek[];units:TeachingUnit[];availability?:TeachingAvailability;classes:{id:string;label:string}[];editable:boolean;onChange:(units:TeachingUnit[])=>void}){
 const ids=classes.map(c=>c.id);
 const rows=weeklyHoursComparison(weeks,units,availability,ids);
 const [selected,setSelected]=useState<string[]>([]);
 const chosen=rows.filter(r=>r.eligible&&selected.includes(r.week.anchor));
 const exceeds=units.length+chosen.filter(r=>!r.unit).length>500;
 const incomplete=rows.filter(r=>!r.trusted||r.conflict).length;
 const differences=rows.filter(r=>r.trusted&&r.common===null).length;
 const over=rows.filter(r=>r.counts.some(c=>c.remaining!==null&&c.remaining<0)).length;
 return <Disclosure compact className="weekly-hours-comparison no-print" label="주차별 수업 가능 차시와 계획 차시 비교">
 <p className="muted-small">적용일별 확정 학사일정·시간표를 참조합니다. 차시는 선택 입력이며, 실제 실시 실적이 아닙니다. 학급별 차이가 있는 주차는 공통 값을 제안하지 않습니다. 계획 차시는 모든 연결 학급에 동일하게 적용되는 비교용 값입니다.</p>
 {availability?.issue&&<p role="status">{availability.issue}</p>}
 {availability?.notes.map(n=><p key={n} className="muted-small">{n}</p>)}
 <p role="status" className="muted-small">계획 초과 확인 {over}주 · 학급별 차이 {differences}주 · 자료 또는 주차 범위 확인 필요 {incomplete}주</p>
 <div className="operations-scroll"><table className="operations-table weekly-hours-table"><thead><tr>{editable&&<th>가져오기</th>}<th>주차</th><th>계획 차시</th>{classes.map(c=><th key={c.id}>{c.label} 가능 차시</th>)}<th>점검</th></tr></thead><tbody>
 {rows.map(r=><tr key={r.week.anchor}>
 {editable&&<td><input type="checkbox" aria-label={r.week.period+" 계획 차시 가져오기"} checked={r.eligible&&selected.includes(r.week.anchor)} disabled={!r.eligible} onChange={e=>setSelected(old=>e.target.checked?[...new Set([...old,r.week.anchor])]:old.filter(a=>a!==r.week.anchor))}/></td>}
 <th>{r.week.period}<small>{r.week.day}</small></th><td>{r.conflict?"범위 확인":r.planned===null?"미입력":r.planned+"차시"}</td>
 {r.counts.map(c=><td key={c.classId}>{c.confirmed?c.count!.available+"차시":c.count&&r.aligned?c.count.available+"차시 (일부 확인)":"확인 필요"}{c.remaining!==null&&<small>{c.remaining<0?"계획 "+(-c.remaining)+"차시 초과":c.remaining===0?"일치":"계획 대비 "+c.remaining+"차시 여유"}</small>}</td>)}
 <td>{r.conflict?"기존 수업 범위 확인":!r.trusted?"자료 확인 필요":r.counts.some(c=>c.remaining!==null&&c.remaining<0)?"일부 학급 계획 초과":r.common===null?"학급별 차이":r.eligible?"공통 "+r.common+"차시 입력 가능":r.planned===r.common?"일치":"계획 비교"}</td>
 </tr>)}</tbody></table></div>
 {editable&&<><p className="muted-small">모든 연결 학급의 확정 가능 차시가 동일한 주차 중 비어 있는 계획 차시만 채웁니다. 0차시도 확인된 값일 때만 입력됩니다.</p><div className="teaching-actions"><Button type="button" size="sm" variant="outline" disabled={!rows.some(r=>r.eligible)} onClick={()=>setSelected(rows.filter(r=>r.eligible).map(r=>r.week.anchor))}>입력 가능 주차 선택</Button><Button type="button" size="sm" disabled={!chosen.length||exceeds} onClick={()=>{if(window.confirm(chosen.length+"개 주차의 빈 계획 차시를 확정 시간표 기준으로 입력할까요? 기존 값은 유지됩니다.")){const next=fillWeeklyHours(weeks,units,availability,ids,selected);if(next!==units){onChange(next);setSelected([]);}}}}>{chosen.length}주 계획 차시 가져오기</Button></div>{exceeds&&<p role="alert">수업 계획 최대 500개를 초과합니다.</p>}</>}
 </Disclosure>;
}
