"use server";
import {z} from "zod";
import {revalidatePath} from "next/cache";
import {createClient} from "@/lib/supabase/server";
import {templateCatalogSchema} from "@/lib/teaching-template-catalog";
import {teachingRequestInput,teachingRequestSchema} from "@/lib/teaching-writing-request";
import type {Result} from "@/lib/models";
const scope=z.object({workspace:z.uuid(),yearId:z.uuid()});
const revision=z.number().int().nonnegative();
const snapshot=z.object({version:revision,settings:templateCatalogSchema.nullable(),updated_at:z.string().nullable()});
const history=z.array(z.object({version:revision,updated_at:z.string(),updated_by:z.uuid()}));
const knownPermissionMessages=new Set([
 "학교 공유 계획을 작성하려면 본인 교원 명부 연결을 확인하세요. 개인 문서는 별도로 작성할 수 있습니다.",
 "이미 학교 공유 문서가 있습니다. 기존 작성자에게 공동작성 권한을 요청하세요.",
 "학교 작성 요청을 열 권한이 없습니다.",
 "학교 작성 요청을 조회할 권한이 없습니다.",
 "학교 작성 요청을 배부할 권한이 없습니다.",
 "학교 작성 문서 배부 권한이 없습니다.",
]);

async function client(){const db=await createClient();const {data,error}=await db.auth.getUser();if(error||!data.user)throw Error("다시 로그인해 주세요.");return db;}
async function run<T>(fn:()=>Promise<T>):Promise<Result<T>>{
  try{return {ok:true,data:await fn()};}catch(error){
    if(error instanceof z.ZodError)return {ok:false,error:error.issues[0]?.message??"양식을 확인하세요."};
    const e=error as {code?:string;message?:string};
    return {ok:false,error:e.code==="42501"?(e.message && knownPermissionMessages.has(e.message)?e.message:"학교 양식 관리 권한이 없습니다."):e.code==="40001"?"다른 담당자가 양식을 변경했습니다. 최신 버전을 확인하세요.":e.code==="PGRST202"||e.code==="42883"?"이 환경에 동적 양식 저장 DB 기능이 아직 적용되지 않았습니다.":e.message&&/[가-힣]/.test(e.message)?e.message:"양식 처리에 실패했습니다."};
  }
}
export async function readTeachingTemplateCatalog(workspace:string,yearId:string,version?:number){
 return run(async()=>{const s=scope.parse({workspace,yearId});const db=await client();const {data,error}=await db.rpc("read_teaching_template_catalog",{target:s.workspace,year_id:s.yearId,...(version===undefined?{}:{revision:revision.parse(version)})});if(error)throw error;return snapshot.parse(data);});
}
export async function listTeachingTemplateVersions(workspace:string,yearId:string){
 return run(async()=>{const s=scope.parse({workspace,yearId});const db=await client();const {data,error}=await db.rpc("list_teaching_template_catalog_versions",{target:s.workspace,year_id:s.yearId});if(error)throw error;return history.parse(data);});
}
export async function saveTeachingTemplateCatalog(workspace:string,yearId:string,expectedVersion:number,input:unknown){
 return run(async()=>{const s=scope.parse({workspace,yearId});const payload=templateCatalogSchema.parse(input);if(new TextEncoder().encode(JSON.stringify(payload)).length>4500000)throw Error("양식 설정 크기를 줄이세요.");const db=await client();const {data,error}=await db.rpc("save_teaching_template_catalog",{target:s.workspace,year_id:s.yearId,expected_version:revision.parse(expectedVersion),payload});if(error)throw error;revalidatePath("/app","layout");return z.number().int().positive().parse(data);});
}

const recipient=z.object({semester:z.union([z.literal(1),z.literal(2)]),grade:z.number().int().min(1).max(6),subjectId:z.uuid(),teacherId:z.uuid()}).strict();
const deliveryResult=z.object({created:z.array(z.object({semester:z.number(),grade:z.number(),subjectId:z.uuid(),courseId:z.uuid()})),skipped:z.array(z.object({semester:z.number(),grade:z.number(),subjectId:z.uuid(),reason:z.string()}))});
export async function distributeTeachingDocuments(workspace:string,yearId:string,expectedVersion:number,input:unknown){
 return run(async()=>{const s=scope.parse({workspace,yearId});const recipients=z.array(recipient).min(1).max(100).parse(input);
 const db=await client();const {data,error}=await db.rpc("distribute_teaching_documents",{target:s.workspace,year_id:s.yearId,expected_version:z.number().int().positive().parse(expectedVersion),recipients});if(error)throw error;
 const result=deliveryResult.parse(data);revalidatePath("/app","layout");return result;});
}

export async function publishTeachingRequest(workspace:string,yearId:string,input:unknown){
 return run(async()=>{const s=scope.parse({workspace,yearId});const payload=teachingRequestInput.parse(input);const db=await client();const {data,error}=await db.rpc("publish_teaching_request",{target:s.workspace,year_id:s.yearId,payload});if(error)throw error;revalidatePath("/app","layout");return z.uuid().parse(data);});
}
export async function listTeachingRequests(workspace:string,yearId:string){
 return run(async()=>{const s=scope.parse({workspace,yearId});const db=await client();const {data,error}=await db.rpc("list_teaching_requests",{target:s.workspace,year_id:s.yearId});if(error)throw error;return z.array(teachingRequestSchema).parse(data);});
}
export async function startTeachingRequest(workspace:string,yearId:string,requestId:string,grade:number,subjectId:string){
 return run(async()=>{const s=scope.parse({workspace,yearId});const db=await client();const {data,error}=await db.rpc("start_teaching_request",{target:s.workspace,year_id:s.yearId,request_id:z.uuid().parse(requestId),grade:z.number().int().min(1).max(6).parse(grade),subject_id:z.uuid().parse(subjectId)});if(error)throw error;revalidatePath("/app","layout");return z.uuid().parse(data);});
}
