import { z } from "zod";
import { lessonTablesSchema } from "../../../lib/dynamic-lesson-bridge";
import { createClient } from "../../../lib/supabase/server";

const headers = { "Cache-Control": "private, no-store" };
const inputSchema = z.object({
  courseId: z.uuid(),
  version: z.coerce.number().int().positive(),
});

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const input = inputSchema.safeParse({
    courseId: params.get("courseId"),
    version: params.get("version"),
  });
  if (!input.success) {
    return Response.json({ error: "계획과 저장 버전을 확인해 주세요." }, { status: 400, headers });
  }
  try {
    const db = await createClient();
    const auth = await db.auth.getUser();
    if (auth.error || !auth.data.user) {
      return Response.json({ error: "다시 로그인해 주세요." }, { status: 401, headers });
    }
    const { data, error } = await db.rpc("read_dynamic_lesson_release", {
      target_course: input.data.courseId,
      expected_version: input.data.version,
    });
    if (error?.code === "42501") {
      return Response.json({ error: "담당 계획에 대한 권한이 없습니다." }, { status: 403, headers });
    }
    if (error) throw error;
    return Response.json({ tables: lessonTablesSchema.parse(data) }, { headers });
  } catch {
    return Response.json({ error: "저장한 교수학습 표를 불러오지 못했습니다." }, { status: 502, headers });
  }
}
