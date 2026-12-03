"use server";
import { requirePlanPermission } from "@/lib/plan-permissions.server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { annualSchema } from "@/lib/academic";
import { uuid } from "@/lib/domain";
import { timetableDocumentSchema, timetableJson } from "@/lib/timetable-bridge";
import { getWorkspaceContext } from "@/lib/data";
import { officialTimetableDayRules } from "@/lib/timetable-bridge";
import type { Result } from "@/lib/models";
import { getOperationsData } from "@/lib/operations-data";
import { caseRegistrySchema, absentRequiredTeachers } from "@/lib/daily-operations-cases";
import { createLessonResolver, timetableIssues, clockMinutes, seoulClock } from "@/lib/school-operations";
import { operationalTimetableAt, assertLinkedSwapChanges, type EffectiveVersions } from "@/lib/timetable-operations";
import type { Json } from "@/lib/database.types";

type TimetableLoad = {
  version: number;
  updated_at: string | null;
  document: unknown;
} | null;
type TimetableSave = { ok: boolean; version: number };

async function withMember(workspaceId: string, roles: string[]) {
  uuid.parse(workspaceId);
  const db = await createClient();
  const { data: userResult, error: authError } = await db.auth.getUser();
  if (authError || !userResult.user)
    throw Error("로그인이 만료되었습니다. 다시 로그인해 주세요.");
  const membership = await db
    .from("workspace_members")
    .select("role")
    .eq("workspace_id", workspaceId)
    .eq("user_id", userResult.user.id)
    .maybeSingle();
  if (
    membership.error ||
    !membership.data ||
    !roles.includes(membership.data.role)
  )
    throw Error("해당 작업공간의 시간표 접근 권한이 없습니다.");
  return db;
}
function errorMessage(error: unknown): string {
  if (error instanceof z.ZodError)
    return error.issues[0]?.message ?? "시간표 입력을 확인해 주세요.";
  const message = (error as { message?: string })?.message;
  if (message && /[가-힣]/.test(message)) return message;
  return "시간표 서버 요청을 처리하지 못했습니다. 잠시 후 다시 시도해 주세요.";
}
export async function loadTimetableDocument(
  input: unknown,
): Promise<Result<TimetableLoad>> {
  try {
    const v = z.object({ workspaceId: uuid, yearId: uuid }).parse(input);
    const db = await withMember(v.workspaceId, ["admin", "editor", "viewer"]);
    const result = await db.rpc("read_timetable_document", {
      target: v.workspaceId,
      year_id: v.yearId,
    });
    if (result.error) throw result.error;
    if (!result.data) return { ok: true, data: null };
    const saved = result.data as unknown as Exclude<TimetableLoad, null>;
    const document = timetableDocumentSchema.safeParse(saved.document);
    if (!document.success)
      throw Error(
        "이전에 저장한 시간표 형식을 확인해야 합니다. 원본은 변경하지 않았습니다.",
      );
    return {
      ok: true,
      data: {
        version: saved.version,
        document: document.data,
        updated_at: saved.updated_at,
      },
    };
  } catch (error) {
    return { ok: false, error: errorMessage(error) };
  }
}
export async function saveTimetableDocument(
  input: unknown,
): Promise<Result<TimetableSave>> {
  try {
    const v = z
      .object({
        workspaceId: uuid,
        yearId: uuid,
        expectedVersion: z.number().int().min(0),
        document: timetableDocumentSchema,
      })
      .parse(input);
    const db = await withMember(v.workspaceId, ["admin", "editor", "viewer"]);
    await requirePlanPermission(db, v.workspaceId, "timetable");
    const c = await getWorkspaceContext(v.workspaceId, String(v.document.year));
    if (c.year?.id !== v.yearId) throw Error("학년도 연결을 확인하세요.");
    const result = await db.rpc("save_timetable_document_v2", {
      target: v.workspaceId,
      year_id: v.yearId,
      expected_version: v.expectedVersion,
      next_document: timetableJson({
        ...v.document,
        timetableConfig: v.document.timetableConfig && {...v.document.timetableConfig,gradePeriods:annualSchema.safeParse(c.annual?.document).data?.timetable??v.document.timetableConfig.gradePeriods},
        dayRules: officialTimetableDayRules(c),
        calendarVersion: c.annual?.version ?? 0,
      }),
    });
    if (result.error) throw result.error;
    const output = z
      .object({ ok: z.boolean(), version: z.number().int().nonnegative() })
      .parse(result.data);
    if (output.ok) revalidatePath("/app", "layout");
    return { ok: true, data: output };
  } catch (error) {
    return { ok: false, error: errorMessage(error) };
  }
}

