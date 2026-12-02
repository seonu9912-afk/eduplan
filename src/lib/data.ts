import "server-only";
import { redirect, notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { readAllRows } from "@/lib/pagination";
import type { Context, Role } from "@/lib/models";
import {
  academicYearOf,
  seoulToday,
  uuid,
  schoolTypeSchema,
  gradesForSchoolType,
} from "@/lib/domain";

export async function session() {
  const db = await createClient();
  const { data, error } = await db.auth.getUser();
  if (error || !data.user) redirect("/login");
  return { db, user: data.user };
}
export async function getWorkspaceContext(
  workspaceId: string,
  selectedYear?: string,
  section?: string,
): Promise<Context> {
  if (!uuid.safeParse(workspaceId).success) notFound();
  const { db, user } = await session();
  const [workspaceResult, profileResult, membershipResult, yearsResult] =
    await Promise.all([
      db.from("workspaces").select("*").order("created_at"),
      db.from("profiles").select("*").eq("id", user.id).single(),
      db
        .from("workspace_members")
        .select("role")
        .eq("workspace_id", workspaceId)
        .eq("user_id", user.id)
        .maybeSingle(),
      db
        .from("academic_years")
        .select("*")
        .eq("workspace_id", workspaceId)
        .order("year", { ascending: false }),
    ]);
  for (const r of [
    workspaceResult,
    profileResult,
    membershipResult,
    yearsResult,
  ])
    if (r.error)
      throw new Error(
        "작업공간을 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.",
      );
  const workspace = workspaceResult.data!.find((w) => w.id === workspaceId);
  if (!workspace || !membershipResult.data || !profileResult.data) notFound();
  const schoolType = schoolTypeSchema.parse(workspace.school_type);
  const years = yearsResult.data!;
  const year =
    years.find(
      (y) => y.year === Number(selectedYear || academicYearOf(seoulToday())),
    ) ??
    years[0] ??
    null;
  const role = membershipResult.data.role as Role;
  const yearId = year?.id ?? "00000000-0000-0000-0000-000000000000";
  // Only audited lightweight sections opt out of unrelated queries.
  // Keep the complete context for calendar, curriculum, teaching and other
  // callers until their nested data dependencies have been verified.
  const fieldsBySection: Partial<Record<string, readonly (keyof Context)[]>> = {
    home: ["classes", "events", "activities", "plans", "members"],
    settings: ["semesters", "classes"],
    people: ["members", "invitations"],
    plans: ["events", "annual"],
  };
  const fields = section ? fieldsBySection[section] : undefined;
  const needs = (field: keyof Context) => !fields || fields.includes(field);
  const emptyRows = () => Promise.resolve({ data: [], error: null });
  const results = await Promise.all([
    needs("semesters")
      ? (db
              .from("semesters")
              .select("*")
              .eq("academic_year_id", yearId)
              .order("number"))
      : emptyRows(),
    needs("classes")
      ? (db
              .from("classes")
              .select("*")
              .eq("academic_year_id", yearId)
              .order("grade")
              .order("class_number"))
      : emptyRows(),
    needs("events")
      ? (readAllRows((from, to) =>
              db
                .from("events")
                .select("*")
                .eq("workspace_id", workspaceId)
                .eq("academic_year_id", yearId)
                .order("start_date")
                .order("id")
                .range(from, to),
            ))
      : emptyRows(),
    needs("activities")
      ? (db
              .from("activity_log")
              .select("*")
              .eq("workspace_id", workspaceId)
              .order("created_at", { ascending: false })
              .limit(8))
      : emptyRows(),
    needs("groups")
      ? (db
              .from("subject_groups")
              .select("*")
              .eq("workspace_id", workspaceId)
              .order("name"))
      : emptyRows(),
    needs("subjects")
      ? (db
              .from("subjects")
              .select("*")
              .eq("workspace_id", workspaceId)
              .order("name"))
      : emptyRows(),
    needs("plans")
      ? (db
              .from("curriculum_plans")
              .select("*")
              .eq("workspace_id", workspaceId)
              .order("cohort_year", { ascending: false }))
      : emptyRows(),
    needs("hours")
      ? (readAllRows((from, to) =>
              db
                .from("curriculum_hours")
                .select("*")
                .eq("workspace_id", workspaceId)
                .order("plan_id")
                .order("subject_id")
                .order("grade")
                .order("semester")
                .range(from, to),
            ))
      : emptyRows(),
    needs("members")
      ? (db.rpc("list_members", { target: workspaceId }))
      : emptyRows(),
    needs("invitations")
      ? (role === "admin"
              ? db
                  .from("invitations")
                  .select("id,email,role,expires_at,accepted_at,revoked_at")
                  .eq("workspace_id", workspaceId)
                  .order("created_at", { ascending: false })
                  .limit(30)
              : Promise.resolve({ data: [], error: null }))
      : emptyRows(),
    needs("annual")
      ? (db
              .from("annual_academic_plans")
              .select("*")
              .eq("academic_year_id", yearId)
              .eq("workspace_id", workspaceId)
              .maybeSingle())
      : Promise.resolve({ data: null, error: null }),
  ]);
  if (results.some((r) => r.error))
    throw new Error(
      "자료를 불러오지 못했습니다. 연결 상태를 확인하고 다시 시도해 주세요.",
    );
  return {
    userId: user.id,
    email: user.email ?? "",
    profile: profileResult.data,
    workspace,
    workspaces: workspaceResult.data!,
    role,
    schoolType,
    grades: gradesForSchoolType(schoolType),
    years,
    year,
    annual: results[10].data,
    semesters: results[0].data!,
    classes: results[1].data!,
    events: results[2].data!,
    activities: results[3].data!,
    groups: results[4].data!,
    subjects: results[5].data!,
    plans: results[6].data!,
    hours: results[7].data!,
    members: results[8].data!,
    invitations: results[9].data!,
  };
}
