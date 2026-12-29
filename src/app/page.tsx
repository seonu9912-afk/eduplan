import { redirect } from "next/navigation";
import { AuthLayout } from "@/components/auth-layout";
import { AuthForm } from "@/components/auth-form";
import { createClient } from "@/lib/supabase/server";
import { safeNext } from "@/lib/domain";
export default async function Landing({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; error?: string }>;
}) {
  const preview = process.env.EDUPLAN_BUILD_ENV === "preview" ||
    (process.env.EDUPLAN_BUILD_ENV !== "production" && process.env.EDUPLAN_LOCAL_PREVIEW === "1");
  if (preview && !process.env.NEXT_PUBLIC_SUPABASE_URL)
    redirect("/recovery-preview");
  const q = await searchParams;
  const db = await createClient();
  const { data } = await db.auth.getUser();
  if (data.user) redirect(safeNext(q.next));
  return (
    <AuthLayout><AuthForm mode="login" next={q.next} error={q.error}/></AuthLayout>
  );
}
