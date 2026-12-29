"use server";
import {authoringIntegrityErrors} from "@/lib/teaching-authoring";
import {revalidatePath} from "next/cache";
import {lessonTablesSchema} from "@/lib/dynamic-lesson-bridge";
import {teachingDocumentSchema,unitSchema} from "@/lib/teaching";
import {z} from "zod";
import {createClient} from "@/lib/supabase/server";
import {draftSnapshotSchema,dynamicDraftPayloadSchema} from "@/lib/dynamic-teaching-draft";
import type {Result} from "@/lib/models";
const term=z.union([z.literal(1),z.literal(2)]);
async function run<T>(fn:()=>Promise<T>):Promise<Result<T>>{
 try{return {ok:true,data:await fn()};}catch(e){const err=e as {code?:string;message?:string};return {ok:false,error:e instanceof z.ZodError?e.issues[0]?.message??"입력 확인":err.code==="42501"?"담당 계획에 대한 권한이 없습니다.":err.code==="40001"?"다른 곳에서 작성본이 변경되었습니다.":err.code==="PGRST202"||err.code==="42883"?"이 환경에는 동적 작성본 저장 기능이 아직 적용되지 않았습니다.":err.message&&/[가-힣]/.test(err.message)?err.message:"작성본을 처리하지 못했습니다."};}
}
async function client(){const db=await createClient();const {data,error}=await db.auth.getUser();if(error||!data.user)throw Error("다시 로그인해 주세요.");return db;}
export async function readDynamicTeachingDraft(courseId:string,semester:number){
 return run(async()=>{const db=await client();const {data,error}=await db.rpc("read_dynamic_teaching_draft",{target_course:z.uuid().parse(courseId),term:term.parse(semester)});if(error)throw error;return draftSnapshotSchema.parse(data);});
}
export async function saveDynamicTeachingDraft(courseId:string,semester:number,version:number,input:unknown){
 return run(async()=>{const db=await client();const payload=dynamicDraftPayloadSchema.parse(input);const {data,error}=await db.rpc("save_dynamic_teaching_draft",{target_course:z.uuid().parse(courseId),term:term.parse(semester),expected_version:z.number().int().nonnegative().parse(version),payload});if(error)throw error;return draftSnapshotSchema.parse(data);});
}


export async function saveDynamicLessonRelease(courseId:string,semester:number,version:number,draftVersion:number,input:unknown,units:unknown,document?:unknown){
 return run(async()=>{
  const db=await client();const payload=dynamicDraftPayloadSchema.parse(input);
  const scope={target_course:z.uuid().parse(courseId),term:term.parse(semester),expected_version:z.number().int().positive().parse(version),expected_draft:z.number().int().nonnegative().parse(draftVersion),payload};
  const plan=document===undefined?null:teachingDocumentSchema.parse(document);
  if(plan){
    const errors=authoringIntegrityErrors(plan);
    if(errors.length)throw Error(errors[0]);
  }
  const projectedUnits=plan?null:z.array(unitSchema).max(500).parse(units);
  if(projectedUnits){
    for(const u of projectedUnits){
      const keys=new Set<string>();
      for(const l of u.assessment_links??[]){
        const key=`${l.assessment_id}:${l.phase}:${l.stage_id??""}`;
        if(keys.has(key))throw Error("같은 수업·평가 연결이 중복되었습니다.");
        keys.add(key);
      }
    }
  }
  const {data,error}=plan
    ? await db.rpc("save_teaching_document_release",{...scope,plan})
    : await db.rpc("save_dynamic_lesson_release",{...scope,projected_units:projectedUnits});
  if(error)throw error;
  const saved=z.object({draft:draftSnapshotSchema,course_version:z.number().int().positive(),tables:lessonTablesSchema,document:teachingDocumentSchema}).parse(data);
  revalidatePath("/app","layout");
  return saved;
 });
}
