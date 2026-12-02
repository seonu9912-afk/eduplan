import type { Context } from "./models";
import { timetableDocumentSchema } from "./timetable-bridge";
export type TeachingTarget = {
  grade: number;
  semester: number;
  subjectId: string;
  subjectName: string;
  teacherName: string;
  teacherId?: string;
  classIds: string[];
  hours: number;
  unit: string;
  exists: boolean;
  curriculumSource?: "published" | "draft";
  curriculumVersion?: number;
  assignmentState: "confirmed" | "review" | "unavailable";
  assignmentNote: string;
  assignmentPairs: {teacherId:string;classId:string}[];
};
/** Operating-year targets come from the appropriate cohort, not the entire school subject catalog. */
export function curriculumTeachingTargets(c: Context): TeachingTarget[] {
  if (!c.year) return [];
  return c.grades.flatMap(grade=>{
    const cohort=c.year!.year-grade+1;
    const draft=c.plans.find(p=>p.cohort_year===cohort);
    return [1,2].flatMap(semester=>{
      const term=c.semesters.find(t=>t.number===semester);
      // Regular teachers receive only published curriculum snapshots. Managers
      // may also see current draft inputs. Never infer the subject from its name.
      const official=(c.curriculumPublications??[]).filter(p=>p.cohort_year===cohort&&term&&(p.starts_on??p.confirmed_at.slice(0,10))<=term.end_date)
        .sort((a,b)=>(b.starts_on??b.confirmed_at.slice(0,10)).localeCompare(a.starts_on??a.confirmed_at.slice(0,10))||b.confirmed_at.localeCompare(a.confirmed_at)||b.version-a.version)[0];
      const rows=draft?c.hours.filter(h=>h.plan_id===draft.id):official?.hours??[];
      const unit=draft?.unit??official?.unit;
      // An unknown legacy unit is not safely interchangeable with credits.
      if(unit!=="hours"&&unit!=="credits")return [];
      const amounts=new Map<string,number>();
      for(const row of rows.filter(h=>h.grade===grade&&h.semester===semester))amounts.set(row.subject_id,(amounts.get(row.subject_id)??0)+row.hours);
      return [...amounts].flatMap(([subjectId,hours])=>{
        if(hours<=0)return [];
        const subject=c.subjects.find(s=>s.id===subjectId);
        const subjectName=draft?subject?.name:official?.subject_names?.[subjectId]??subject?.name;
        if(!subjectName)return [];
        const assignment=teachingTargetAssignments(c,grade,semester,subjectId);
        const exists=!!c.teaching?.courses.some(p=>!p.archived&&p.grade===grade&&p.subject_id===subjectId&&(p.semester===semester||p.semester===0));
        return [{grade,semester,subjectId,subjectName,...assignment,hours,unit,exists,curriculumSource:draft?"draft" as const:"published" as const,curriculumVersion:draft?.version??official?.version}];
      });
    });
  });
}

