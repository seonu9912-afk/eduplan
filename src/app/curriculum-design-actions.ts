"use server";
import { planningActionError } from "../lib/planning-action-error";
import { requirePlanPermission } from "@/lib/plan-permissions.server";

import { curriculumLayoutSchema } from "@/lib/curriculum-layout";
import { tablePresentationSchema } from "@/lib/dynamic-table-presentation";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { uuid } from "@/lib/domain";
import { type CurriculumDocument } from "@/lib/curriculum-design";
import type { Result } from "@/lib/models";
import type { Json } from "@/lib/database.types";

const idOnly = z.object({ planId: uuid });
const cellValueSchema = z.union([
  z.string().max(300),
  z.array(z.string().max(80)).max(1),
  z.number().finite(),
  z.null(),
]);

const newEntrySchema = z.object({
  tempId: uuid,
  area: z.enum(["subject", "autonomy", "creative", "free"]),
  group: z.string().trim().min(1).max(60),
  name: z.string().trim().min(1).max(60),
});

const sourceVersion = z.object({
  planId: uuid,
  expectedPlanVersion: z.number().int().positive(),
  expectedDocVersion: z.number().int().nonnegative(),
  newEntries: z.array(newEntrySchema).max(200).optional(),
  document: z.object({
    closed: z.boolean().optional(),
    format: z.literal("eduplan-curriculum-v2"),
    cohortYear: z.number().int().min(2000).max(2100),
    weeks: z.record(z.string(), z.object({
      count: z.number().int().min(1).max(52),
      status: z.enum(["confirmed","provisional"]),
    })),
    termWeeks: z.record(z.string(),z.object({
      count:z.number().int().min(1).max(52),
      status:z.enum(["confirmed","provisional"]),
    })).optional(),
    freeSemesters:z.array(z.string().regex(/^[1-6]:[12]$/)).max(12).refine(keys=>new Set(keys).size===keys.length).optional(),
    excludedSubjectIds:z.array(uuid).max(300).optional(),
    subjectMeta: z.record(
      uuid,
      z.object({
        area: z.enum(["subject", "autonomy", "creative", "free"]).optional(),
        group: z.string().trim().min(1).max(60).optional(),
        name: z.string().trim().min(1).max(60).optional(),
      }),
    ).optional(),
    autonomyGroupKeys:z.record(uuid,z.enum(["국어","사회","수학","과학","체육","예술","영어","선택"])).optional(),
    sportsPeSubstitution:z.record(z.string().regex(/^[1-3]:[12]$/),z.number().int().min(0).max(34)).optional(),
    sheet:z.object({
      layout:curriculumLayoutSchema.optional(),
      order:z.array(uuid).max(500),presentation:tablePresentationSchema.optional(),
      drafts:z.array(z.object({id:uuid,cells:z.record(z.string().max(60),cellValueSchema)})).max(500),
      pendingCells:z.record(uuid,z.record(z.string().max(60),cellValueSchema)).optional(),
      draftIssues:z.array(z.object({
        rowId:uuid,
        colId:z.string().max(60),
        message:z.string().max(300),
      })).max(500).optional(),
    }).optional(),
    inputBasis:z.record(z.string().regex(/^[0-9a-f-]{36}\|[1-6]\|[12]$/i),z.enum(["weekly","total"])).optional(),
    choiceSets:z.array(z.object({
      id:uuid,name:z.string().trim().min(1).max(100),
      grade:z.number().int().min(1).max(6),semester:z.number().int().min(1).max(2),
      subjectIds:z.array(uuid).min(2).max(50),
      requiredCount:z.number().int().min(1).max(49),
    })).max(100).optional(),
    cells: z.array(z.object({
      subjectId: uuid, grade: z.number().int().min(1).max(6),
      semester: z.number().int().min(1).max(2),
      weekly: z.number().min(0).max(100),
      manual: z.number().min(-2000).max(2000),
      adjustments: z.array(z.object({
        id: z.string().max(70), kind: z.string().max(80), hours: z.number().min(-2000).max(2000),
        note: z.string().max(500).optional(),
      })).max(20),
    })).min(0).max(3600),
  }).refine(
    (doc) => doc.cells.length > 0 || (doc.sheet?.drafts?.length ?? 0) > 0,
    { message: "편성표 항목이 비어 있습니다." },
  ),
});
async function checkWorkspace(planId: string, canEdit: boolean) {
  const db=await createClient();
  const identity=await db.auth.getUser();
  if(identity.error || !identity.data.user) throw Error("로그인이 필요합니다.");
  const plan=await db.from("curriculum_plans").select("id,workspace_id,cohort_year,version")
    .eq("id",planId).maybeSingle();
  if(plan.error || !plan.data) throw Error("편성표를 찾지 못했습니다.");
  const membership=await db.from("workspace_members").select("role")
    .eq("workspace_id",plan.data.workspace_id).eq("user_id",identity.data.user.id).maybeSingle();
  if (membership.error || !membership.data) throw Error("이 학교의 구성원이 아닙니다.");
  if (canEdit) await requirePlanPermission(db, plan.data.workspace_id, "curriculum");
  return {db,plan:plan.data,role:membership.data.role,userId:identity.data.user.id};
}
export async function loadCurriculumDesign(input: unknown): Promise<Result<{
  document: CurriculumDocument | null;
  documentVersion:number;
  planVersion:number;
  lock:{editor_id:string;expires_at:string}|null;
  snapshots:{id:string;version:number;confirmed_at:string}[];
}>> {
  try {
    const {planId}=idOnly.parse(input);
    const {db,plan}=await checkWorkspace(planId,false);
    const [doc,lock,snaps]=await Promise.all([
      db.rpc("read_curriculum_design",{target_plan:planId}),
      db.from("curriculum_design_locks").select("editor_id,expires_at").eq("plan_id",planId).maybeSingle(),
      db.from("curriculum_design_snapshots").select("id,version,confirmed_at")
        .eq("plan_id",planId).order("confirmed_at",{ascending:false}).limit(8),
    ]);
    if(doc.error||lock.error||snaps.error) throw Error("교육과정 상세 자료를 불러오지 못했습니다.");
    const saved=doc.data as unknown as {document:unknown;version:number;planVersion:number}|null;
    return {ok:true,data:{
      document: (saved?.document as unknown as CurriculumDocument)??null,
      documentVersion:saved?.version??0,
      planVersion:saved?.planVersion??plan.version,
      lock:lock.data??null,snapshots:snaps.data??[],
    }};
  } catch(error){return {ok:false,error:planningActionError(error, "curriculum")};}
}
export async function claimCurriculumDesign(input: unknown): Promise<Result<{
  acquired:boolean;expires_at?:string;editor_id?:string;
}>> {
  try{
    const data=z.object({planId:uuid,force:z.boolean().optional()}).parse(input);
    const {db,role}=await checkWorkspace(data.planId,true);
    if(data.force && role!=="admin") throw Error("관리자만 편집권을 회수할 수 있습니다.");
    const result=await db.rpc("curriculum_design_acquire",
      {target_plan:data.planId,take_over:data.force??false});
    if(result.error)throw result.error;
    const output=z.object({acquired:z.boolean(),expires_at:z.string().optional(),
      editor_id:z.string().optional()}).parse(result.data);
    return {ok:true,data:output};
  }catch(error){return {ok:false,error:planningActionError(error, "curriculum")};}
}
export async function releaseCurriculumDesign(input: unknown): Promise<Result> {
  try{
    const {planId}=idOnly.parse(input);
    const {db}=await checkWorkspace(planId,true);
    const result=await db.rpc("curriculum_design_release",{target_plan:planId});
    if(result.error) throw result.error;
    return {ok:true,data:undefined};
  }catch(error){return {ok:false,error:planningActionError(error, "curriculum")};}
}
export async function setCurriculumClosed(input: unknown): Promise<Result<number>> {
  try {
    const v=sourceVersion.omit({document:true,newEntries:true}).extend({closed:z.boolean()}).parse(input);
    const {db}=await checkWorkspace(v.planId,true);
    const result=await db.rpc("set_curriculum_closed",{
      target_plan:v.planId,expected_plan_version:v.expectedPlanVersion,
      expected_doc_version:v.expectedDocVersion,close_plan:v.closed,
    });
    if(result.error)throw result.error;
    revalidatePath("/app","layout");
    return {ok:true,data:z.literal(v.expectedDocVersion+1).parse(result.data)};
  }catch(error){return {ok:false,error:planningActionError(error,"curriculum")};}
}