/** Save only the dated override sets; never write or publish a timetable draft. */
export async function saveLessonOperation(input:unknown):Promise<Result<EffectiveVersions>>{
  try{
    const v=z.object({workspaceId:uuid,yearId:uuid,year:z.number().int(),publication:uuid,operationStamp:z.string().min(1),days:z.array(z.object({date:z.iso.date(),overrides:timetableDocumentSchema.shape.overrides})).min(1).max(2)}).parse(input);
    const db=await withMember(v.workspaceId,["admin","editor","viewer"]);
    await requirePlanPermission(db,v.workspaceId,"timetable");
    const before=await db.rpc("planning_source_stamp",{target:v.workspaceId,year_id:v.yearId});
    if(before.error)throw before.error;
    const c=await getWorkspaceContext(v.workspaceId,String(v.year));
    if(c.year?.id!==v.yearId)throw Error("학년도 연결을 확인하세요.");
    c.operations=await getOperationsData(c,"timetable",true);
    const versions=c.operations.effectiveTimetables??[];
    if(new Set(v.days.map(d=>d.date)).size!==v.days.length)throw Error("변경 날짜가 중복되었습니다.");
    const first=operationalTimetableAt(c,versions,v.days[0].date);
    if(!first?.ready||first.version.id!==v.publication||first.version.operation_stamp!==v.operationStamp)throw Error("확정 시간표 또는 운영 자료가 변경되었습니다. 새로 조회해 주세요.");
    const changedDates=new Set(v.days.map(day=>day.date));
    const combined=timetableDocumentSchema.parse({...first.document,overrides:[...first.document.overrides.filter(o=>!changedDates.has(o.date)),...v.days.flatMap(day=>day.overrides)]});
    assertLinkedSwapChanges(first.document,combined);
    const registry=await db.rpc("daily_case_registry",{target:v.workspaceId,year_id:v.yearId});
    if(registry.error)throw registry.error;
    const absences=caseRegistrySchema.parse(registry.data).cases.map(row=>row.input);
    const clock=seoulClock(new Date());
    for(const day of v.days){
      const selected=operationalTimetableAt(c,versions,day.date);
      if(!selected?.ready||selected.version.id!==v.publication||selected.version.operation_stamp!==v.operationStamp)throw Error("확정 시간표 또는 운영 자료가 변경되었습니다. 새로 조회해 주세요.");
      if(selected.calendarId!==first.calendarId)throw Error("같은 학사일정이 적용되는 날짜를 선택하세요.");
      if(day.overrides.some(o=>o.date!==day.date))throw Error("변경 날짜가 일치하지 않습니다.");
      const base={...selected.document,overrides:selected.document.overrides.filter(o=>o.date===day.date)};
      const next=timetableDocumentSchema.parse({...base,overrides:day.overrides});
      const known=new Set(timetableIssues(base));
      const newIssues=timetableIssues(next).filter(x=>!known.has(x));
      if(newIssues.length)throw Error(newIssues.join(" · "));
      const oldRows=createLessonResolver(selected.context,base)(day.date);
      const newRows=createLessonResolver(selected.context,next)(day.date);
      const coordinates=(entry:{scope?:string;scopeId?:string;period:number})=>JSON.stringify([entry.scope,entry.scopeId,entry.period]);
      const changed=new Set([...base.overrides.filter(entry=>!next.overrides.some(other=>JSON.stringify(other)===JSON.stringify(entry))),
        ...next.overrides.filter(entry=>!base.overrides.some(other=>JSON.stringify(other)===JSON.stringify(entry)))].map(coordinates));
      for(const row of [...oldRows,...newRows]) {
        if(changed.has(coordinates(row)) && (row.date<clock.date || row.date===clock.date && (clockMinutes(row.start)??-1)<=clock.minutes))
          throw Error("이미 시작한 수업은 변경할 수 없습니다.");
      }
      for(const row of newRows) {
        if(changed.has(coordinates(row)) && !row.blockedBy.length && absentRequiredTeachers(absences,row,row.date,row.period).length)
          throw Error("변경 후 수업이 등록된 교원 부재와 겹칩니다.");
      }
      const oldBlocked=new Set(oldRows.flatMap(l=>l.blockedBy.map(b=>l.id+":"+b)));
      const changedIds=new Set(day.overrides.filter(o=>o.action==="replace").map(o=>String(o.id)));
      for(const row of newRows){
        if(row.blockedBy.includes("수업 취소·교환 또는 보결 변경"))continue;
        if(row.blockedBy.some(b=>!oldBlocked.has(row.id+":"+b)))throw Error(row.blockedBy.join(" · "));
        changedIds.delete(row.id);
      }
      if(changedIds.size)throw Error("변경된 수업의 운영 가능 여부를 확인하세요.");
    }
    const after=await db.rpc("planning_source_stamp",{target:v.workspaceId,year_id:v.yearId});
    if(after.error)throw after.error;
    if(before.data!==after.data)throw Error("학교 운영 자료가 변경되었습니다. 다시 조회해 주세요.");
    const saved=await db.rpc("save_timetable_operation_days",{target:v.workspaceId,year_id:v.yearId,publication:v.publication,expected_stamp:after.data,days:JSON.parse(JSON.stringify(v.days)) as Json});
    if(saved.error)throw saved.error;
    const result=await db.rpc("effective_timetables",{target:v.workspaceId,year_id:v.yearId});
    if(result.error)throw Error("변경은 저장되었지만 최신 시간표를 불러오지 못했습니다. 새로고침해 확인하세요.");
    revalidatePath("/app","layout");
    return {ok:true,data:result.data as unknown as EffectiveVersions};
  }catch(error){return {ok:false,error:errorMessage(error)};}
}
