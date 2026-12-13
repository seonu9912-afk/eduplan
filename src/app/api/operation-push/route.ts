import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { verifyPush } from "../push-verification";

const noticeRequest = z.object({ subscription: z.uuid(), notification: z.uuid() });
const notice = z.object({
  title: z.string(),
  body: z.string(),
  path: z.string().startsWith("/app/"),
});

async function readNotice(payload: unknown) {
  const input = noticeRequest.safeParse(payload);
  if (!input.success) return null;
  const db = await createClient();
  const result = await db.rpc("operation_push_notice", input.data);
  if (result.error) return null;
  return notice.safeParse(result.data).data ?? null;
}

export function POST(request: Request) {
  return verifyPush(request, readNotice);
}

export { POST as GET };