export type SaveCurriculumDesignData = {
  ok: boolean;
  planVersion: number;
  documentVersion: number;
  idMap?: Record<string, string>;
  createdGroups?: { id: string; workspace_id: string; school_id: string | null; name: string }[];
  createdSubjects?: { id: string; workspace_id: string; school_id: string | null; group_id: string; name: string }[];
};

export async function saveCurriculumDesign(input: unknown): Promise<Result<SaveCurriculumDesignData>> {
  try{
    const v=sourceVersion.parse(input);
    const {db,plan}=await checkWorkspace(v.planId,true);
    if(v.document.cohortYear!==plan.cohort_year)throw Error("입학년도와 편성표가 일치하지 않습니다.");
    const entries = v.newEntries ?? [];
    const response =
      entries.length > 0
        ? await db.rpc("curriculum_design_save_atomic", {
            target_plan: v.planId,
            expected_plan_version: v.expectedPlanVersion,
            expected_doc_version: v.expectedDocVersion,
            next_document: v.document as unknown as Json,
            new_entries: entries as unknown as Json,
          })
        : await db.rpc("curriculum_design_save", {
            target_plan: v.planId,
            expected_plan_version: v.expectedPlanVersion,
            expected_doc_version: v.expectedDocVersion,
            next_document: v.document as unknown as Json,
          });
    if(response.error)throw response.error;
    const saved = z.object({
      ok: z.literal(true),
      planVersion: z.literal(v.expectedPlanVersion + 1),
      documentVersion: z.literal(v.expectedDocVersion + 1),
      idMap: z.record(z.string(), uuid).optional(),
      createdGroups: z.array(z.object({
        id: uuid,
        workspace_id: uuid,
        school_id: z.string().nullable(),
        name: z.string(),
      })).optional(),
      createdSubjects: z.array(z.object({
        id: uuid,
        workspace_id: uuid,
        school_id: z.string().nullable(),
        group_id: uuid,
        name: z.string(),
      })).optional(),
    }).safeParse(response.data);
    if (!saved.success)
      throw Error("저장한 버전을 확인하지 못했습니다. 입력 내용을 유지한 채 최신 편성표와 편집권을 확인해 주세요.");
    revalidatePath("/app","layout");
    return {ok:true,data:saved.data};
  }catch(error){return {ok:false,error:planningActionError(error, "curriculum")};}
}
export async function confirmCurriculumDesign(input: unknown): Promise<Result<{id:string;version:number}>> {
  try{
    const {planId,expectedPlanVersion,expectedDocVersion,startsOn,note}=z.object({
      planId:uuid,expectedPlanVersion:z.number().int().positive(),expectedDocVersion:z.number().int().positive(),
      startsOn:z.iso.date().optional(),note:z.string().trim().max(500).default(""),
    }).parse(input);
    const {db}=await checkWorkspace(planId,true);
    const version={
      target_plan:planId,expected_plan_version:expectedPlanVersion,expected_doc_version:expectedDocVersion,
    };
    const response=startsOn
      ? await db.rpc("publish_curriculum_from",{...version,effective_date:startsOn,note})
      : await db.rpc("curriculum_design_confirm_version",version);
    if(response.error)throw response.error;
    const confirmed = z.object({
      ok: z.literal(true),
      id: uuid,
      version: z.literal(expectedPlanVersion),
    }).safeParse(response.data);
    if (!confirmed.success)
      throw Error("확정한 편성표 버전을 확인하지 못했습니다. 다시 확정하기 전에 공개 이력을 확인해 주세요.");
    revalidatePath("/app","layout");
    return {ok:true,data:{id:confirmed.data.id,version:confirmed.data.version}};
  }catch(error){return {ok:false,error:planningActionError(error, "curriculum")};}
}
