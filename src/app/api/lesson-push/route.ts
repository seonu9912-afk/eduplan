import { createClient } from "@/lib/supabase/server";
import { z } from "zod";
import { currentLessonNotice } from "@/app/operations-actions";
import { verifyPush } from "../push-verification";

const integer = z.union([z.int(), z.string().regex(/^\d+$/).transform(Number)]);
const noticeRequest = z.object({
  workspaceId: z.uuid(),
  subscriptionId: z.uuid(),
  year: integer.pipe(z.int().min(2000).max(2100)),
  lead: integer.pipe(z.int().min(1).max(15)),
  signature: z.string().min(1).max(8192),
});
const subscriptions = z.array(
  z.object({
    id: z.uuid(),
    enabled: z.boolean(),
    lead: z.int(),
    showDetails: z.boolean().optional(),
  }),
);

async function readNotice(payload: unknown) {
  const input = noticeRequest.safeParse(payload);
  if (!input.success) return null;
  const { workspaceId, subscriptionId, year, lead, signature } = input.data;
  const db = await createClient();
  const status = await db.rpc("lesson_push_status", { target: workspaceId });
  if (status.error) return null;
  const subscription = subscriptions.safeParse(status.data).data?.find(
    (item) => item.id === subscriptionId && item.enabled && item.lead === lead,
  );
  if (!subscription) return null;

  const result = await currentLessonNotice({ workspaceId, year, lead });
  if (!result.ok || !result.data || result.data.signature !== signature) return null;
  return {
    title: subscription.showDetails
      ? result.data.title
      : "곧 수업이 시작됩니다. 앱에서 다음 수업을 확인하세요.",
  };
}

export function POST(request: Request) {
  return verifyPush(request, readNotice);
}

export { POST as GET };
