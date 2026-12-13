import "server-only";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { Json } from "../database.types";
import type { Result } from "../models";
import { createClient } from "./server";

const scope = z.object({ target: z.uuid(), year_id: z.uuid() });
export const revision = z.number().int().nonnegative();
const savedVersion = z.number().int().positive();
const history = z.array(z.object({
  version: savedVersion,
  updated_at: z.string(),
  updated_by: z.uuid(),
}));

type SchoolSetting<T> = {
  name: "assessment_policy" | "assessment_rules" | "cross_curricular" | "teaching_format";
  label: string;
  noun: "방침" | "기준" | "양식";
  input: z.ZodType<Json>;
  snapshot: z.ZodType<T>;
};

// Only server modules select the setting. Each operation uses the caller's session
// and delegates school membership, role and revision checks to the existing RPC.
export function schoolSettingStore<T>({ name, label, noun, input, snapshot }: SchoolSetting<T>) {
  const listName = name === "assessment_rules" ? "assessment_rule" : name;

  function message(error: unknown) {
    if (error instanceof z.ZodError) {
      const issue = error.issues[0]?.message;
      return issue && /[가-힣]/.test(issue) ? issue : "입력값을 확인해 주세요.";
    }
    if (error && typeof error === "object" && "code" in error) {
      switch (error.code) {
        case "42501": return `${label}에 대한 권한이 없습니다.`;
        case "40001": return `다른 담당자가 ${noun}을 변경했습니다. 입력 내용을 확인한 뒤 최신 ${noun}을 불러와 주세요.`;
        case "PGRST202":
        case "42883": return `이 환경에는 ${label} 저장 기능이 아직 적용되지 않았습니다.`;
        case "22023":
          if ("message" in error && typeof error.message === "string" && /[가-힣]/.test(error.message)) {
            return error.message;
          }
      }
    }
    return `${label}을 처리하지 못했습니다. 다시 시도해 주세요.`;
  }

  async function run<R>(
    workspace: string,
    yearId: string,
    response: z.ZodType<R>,
    operation: (db: Awaited<ReturnType<typeof createClient>>, ids: z.infer<typeof scope>) =>
      PromiseLike<{ data: unknown; error: unknown }>,
    save = false,
  ): Promise<Result<R>> {
    try {
      const ids = scope.parse({ target: workspace, year_id: yearId });
      const db = await createClient();
      const { data, error } = await db.auth.getUser();
      if (error || !data.user) return { ok: false, error: "다시 로그인해 주세요." };
      const result = await operation(db, ids);
      if (result.error) throw result.error;
      const parsed = response.safeParse(result.data);
      if (!parsed.success) {
        return { ok: false, error: save
          ? "저장 결과를 확인하지 못했습니다. 다시 저장하기 전에 최신 버전을 확인해 주세요."
          : `${label}의 저장된 데이터를 확인할 수 없습니다.` };
      }
      if (save) revalidatePath("/app", "layout");
      return { ok: true, data: parsed.data };
    } catch (error) {
      return { ok: false, error: message(error) };
    }
  }

  return {
    read(workspace: string, yearId: string, version?: number) {
      return run(workspace, yearId, snapshot, (db, ids) => db.rpc(`read_school_${name}`, {
        ...ids, ...(version === undefined ? {} : { revision: revision.parse(version) }),
      }));
    },
    list(workspace: string, yearId: string) {
      return run(workspace, yearId, history, (db, ids) => db.rpc(`list_school_${listName}_versions`, ids));
    },
    save(workspace: string, yearId: string, expectedVersion: number, value: unknown) {
      return run(workspace, yearId, savedVersion, (db, ids) => db.rpc(`save_school_${name}`, {
        ...ids, expected_version: revision.parse(expectedVersion), payload: input.parse(value),
      }), true);
    },
  };
}
