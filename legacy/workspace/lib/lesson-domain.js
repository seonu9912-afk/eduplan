// teacherId remains the canonical primary teacher for existing clients.
export function lessonParticipants(lesson) {
  const lead = lesson.teacherId ? [{
    teacherId: lesson.teacherId, role: 'lead', occupies: true, credit: 1, absence: 'replace',
    ...lesson.leadPolicy,
  }] : [];
  return [...lead, ...(lesson.additionalTeachers || [])];
}

export function occupiedTeachers(lesson) {
  return lessonParticipants(lesson).filter(person => person.occupies).map(person => person.teacherId);
}

export function lessonTarget(plan, lesson) {
  if (lesson.scope === 'class') return {kind:'class', classIds:[lesson.scopeId]};
  const group = plan.groups?.find(item => item.id === lesson.scopeId);
  const split = plan.groupSplits?.[lesson.scopeId];
  return {
    kind: split ? 'split' : 'group',
    classIds: [...new Set(group?.classIds || [])],
    groupId: lesson.scopeId,
    split,
  };
}

// Preserve historical auto IDs. The index identifies an occurrence within the
// allocation, independent of the weekday/period selected by either solver.
export function scheduledLesson(block, offset, weekday, period) {
  const row = block.row;
  return {
    id: `auto-${row.id}-${block.index}-${offset}`, allocationId: row.id,
    scope: row.scope, scopeId: row.scopeId, subjectId: row.subjectId,
    teacherId: row.teacherId || '', room: row.room || '', weekday, period, source: 'auto',
    blockIndex: block.index, blockOffset: offset, blockLength: block.length,
    ...(row.syncKey ? {syncKey:row.syncKey} : {}),
    ...(row.additionalTeachers ? {additionalTeachers:row.additionalTeachers} : {}),
    ...(row.leadPolicy ? {leadPolicy:row.leadPolicy} : {}),
  };
}

export function lessonIdentity(slot) {
  return {
    unitId: slot.unitId || slot.id,
    ...(slot.allocationId ? {allocationId:slot.allocationId} : {}),
    ...(slot.blockIndex != null ? {blockIndex:slot.blockIndex, blockOffset:slot.blockOffset, blockLength:slot.blockLength} : {}),
    ...(slot.syncKey ? {syncKey:slot.syncKey} : {}),
  };
}
