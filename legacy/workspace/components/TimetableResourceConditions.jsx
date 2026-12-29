'use client';
export default function TimetableResourceConditions({plan,config,onSplit,onRoom}) {
  return <details className="tt-panel"><summary>분반 및 공간 사용 조건</summary>
    {(plan.groups||[]).map(group=>{
      const split=plan.groupSplits?.[group.id];
      return <fieldset key={group.id}><legend>{group.label}</legend>
        <label>운영 대상<select value={split?'split':'group'} onChange={e=>onSplit(group.id,e.target.value==='split'?{bundleId:group.id,exclusive:false,coverage:'partial'}:null)}>
          <option value="group">합반·활동반</option><option value="split">분반 학생군</option>
        </select></label>
        {split&&<>
          <label>분반 묶음 이름<input defaultValue={split.bundleId} key={split.bundleId} onBlur={e=>{if(e.target.value.trim())onSplit(group.id,{...split,bundleId:e.target.value.trim()});else e.target.value=split.bundleId;}}/></label>
          <label><input type="checkbox" checked={split.exclusive} onChange={e=>onSplit(group.id,{...split,exclusive:e.target.checked})}/>묶음 안에서 학생군이 겹치지 않도록 계획</label>
          <label><input type="checkbox" checked={split.coverage==='full'} onChange={e=>onSplit(group.id,{...split,coverage:e.target.checked?'full':'partial'})}/>묶음 전체가 참여 학급의 모든 학생을 포함</label>
          <small>학생 명단을 대조하지 않은 계획 정보입니다.</small>
        </>}
      </fieldset>;
    })}
    {(plan.rooms||[]).map(id=><label key={id}>{plan.roomLabels?.[id]||id} 동시 사용 수
      <input type="number" min="1" max="120" value={config.roomCapacities?.[id]??1}
        onChange={e=>onRoom(id,Math.min(120,Math.max(1,Math.floor(Number(e.target.value)))))}/>
    </label>)}
  </details>;
}
