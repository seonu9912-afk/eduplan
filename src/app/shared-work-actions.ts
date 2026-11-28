"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { session } from "@/lib/data";
import {
  sharedWorkSchema,
  workCommandSchema,
  type WorkItem,
} from "@/lib/shared-work";
import { annualSchema } from "@/lib/academic";
import { seoulToday } from "@/lib/domain";
import type { Result } from "@/lib/models";
import { publicationAt } from "@/lib/school-publications";

export async function writeSharedWork(
  workspace: string,
  year: string,
  request: string,
  input: unknown,
): Promise<Result> {
  try {
    const command = workCommandSchema.parse(input);
    z.tuple([z.uuid(), z.uuid(), z.uuid()]).parse([workspace, year, request]);
    const { db, user } = await session();
    const member = await db
      .from("workspace_members")
      .select("role")
      .eq("workspace_id", workspace)
      .eq("user_id", user.id)
      .single();
    if (
      !member.data ||
      (["settings", "transfer"].includes(command.op) &&
        member.data.role !== "admin")
    )
      throw Error("업무 권한을 확인해 주세요.");
    if (command.op === "edit" || command.op === "delete") {
      const state = await db.rpc("shared_work_year", {
        target: workspace,
        year_id: year,
      });
      const row = sharedWorkSchema
        .parse(state.data)
        .entries.find((e) => e.item.id === command.id);
      if (!row || (row.owner !== user.id && member.data.role !== "admin"))
        throw Error("작성자와 관리자만 변경할 수 있습니다.");
    }
    const result = await db.rpc("write_shared_work", {
      target: workspace,
      year_id: year,
      request_key: request,
      command,
    });
    if (result.error) throw Error(result.error.message);
    revalidatePath("/app", "layout");
    return { ok: true, data: undefined };
  } catch (e) {
    return {
      ok: false,
      error:
        e instanceof Error && /[가-힣]/.test(e.message)
          ? e.message
          : "업무를 저장하지 못했습니다. 입력을 유지했습니다.",
    };
  }
}
export async function previousSharedWork(
  workspace: string,
  year: number,
): Promise<Result<WorkItem[]>> {
  try {
    const { db } = await session();
    const source = await db
      .from("academic_years")
      .select("id")
      .eq("workspace_id", z.uuid().parse(workspace))
      .eq("year", z.number().int().parse(year) - 1)
      .maybeSingle();
    if (source.error) throw source.error;
    if (!source.data) return { ok: true, data: [] };
    const current = await db.rpc("shared_work_year", {
      target: workspace,
      year_id: source.data.id,
    });
    if (current.error) throw current.error;
    if (current.data)
      return {
        ok: true,
        data: sharedWorkSchema
          .parse(current.data)
          .entries.filter((e) => !e.deleted)
          .map((e) => e.item),
      };
    const releases = await db
      .from("school_plan_publications")
      .select("*")
      .eq("workspace_id", workspace)
      .eq("academic_year_id", source.data.id)
      .eq("domain", "plans");
    if (releases.error) throw releases.error;
    const today = seoulToday();
    const rows = releases.data.flatMap((release) => {
      if (release.starts_on > today) return [];
      const payload = release.payload as { business?: unknown };
      return annualSchema.shape.business
        .parse(payload.business ?? [])
        .filter(
          (item) =>
            publicationAt(releases.data, "plans", item.date)?.id === release.id,
        );
    });
    return { ok: true, data: rows };
  } catch {
    return { ok: false, error: "전년도 공유 일정을 읽지 못했습니다." };
  }
}
