"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { requirePlanPermission } from "@/lib/plan-permissions.server";
import { getWorkspaceContext } from "@/lib/data";
import { getOperationsData } from "@/lib/operations-data";
import { caseRegistrySchema } from "@/lib/daily-operations-cases";
import { savedDailyDraftSchema } from "@/lib/daily-operations-drafts";
import { dailyBatchHistorySchema, dailyPublicationReview, type DailyBatchHistory } from "@/lib/daily-operations-publication";
import type { Json } from "@/lib/database.types";
import type { Result } from "@/lib/models";

const scopeSchema=z.object({ workspaceId:z.uuid(),yearId:z.uuid() });
const batchSchema=scopeSchema.extend({id:z.uuid()});
const commitSchema=batchSchema.extend({year:z.number().int(),version:z.number().int().positive()});
function errorText(error:unknown) {
  if (error instanceof Error) return error.message;
  if (error && typeof error==="object" && "code" in error && error.code==="40001") return "최신 시간표나 조정안이 변경됐어요. 다시 불러온 뒤 확인하세요.";
  return "일과 확정 자료를 처리하지 못했어요. 권한이나 변경 내역을 확인하세요.";
}

export async function listDailyOperationBatches(input:unknown):Promise<Result<DailyBatchHistory[]>> {
  try {
    const {workspaceId,yearId}=scopeSchema.parse(input),db=await createClient();
    await requirePlanPermission(db,workspaceId,"timetable");
    const result=await db.rpc("list_daily_operation_batches",{target:workspaceId,year_id:yearId});
    if(result.error) throw result.error;
    return {ok:true,data:z.array(dailyBatchHistorySchema).parse(result.data)};
  } catch(error){return {ok:false,error:errorText(error)};}
}
export async function commitDailyOperationBatch(input:unknown):Promise<Result> {
  try {
    const {workspaceId,yearId,id,year,version}=commitSchema.parse(input),db=await createClient();
    await requirePlanPermission(db,workspaceId,"timetable");
    const {data:stamp,error:stampError}=await db.rpc("planning_source_stamp",{target:workspaceId,year_id:yearId});
    if(stampError || !stamp) throw Error("학교 운영 자료의 버전을 확인할 수 없어요.");
    const official=await getWorkspaceContext(workspaceId,String(year),"timetable",true);
    if(official.year?.id!==yearId) throw Error("같은 학년도의 조정안만 확정할 수 있어요.");
    official.operations=await getOperationsData(official,"timetable",true);
    const records=await db.rpc("list_daily_operation_drafts",{target:workspaceId,year_id:yearId});
    if(records.error) throw records.error;
    const raw=z.array(z.unknown()).parse(records.data).find(row=>
      row && typeof row==="object" && "id" in row && row.id===id);
    const saved=savedDailyDraftSchema.parse(raw);
    if(saved.version!==version) throw Error("다른 곳에서 저장한 변경이 있어요. 저장 목록을 다시 불러오세요.");
    const registry=await db.rpc("daily_case_registry",{target:workspaceId,year_id:yearId});
    if(registry.error) throw registry.error;
    const review=dailyPublicationReview(official,saved.payload,new Date(),caseRegistrySchema.parse(registry.data).cases.map(row=>row.input));
    if(!review.publicationId) throw Error("확정 시간표가 있는 조정안만 공유할 수 있어요.");
    const result=await db.rpc("commit_daily_operation_batch",{target:workspaceId,year_id:yearId,batch_id:id,version_no:version,
      publication:review.publicationId,expected_stamp:stamp,after_days:JSON.parse(JSON.stringify(review.after)) as Json});
    if(result.error) throw result.error;
    revalidatePath("/app","layout");
    return {ok:true,data:undefined};
  } catch(error){return {ok:false,error:errorText(error)};}
}
export async function restoreDailyOperationBatch(input:unknown):Promise<Result> {
  try {
    const {workspaceId,yearId,id}=batchSchema.parse(input),db=await createClient();
    await requirePlanPermission(db,workspaceId,"timetable");
    const {data:stamp,error:stampError}=await db.rpc("planning_source_stamp",{target:workspaceId,year_id:yearId});
    if(stampError || !stamp) throw Error("학교 운영 자료의 버전을 확인할 수 없어요.");
    const result=await db.rpc("restore_daily_operation_batch",{target:workspaceId,year_id:yearId,batch_id:id,expected_stamp:stamp});
    if(result.error) throw result.error;
    revalidatePath("/app","layout");
    return {ok:true,data:undefined};
  } catch(error){return {ok:false,error:errorText(error)};}
}
