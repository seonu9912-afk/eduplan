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
  assignmentState: "confirmed" | "review" | "unavailable";
  assignmentNote: string;
  assignmentPairs: {teacherId:string;classId:string}[];
};
/** Operating-year targets come from the appropriate cohort, not the entire school subject catalog. */
export function curriculumTeachingTargets(c: Context): TeachingTarget[] {
  if (!c.year) return [];
  return c.grades.flatMap((grade) => {
    const plan = c.plans.find(
      (p) => p.cohort_year === c.year!.year - grade + 1,
    );
    if (!plan) return [];
    return [1, 2].flatMap((semester) =>
      c.subjects.flatMap((subject) => {
        const hours = c.hours
          .filter(
            (h) =>
              h.plan_id === plan.id &&
              h.grade === grade &&
              h.semester === semester &&
              h.subject_id === subject.id,
          )
          .reduce((n, h) => n + h.hours, 0);
        if (hours <= 0) return [];
        const assignment=teachingTargetAssignments(c,grade,semester,subject.id);
        const exists = !!c.teaching?.courses.some(
          (course) =>
            !course.archived &&
            course.grade === grade &&
            course.subject_id === subject.id &&
            (course.semester === semester || course.semester === 0),
        );
        return [
          {
            grade,
            semester,
            subjectId: subject.id,
            subjectName: subject.name,
            ...assignment,
            hours,
            unit: plan.unit,
            exists,
          },
        ];
      }),
    );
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