// Only a dated, published timetable that covers the whole term may seed a
// course automatically. A current draft or undated publication is reference
// information, not evidence that the same teacher taught a past/future term.
export function teachingTargetAssignments(c:Context,grade:number,semester:number,subjectId:string):Pick<TeachingTarget,"teacherName"|"teacherId"|"classIds"|"assignmentState"|"assignmentNote"|"assignmentPairs"> {
  const term=c.semesters.find(x=>x.number===semester);
  const versions=c.operations?.effectiveTimetables;
  const directory=c.operations?.directory??[];
  const gradeClasses=new Set(c.classes.filter(x=>x.grade===grade).map(x=>x.id));
  const empty=(assignmentNote:string)=>({teacherName:"",classIds:[],assignmentState:"unavailable" as const,assignmentNote,assignmentPairs:[]});
  if(!term||!gradeClasses.size)return empty("학기 또는 학급 정보 확인 필요");
  if(!versions?.length)return empty("해당 학기 적용일이 확인된 시간표 없음");
  const ordered=[...versions].sort((a,b)=>a.starts_on.localeCompare(b.starts_on));
  const first=ordered.findLastIndex(x=>x.starts_on<=term.start_date);
  if(first<0)return empty("학기 시작 시점의 확정 시간표 없음");
  const relevant=ordered.slice(first).filter(x=>x.starts_on<=term.end_date);
  const parsed=relevant.map(x=>timetableDocumentSchema.safeParse(x.document));
  if(parsed.some(x=>!x.success))return empty("확정 시간표 원본 확인 필요");
  const snapshots=parsed.flatMap(x=>x.success?[x.data]:[]);
  if(!snapshots.length||snapshots.some(x=>x.year!==c.year?.year))return empty("시간표 학년도 확인 필요");
  const pairsByVersion=snapshots.map(doc=>{
    let uncertain=false;
    const pairs=new Map<string,{teacherId:string;classId:string}>();
    for(const slot of doc.weekly.filter(x=>x.subjectId===subjectId)){
      if(slot.scope==="group"){
        const group=doc.groups.find(g=>g.id===slot.scopeId);
        if(!group||group.classIds.some(id=>gradeClasses.has(id)))uncertain=true;
        continue;
      }
      if(!gradeClasses.has(slot.scopeId))continue;
      const matches=directory.filter(t=>t.id===slot.teacherId||!!slot.teacherId&&t.user_id===slot.teacherId);
      if(matches.length!==1||!matches[0].active){uncertain=true;continue;}
      const teacherId=matches[0].id;
      pairs.set(teacherId+":"+slot.scopeId,{teacherId,classId:slot.scopeId});
    }
    return {uncertain,pairs:[...pairs.values()].sort((a,b)=>(a.teacherId+":"+a.classId).localeCompare(b.teacherId+":"+b.classId))};
  });
  const union=new Map<string,{teacherId:string;classId:string}>();
  for(const row of pairsByVersion)for(const pair of row.pairs)union.set(pair.teacherId+":"+pair.classId,pair);
  const assignmentPairs=[...union.values()];
  const teacherIds=[...new Set(assignmentPairs.map(p=>p.teacherId))];
  const teacherName=teacherIds.map(id=>directory.find(t=>t.id===id)?.display_name??"").filter(Boolean).join(", ");
  const stable=pairsByVersion.every(row=>JSON.stringify(row.pairs)===JSON.stringify(pairsByVersion[0].pairs));
  const confirmed=stable&&assignmentPairs.length>0&&!pairsByVersion.some(row=>row.uncertain);
  return {
    teacherName,assignmentPairs,
    teacherId:confirmed&&teacherIds.length===1?teacherIds[0]:undefined,
    classIds:confirmed&&teacherIds.length===1?[...new Set(assignmentPairs.map(p=>p.classId))]:[],
    assignmentState:confirmed?"confirmed":"review",
    assignmentNote:!assignmentPairs.length?"학급별 담당 교사 연결 확인 필요":!confirmed?"학기 중 변경·미연결 또는 선택 과목/그룹 확인 필요":teacherIds.length>1?"복수 담당 교사 · 공통 계획 및 학급 범위 확인 필요":"해당 학기 확정 시간표 기준",
  };
}


