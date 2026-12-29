'use client';
const defaults={occupies:true,credit:1,absence:'replace'};

function PolicyFields({policy,update}) {
  return <>
    <label><input type="checkbox" checked={policy.occupies} onChange={e=>update({occupies:e.target.checked})}/>시간표 점유</label>
    <label>교시당 인정 시수<input type="number" min="0" max="1" step="0.1" value={policy.credit}
      onChange={e=>update({credit:Math.min(1,Math.max(0,Number(e.target.value)))})}/></label>
    <label>부재 시<select value={policy.absence} onChange={e=>update({absence:e.target.value})}>
      <option value="replace">대체 필요</option><option value="continue">수업 진행 가능</option>
    </select></label>
  </>;
}

export default function LessonParticipants({row,teachers,change}) {
  const people=row.additionalTeachers||[];
  const available=teachers.filter(t=>t.id!==row.teacherId&&!people.some(p=>p.teacherId===t.id));
  const update=(id,patch)=>change('additionalTeachers',people.map(p=>p.teacherId===id?{...p,...patch}:p));
  return <details><summary>참여 교원 및 인정 시수</summary>
    {row.teacherId&&<fieldset><legend>주 담당 · {teachers.find(t=>t.id===row.teacherId)?.label}</legend>
      <PolicyFields policy={row.leadPolicy||defaults} update={patch=>change('leadPolicy',{...defaults,...row.leadPolicy,...patch})}/>
    </fieldset>}
    {people.map(person=><fieldset key={person.teacherId}><legend>{teachers.find(t=>t.id===person.teacherId)?.label}</legend>
      <label>역할<select value={person.role} onChange={e=>update(person.teacherId,{role:e.target.value})}>
        <option value="co">공동 담당</option><option value="collaborator">협력</option><option value="support">지원</option>
      </select></label>
      <PolicyFields policy={person} update={patch=>update(person.teacherId,patch)}/>
      <button type="button" className="tt-btn" onClick={()=>change('additionalTeachers',people.filter(p=>p!==person))}>참여 해제</button>
    </fieldset>)}
    <label>참여 교원 추가<select value="" onChange={e=>change('additionalTeachers',[...people,{teacherId:e.target.value,role:'co',...defaults}])}>
      <option value="">교원 선택</option>{available.map(t=><option key={t.id} value={t.id}>{t.label}</option>)}
    </select></label>
  </details>;
}
