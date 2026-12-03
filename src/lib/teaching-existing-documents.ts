import type { Context, Row } from "./models";

type Candidate=Row<"teaching_courses">;
type Scope={yearId:string;semester:1|2;grade:number;subjectId:string};
type AccessContext=Pick<Context,"workspace"|"userId"|"operations"|"teaching">;
export function canWriteSharedDocument(context:AccessContext,course:Candidate){
  return course.owner_id===context.userId
    || !!context.teaching?.editors.some(editor=>editor.course_id===course.id&&editor.user_id===context.userId)
    || !!context.operations?.directory.some(teacher=>teacher.id===course.teacher_id&&teacher.user_id===context.userId);
}

/** Suggest only already-visible school documents; the server still rechecks after locking. */
export function existingSharedDocument(context:AccessContext,scope:Scope):{course:Candidate;writable:boolean}|null{
  const rank=(course:Candidate)=>Number(canWriteSharedDocument(context,course))*4+
    Number(course.plan_scope==="grade")*2+Number(course.semester===scope.semester);
  const course=context.teaching?.courses.filter(p=>
    p.workspace_id===context.workspace.id&&p.academic_year_id===scope.yearId&&p.visibility==="workspace"&&!p.archived&&
    p.grade===scope.grade&&p.subject_id===scope.subjectId&&(p.semester===0||p.semester===scope.semester))
    .sort((a,b)=>rank(b)-rank(a)||a.id.localeCompare(b.id))[0];
  return course?{course,writable:canWriteSharedDocument(context,course)}:null;
}
