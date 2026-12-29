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
  if(block.preserved?.[offset])return {...block.preserved[offset],weekday,period};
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

// For placed lessons aggregate within a single slot. For allocations, parallel
// rows represent the same weekly hours only inside an explicit split bundle.
export function lessonHours(plan, lessons) {
  const teacherOccupancy = new Map(), teacherCredit = new Map(), classHours = new Map(), groupHours = new Map();
  const classSubjects = new Map(), splits = new Map();
  let operations = 0;
  const add = (map, id, hours) => map.set(id, (map.get(id) || 0) + hours);
  function addClass(classId, hours, subjectId) {
    add(classHours,classId,hours);
    if (!classSubjects.has(classId)) classSubjects.set(classId,new Map());
    if (subjectId) add(classSubjects.get(classId),subjectId,hours);
  }
  for (const lesson of lessons) {
    const hours = lesson.hours ?? 1;
    operations += hours;
    for (const person of lessonParticipants(lesson)) {
      if (person.occupies) add(teacherOccupancy,person.teacherId,hours);
      add(teacherCredit,person.teacherId,hours * person.credit);
    }
    const target = lessonTarget(plan,lesson);
    if (target.groupId) add(groupHours,target.groupId,hours);
    for (const classId of target.classIds) {
      if (!target.split) { addClass(classId,hours,lesson.subjectId); continue; }
      if (!target.split.exclusive || target.split.coverage !== 'full') continue;
      const key = JSON.stringify([classId,target.split.bundleId,lesson.date ?? lesson.weekday,lesson.period]);
      if (!splits.has(key)) splits.set(key,{classId,bundle:target.split.bundleId,groups:new Map(),subjects:new Map()});
      const split = splits.get(key);
      add(split.groups,target.groupId,hours);
      if (!split.subjects.has(lesson.subjectId)) split.subjects.set(lesson.subjectId,new Map());
      add(split.subjects.get(lesson.subjectId),target.groupId,hours);
    }
  }
  for (const split of splits.values()) {
    const members = (plan.groups || []).filter(g => g.classIds.includes(split.classId) && plan.groupSplits?.[g.id]?.bundleId === split.bundle);
    if (!members.length || members.some(g=>!plan.groupSplits[g.id].exclusive || plan.groupSplits[g.id].coverage !== 'full')) continue;
    const commonHours = counts => Math.min(...members.map(g=>counts.get(g.id)||0));
    addClass(split.classId, commonHours(split.groups));
    for (const [subjectId,groups] of split.subjects) {
      const hours=commonHours(groups);
      if (hours) add(classSubjects.get(split.classId),subjectId,hours);
    }
  }
  return {operations,teacherOccupancy,teacherCredit,classHours,groupHours,classSubjects};
}

// Full classes reserve every subgroup. Two different partitions of a class
// may overlap; reserve an additional resource for each incompatible pair.
export function audienceResources(plan,lesson) {
  const target=lessonTarget(plan,lesson);
  if (!plan.groupSplits || !Object.keys(plan.groupSplits).length) return target.classIds;
  const resources=[];
  for (const classId of target.classIds) {
    const peers=(plan.groups||[]).filter(g=>g.classIds.includes(classId) && plan.groupSplits[g.id]?.exclusive);
    if (!target.split?.exclusive) {
      resources.push(JSON.stringify([classId]),...peers.map(g=>JSON.stringify([classId,g.id])));
      continue;
    }
    resources.push(JSON.stringify([classId,target.groupId]));
    for(const peer of peers) {
      if(plan.groupSplits[peer.id].bundleId!==target.split.bundleId)
        resources.push(JSON.stringify([classId,...[target.groupId,peer.id].sort()]));
    }
  }
  return resources;
}

export function withinGradePeriods(plan,config,lesson,day,period) {
  if (!config.gradePeriods?.length) return true;
  return lessonTarget(plan,lesson).classIds.every(id=>{
    const grade=plan.classes.find(c=>c.id===id)?.grade;
    const range=config.gradePeriods.find(r=>r.grade===grade && r.weekday===day);
    return !range || (range.start<=period && period<=range.end);
  });
}

export function roomCapacity(config,room) {
  return config.roomCapacities?.[room] ?? 1;
}

export function resourceConflicts(plan,config,slots) {
  const occupied=new Map(), conflicts=new Set();
  for (const slot of slots) {
    function reserve(type,id,capacity) {
      const key=JSON.stringify([slot.date ?? slot.weekday,slot.period,type,id]);
      if (!occupied.has(key)) occupied.set(key,[]);
      const rows=occupied.get(key);
      rows.push(slot);
      if(rows.length>capacity) for(const row of rows) conflicts.add(row);
    }
    for(const id of audienceResources(plan,slot)) reserve('class',id,1);
    for(const id of occupiedTeachers(slot)) reserve('teacher',id,1);
    if(slot.room) reserve('room',slot.room,roomCapacity(config,slot.room));
  }
  return conflicts;
}