export type TeacherPlanTarget = {
  target: TeachingTarget;
  teacherId: string;
  teacherName: string;
  classIds: string[];
  coveredClassIds: string[];
  courseIds: string[];
  state: "linked" | "partial" | "unlinked" | "review";
};
// A personal target is a projection of the existing curriculum and published
// assignments, not a second teacher-assignment database. Existing author and
// editor relationships are respected; course names alone are never matched.
export function teacherPlanTargets(c:Context,targets:TeachingTarget[],teacherId:string):TeacherPlanTarget[] {
  const teacher=c.operations?.directory.find(t=>t.id===teacherId&&t.active);
  if(!teacher)return [];
  const data=c.teaching;
  return targets.flatMap(target=>{
    const classIds=[...new Set(target.assignmentPairs.filter(p=>p.teacherId===teacher.id).map(p=>p.classId))];
    if(!classIds.length)return [];
    const candidates=(data?.courses??[]).filter(p=>{
      if(p.archived||p.grade!==target.grade||p.subject_id!==target.subjectId||(p.semester!==0&&p.semester!==target.semester))return false;
      const editor=!!teacher.user_id&&!!data?.editors.some(e=>e.course_id===p.id&&e.user_id===teacher.user_id);
      const owner=!!teacher.user_id&&p.owner_id===teacher.user_id;
      const primary=p.teacher_id===teacher.id;
      return owner||(p.visibility==="workspace"&&(primary||editor));
    });
    const linked=candidates.filter(p=>data?.classes.some(l=>l.course_id===p.id&&classIds.includes(l.class_id)));
    const coveredClassIds=classIds.filter(id=>linked.some(p=>data?.classes.some(l=>l.course_id===p.id&&l.class_id===id)));
    const state:TeacherPlanTarget["state"]=target.assignmentState!=="confirmed"?"review":coveredClassIds.length===classIds.length?"linked":coveredClassIds.length?"partial":"unlinked";
    return [{target,teacherId:teacher.id,teacherName:teacher.display_name,classIds,coveredClassIds,courseIds:linked.map(p=>p.id),state}];
  });
}
export function myTeachingTargets(c:Context,targets=curriculumTeachingTargets(c)):TeacherPlanTarget[] {
  const matches=(c.operations?.directory??[]).filter(t=>t.active&&t.user_id===c.userId);
  return matches.length===1?teacherPlanTargets(c,targets,matches[0].id):[];
}


/** Recommend only account-linked teachers whose full assigned class range is
 * included in this shared plan. Annual plans grant access to both semesters,
 * so recommendations require consistent coverage in both terms. */
export function sharedPlanEditorSuggestions(c:Context,course:NonNullable<Context["teaching"]>["courses"][number],targets=curriculumTeachingTargets(c)){
  if(course.archived||course.visibility!=="workspace"||!course.subject_id)return [];
  const terms=course.semester===0?[1,2]:[course.semester];
  const relevant=terms.map(semester=>targets.find(t=>t.grade===course.grade&&t.semester===semester&&t.subjectId===course.subject_id));
  if(relevant.some(t=>!t||t.assignmentState!=="confirmed"))return [];
  const classes=new Set(c.teaching?.classes.filter(l=>l.course_id===course.id).map(l=>l.class_id));
  const members=new Set(c.members.map(m=>m.user_id));
  const directory=c.operations?.directory??[];
  return directory.flatMap(t=>{
    if(!t.active||!t.user_id||t.user_id===course.owner_id||t.id===course.teacher_id||!members.has(t.user_id))return [];
    if(directory.filter(d=>d.active&&d.user_id===t.user_id).length!==1)return [];
    const assigned=relevant.map(target=>[...new Set(target!.assignmentPairs.filter(p=>p.teacherId===t.id).map(p=>p.classId))]);
    if(assigned.some(ids=>!ids.length||ids.some(id=>!classes.has(id))))return [];
    return [{userId:t.user_id,teacherId:t.id,teacherName:t.display_name,classIds:[...new Set(assigned.flat())]}];
  });
}
export function sharedPlanSetupTarget(target:TeachingTarget):TeachingTarget|null{
  const teacherIds=new Set(target.assignmentPairs.map(p=>p.teacherId));
  if(target.exists||target.assignmentState!=="confirmed"||teacherIds.size<2)return null;
  return {...target,teacherId:undefined,classIds:[...new Set(target.assignmentPairs.map(p=>p.classId))],assignmentNote:"복수 담당 공통 계획 · 대표 교사와 공동작성자를 직접 확인"};
}

// Suggestions are optional; no separate assignment or account privilege is created.
export function selfServiceTeachingTargets(c:Context,targets=curriculumTeachingTargets(c)):TeachingTarget[]{
 return myTeachingTargets(c,targets).filter(r=>r.target.assignmentState==="confirmed"&&r.state==="unlinked"&&!r.courseIds.length).flatMap(r=>{
  // Do not suggest duplicate class coverage in any visible shared plan. A
  // teacher may still open the existing plan or deliberately create manually.
  const overlaps=c.teaching?.courses.some(p=>!p.archived&&p.visibility==="workspace"&&p.grade===r.target.grade&&p.subject_id===r.target.subjectId&&(p.semester===0||p.semester===r.target.semester)&&(p.plan_scope==="grade"||c.teaching?.classes.some(l=>l.course_id===p.id&&r.classIds.includes(l.class_id))));
  return overlaps?[]:[{...r.target,teacherId:r.teacherId,teacherName:r.teacherName,classIds:r.classIds,assignmentPairs:r.target.assignmentPairs.filter(p=>p.teacherId===r.teacherId)}];
 });
}

