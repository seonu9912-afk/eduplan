"use server";
import {z} from "zod";
import {revalidatePath} from "next/cache";
import {createClient} from "@/lib/supabase/server";
import {schoolEducationRequirementsSchema} from "@/lib/school-education-requirements";
import type {Result} from "@/lib/models";
const scope=z.object({workspace:z.uuid(),yearId:z.uuid()});
const version=z.number().int().nonnegative();
const snapshot=z.object({version,settings:schoolEducationRequirementsSchema.nullable(),updated_at:z.string().nullable()}).refine(v=>v.version===0?v.settings===null&&v.updated_at===null:v.settings!==null&&v.updated_at!==null);
const versions=z.array(z.object({version:z.number().int().positive(),updated_at:z.string(),updated_by:z.uuid()}));
async function client(){const db=await createClient();const {data,error}=await db.auth.getUser();if(error||!data.user)throw Error("다시 로그인해 주세요.");return db;}
async function run<T>(fn:()=>Promise<T>):Promise<Result<T>>{
 try{return {ok:true,data:await fn()};}catch(err){
  if(err instanceof z.ZodError)return {ok:false,error:err.issues[0]?.message??"교육 의무 기준을 확인하세요."};
  const e=err as {code?:string;message?:string};
  return {ok:false,error:e.code==="42501"?"교육 의무 기준에 대한 권한이 없습니다.":e.code==="40001"?"다른 담당자가 먼저 변경했습니다. 작성본을 내보낸 뒤 최신 기준과 비교하세요.":e.code==="PGRST202"||e.code==="42883"?"이 환경에는 교육 의무 공동 저장 기능이 아직 설치되지 않았습니다.":e.message&&/[가-힣]/.test(e.message)?e.message:"교육 의무 기준을 처리하지 못했습니다."};
 }
}
export async function readSchoolEducationRequirements(workspace:string,yearId:string,revision?:number){
 return run(async()=>{const s=scope.parse({workspace,yearId});const db=await client();const {data,error}=await db.rpc("read_school_education_requirements",{target:s.workspace,year_id:s.yearId,...(revision===undefined?{}:{revision:version.parse(revision)})});if(error)throw error;return snapshot.parse(data);});
}
export async function listSchoolEducationRequirementVersions(workspace:string,yearId:string){
 return run(async()=>{const s=scope.parse({workspace,yearId});const db=await client();const {data,error}=await db.rpc("list_school_education_requirement_versions",{target:s.workspace,year_id:s.yearId});if(error)throw error;return versions.parse(data);});
}
export async function saveSchoolEducationRequirements(workspace:string,yearId:string,expectedVersion:number,input:unknown){
 return run(async()=>{const s=scope.parse({workspace,yearId});const payload=schoolEducationRequirementsSchema.parse(input);if(new TextEncoder().encode(JSON.stringify(payload)).length>4500000)throw Error("교육 의무 기준 작성본의 크기를 줄이세요.");const db=await client();const {data,error}=await db.rpc("save_school_education_requirements",{target:s.workspace,year_id:s.yearId,expected_version:version.parse(expectedVersion),payload});if(error)throw error;revalidatePath("/app","layout");return z.number().int().positive().parse(data);});
}
