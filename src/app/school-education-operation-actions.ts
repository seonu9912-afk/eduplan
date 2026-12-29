"use server";
import {z} from "zod";
import {educationEventSnapshotSchema,educationEventDraftSchema} from "@/lib/education-event-links";
import {educationProgressSnapshotSchema} from "@/lib/education-school-progress";
import {revalidatePath} from "next/cache";
import {createClient} from "@/lib/supabase/server";
import {schoolEducationOperationPlanSchema,schoolEducationRequirementsSchema,checkOperationPlan} from "@/lib/school-education-requirements";
import type {Result} from "@/lib/models";
const snapshot=z.object({version:z.number().int().nonnegative(),plan:schoolEducationOperationPlanSchema.nullable(),catalog:schoolEducationRequirementsSchema.nullable(),latest_requirement_version:z.number().int().nonnegative()});
async function run<T>(fn:()=>Promise<T>):Promise<Result<T>>{try{return {ok:true,data:await fn()};}catch(err){if(err instanceof z.ZodError)return {ok:false,error:err.issues[0]?.message??"입력 내용을 확인하세요."};const e=err as {code?:string;message?:string};return {ok:false,error:e.code==="42501"?"학교 운영계획 권한이 없습니다.":e.code==="40001"?"기준 또는 운영계획이 변경되었습니다. 최신 자료를 확인하세요.":e.code==="PGRST202"||e.code==="42883"?"공동 운영계획 저장 기능이 아직 설치되지 않았습니다.":e.message&&/[가-힣]/.test(e.message)?e.message:"운영계획을 처리하지 못했습니다."};}}
async function client(){const db=await createClient();const {data,error}=await db.auth.getUser();if(error||!data.user)throw Error("다시 로그인해 주세요.");return db;}
export async function readSchoolEducationOperation(workspace:string,yearId:string){
 return run(async()=>{const db=await client();const {data,error}=await db.rpc("read_school_education_operation",{target:z.uuid().parse(workspace),year_id:z.uuid().parse(yearId)});if(error)throw error;const s=snapshot.parse(data);if(s.plan&&s.catalog){checkOperationPlan(s.plan,s.catalog,s.plan.requirement_version);if(s.plan.requirement_version===null)throw Error("저장 기준 버전이 없습니다.");}else if(s.version!==0||s.plan||s.catalog)throw Error("저장된 운영계획이 올바르지 않습니다.");return s;});
}
export async function saveSchoolEducationOperation(workspace:string,yearId:string,expectedVersion:number,input:unknown){
 return run(async()=>{const db=await client();const payload=schoolEducationOperationPlanSchema.parse(input);if(payload.requirement_version===null)throw Error("학교에 저장된 교육 의무 기준을 먼저 불러오세요.");if(new TextEncoder().encode(JSON.stringify(payload)).length>4500000)throw Error("운영계획 크기를 줄이세요.");const {data,error}=await db.rpc("save_school_education_operation",{target:z.uuid().parse(workspace),year_id:z.uuid().parse(yearId),expected_version:z.number().int().nonnegative().parse(expectedVersion),payload});if(error)throw error;revalidatePath("/app","layout");return z.number().int().positive().parse(data);});
}

export async function readSchoolEducationProgress(workspace:string,yearId:string){
 return run(async()=>{const db=await client();const {data,error}=await db.rpc("read_school_education_progress",{target:z.uuid().parse(workspace),year_id:z.uuid().parse(yearId)});if(error)throw error;return educationProgressSnapshotSchema.parse(data);});
}

export async function readSchoolEducationEvents(workspace:string,yearId:string){
 return run(async()=>{const db=await client();const {data,error}=await db.rpc("read_school_education_events",{target:z.uuid().parse(workspace),year_id:z.uuid().parse(yearId)});if(error)throw error;return educationEventSnapshotSchema.parse(data);});
}
export async function saveSchoolEducationEvents(workspace:string,yearId:string,expectedVersion:number,input:unknown){
 return run(async()=>{const db=await client();const payload=educationEventDraftSchema.parse(input);if(new TextEncoder().encode(JSON.stringify(payload)).length>4500000)throw Error("교육활동 연계 자료 크기를 줄이세요.");const {data,error}=await db.rpc("save_school_education_events",{target:z.uuid().parse(workspace),year_id:z.uuid().parse(yearId),expected_version:z.number().int().nonnegative().parse(expectedVersion),payload});if(error)throw error;revalidatePath("/app","layout");return z.number().int().positive().parse(data);});
}