// Setup suggestions are not curriculum targets. In particular, a timetable
// assignment cannot establish the curriculum's required semester hours.
export type TeachingSetupTarget = Pick<TeachingTarget,
  "grade"|"semester"|"subjectId"|"subjectName"|"teacherName"|"teacherId"|"classIds"|
  "assignmentState"|"assignmentNote"|"assignmentPairs"> & { setupSource?: "timetable" };

export function teachingSetupSuggestions(c:Context):TeachingSetupTarget[]{
  const curriculum=curriculumTeachingTargets(c);
  const normal=selfServiceTeachingTargets(c,curriculum);
  const me=(c.operations?.directory??[]).filter(t=>t.active&&t.user_id===c.userId);
  if(me.length!==1||!c.year)return normal;
  const teacher=me[0];
  const covered=new Set(curriculum.map(t=>t.grade+":"+t.semester+":"+t.subjectId));
  const subjectIds=new Set<string>();
  for(const v of c.operations?.effectiveTimetables??[]){
    const parsed=timetableDocumentSchema.safeParse(v.document);
    if(parsed.success&&parsed.data.year===c.year.year)
      for(const slot of parsed.data.weekly)if(slot.scope==="class")subjectIds.add(slot.subjectId);
  }
  const independent:TeachingSetupTarget[]=[];
  for(const grade of c.grades)for(const semester of [1,2])for(const subjectId of subjectIds){
    if(covered.has(grade+":"+semester+":"+subjectId))continue;
    const subject=c.subjects.find(s=>s.id===subjectId);
    if(!subject)continue; // Never create a second subject identity from a label.
    const assignment=teachingTargetAssignments(c,grade,semester,subjectId);
    if(assignment.assignmentState!=="confirmed")continue;
    const pairs=assignment.assignmentPairs.filter(p=>p.teacherId===teacher.id);
    const classIds=[...new Set(pairs.map(p=>p.classId))];
    if(!classIds.length)continue;
    // Existing common plans or overlapping shared plans must be opened or
    // reviewed, not silently duplicated. Also suppress the user's own plans.
    if(c.teaching?.courses.some(p=>!p.archived&&p.grade===grade&&p.subject_id===subjectId&&
      (p.semester===semester||p.semester===0)&&
      (p.owner_id===c.userId||(p.visibility==="workspace"&&(p.plan_scope==="grade"||
        c.teaching?.classes.some(l=>l.course_id===p.id&&classIds.includes(l.class_id)))))))continue;
    independent.push({grade,semester,subjectId,subjectName:subject.name,teacherId:teacher.id,
      teacherName:teacher.display_name,classIds,assignmentPairs:pairs,assignmentState:"confirmed",
      assignmentNote:"확정 시간표 기준 · 교육과정 편성 시수 미연계",setupSource:"timetable"});
  }
  return [...normal,...independent].sort((a,b)=>a.grade-b.grade||a.semester-b.semester||a.subjectName.localeCompare(b.subjectName,"ko"));
}

/** A grade-common plan's stored scope is intentionally reviewed before changing it.
 * Historic publications/submissions must not be rewritten when the roster grows. */
export function missingGradeCommonClasses(
  classes:readonly {id:string;grade:number;class_number:number}[],
  links:readonly {course_id:string;class_id:string}[],
  course:{id:string;grade:number;plan_scope?:string;archived?:boolean},
){
  if(course.plan_scope!=="grade"||course.archived)return [];
  const linked=new Set(links.filter(l=>l.course_id===course.id).map(l=>l.class_id));
  return classes.filter(cl=>cl.grade===course.grade&&!linked.has(cl.id)).sort((a,b)=>a.class_number-b.class_number);
}
