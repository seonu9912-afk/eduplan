export const hasSpecialRules=d=>Boolean(d.additionalTeachers?.length||d.leadPolicy||d.scope==='group'||d.room||d.syncKey||d.fixedDay||d.fixedPeriod||Number(d.block||1)>1);

// Changing responsibility moves the selected allocations, including their existing detailed conditions.
export function transferAllocations(lessons,selectedId,teacherId,exchangeId) {
  const selected=lessons.find(item=>item.id===selectedId);
  const other=exchangeId?lessons.find(item=>item.id===exchangeId):null;
  if(!selected || !teacherId || selected.teacherId===teacherId)throw Error('배당과 다른 담당 교원을 선택하세요.');
  if(exchangeId && (!other || other.teacherId!==teacherId || other.subjectId!==selected.subjectId || !selected.teacherId))
    throw Error('같은 교과에서 서로 교환할 두 담당 배당을 선택하세요.');
  return lessons.map(row=>{
    const target=row===selected?teacherId:other&&row===other?selected.teacherId:null;
    if(!target)return row;
    if(row.additionalTeachers?.some(person=>person.teacherId===target))throw Error('새 담당 교원이 이미 이 수업에 참여하고 있습니다.');
    return {...row,teacherId:target};
  });
}
