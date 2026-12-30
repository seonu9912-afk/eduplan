import { publishedScheduleDays } from "./school-schedule";
import "server-only";
import { cache } from "react";
import { sharedWorkSchema, sharedWorkFields } from "./shared-work";
import { redirect, notFound } from "next/navigation";
import { createClient } from "./supabase/server";
import { readAllRows } from "./pagination";
import type { Context, Member, Role, Row } from "./models";
import { managementDomains, publishedSchoolContext } from "./school-publications";
import { loadSchoolMenuConfig } from "./school-menu-data";
import { loadPersonalWorkspaceData } from "./personal-workspace-data";
import { emptyResources } from "./planning-resources";
import { emptyOperations, type TeacherDirectory } from "./staffing";
import {
  academicYearOf,
  addDays,
  seoulToday,
  schoolYearSchema,
  uuid,
  schoolTypeSchema,
  gradesForSchoolType,
} from "./domain";

export const getServerClient = cache(() => createClient());

export const session = cache(async () => {
  const db = await getServerClient();
  const { data, error } = await db.auth.getUser();
  if (error || !data.user) redirect("/login");
  return { db, user: data.user };
});

type ServerDb = Awaited<ReturnType<typeof createClient>>;

async function loadDraftAnnual(
  db: ServerDb,
  workspaceId: string,
  yearId: string,
): Promise<Row<"annual_academic_plans"> | null> {
  const annualResult = await db
    .from("annual_academic_plans")
    .select("*")
    .eq("academic_year_id", yearId)
    .eq("workspace_id", workspaceId)
    .maybeSingle();
  if (annualResult.error)
    throw new Error(
      "자료를 불러오지 못했습니다. 연결 상태를 확인하고 다시 시도해 주세요.",
    );
  const annual = annualResult.data;
  if (!annual) return null;
  // Keep normalized days and the document on the same source version.
  const days = await db.rpc("academic_days_document", {
    target: workspaceId,
    year_id: yearId,
  });
  const version = await db
    .from("annual_academic_plans")
    .select("version")
    .eq("workspace_id", workspaceId)
    .eq("academic_year_id", yearId)
    .maybeSingle();
  if (days.error || version.error || version.data?.version !== annual.version)
    throw Error("학사일정이 변경되었습니다. 다시 불러와 주세요.");
  annual.document = {
    ...(annual.document as Record<string, import("./database.types").Json>),
    days: days.data,
  };
  return annual;
}

export function needsWorkspaceMembers(section: string, management: boolean): boolean {
  return (
    section === "full" ||
    section === "teachers" ||
    section === "people" ||
    section === "settings" ||
    (management && ["calendar", "timetable", "teaching"].includes(section))
  );
}

type PageReads = (
  scope: Pick<Context, "workspace" | "userId" | "role" | "access"> & { year: Row<"academic_years"> },
  management: boolean,
) => Promise<Pick<Context, "operations" | "myTasks" | "teachingDeadlines" | "canDistributeScheduleTask">>;

async function resolveWorkspaceContext(
  workspaceId: string,
  selectedYear: string | undefined,
  section: string,
  management: boolean,
  resolveSharedPlans: boolean,
  loadPage?: PageReads,
): Promise<{ context: Context; management: boolean; sharedPlansManage: boolean }> {
  if (!uuid.safeParse(workspaceId).success) notFound();
  const { db, user } = await session();
  const [workspaceResult, profileResult, membershipResult, yearsResult, accessResult] =
    await Promise.all([
      db.from("workspaces").select("*").eq("kind", "school").order("created_at"),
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
      db.rpc("planning_access", { target: workspaceId }),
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
  if (accessResult.error) throw Error("업무 권한을 불러오지 못했습니다.");
  const role = membershipResult.data.role as Role;
  const access = accessResult.data as Context["access"];
  const domain = managementDomains[section];
  if (section === "lab-staff" && role !== "admin") notFound();
  if ((section === "settings" || section === "people") && role !== "admin") notFound();
  if (section === "teachers" && role !== "admin" && !access?.staffing) notFound();
  if (management && domain && role !== "admin" && !access?.[domain]) notFound();
  const deferredPlansDraft = resolveSharedPlans && section === "plans" && management;
  const effectiveManagement = deferredPlansDraft ? false : management;
  const draftCalendar =
    effectiveManagement &&
    (section !== "teaching" || role === "admin" || access?.assessment);
  const schoolType = schoolTypeSchema.parse(workspace.school_type);
  const requested = schoolYearSchema.safeParse(
    Number(selectedYear ?? academicYearOf(seoulToday())),
  );
  if (!requested.success) notFound();
  const years = yearsResult.data!;
  let year = years.find((y) => y.year === requested.data);
  if (!year) {
    const ensured = await db.rpc("ensure_school_year", {
      target: workspaceId,
      school_year: requested.data,
    });
    if (ensured.error) throw Error("선택한 학년도를 열지 못했습니다.");
    const loaded = await db
      .from("academic_years")
      .select("*")
      .eq("id", ensured.data)
      .single();
    if (loaded.error) throw Error("학년도 설정을 읽지 못했습니다.");
    year = loaded.data;
    years.push(year);
    years.sort((a, b) => b.year - a.year);
  }
  const yearId = year.id;
  const needCatalog = section !== "lab-staff" && section !== "tasks" && section !== "notifications";
  const showSchoolInfo = ["home", "settings", "calendar"].includes(section);
  const showSchoolLinks = ["home", "settings"].includes(section);
  const needMembers = needsWorkspaceMembers(section, effectiveManagement);
  // Only start these reads after membership, grants and the requested year are verified.
  const scope = { workspace, year, userId: user.id, role, access };
  const links = showSchoolLinks ? readAllRows((from, to) =>
    db.from("school_links").select("*").eq("workspace_id", workspaceId)
      .order("position").order("id").range(from, to),
  ) : undefined;
  const edgeYears = !effectiveManagement && (section === "calendar" || section === "plans")
    ? years.filter(y => Math.abs(y.year - requested.data) === 1) : [];
  const work = section === "plans";
  const sharedYear = Promise.resolve(db.rpc("shared_work_year", { target: workspaceId, year_id: yearId }));
  const [
    semestersResult,
    classesResult,
    eventsResult,
    groupsResult,
    subjectsResult,
    plansResult,
    hoursResult,
    membersResult,
    invitationsResult,
    annualData,
    completion,
    publications,
    curriculum,
    teaching,
    archive,
    school,
    schoolLinks,
    shared,
    schoolMenu,
    personalWorkspace,
    pageData,
    adjacent,
  ] = await Promise.all([
    db
      .from("semesters")
      .select("*")
      .eq("academic_year_id", yearId)
      .order("number"),
    db
      .from("classes")
      .select("*")
      .eq("academic_year_id", yearId)
      .order("grade")
      .order("class_number"),
    draftCalendar
      ? readAllRows((from, to) =>
          db
            .from("events")
            .select("*")
            .eq("workspace_id", workspaceId)
            .eq("academic_year_id", yearId)
            .order("start_date")
            .order("id")
            .range(from, to),
        )
      : Promise.resolve({ data: [] as Row<"events">[], error: null }),
    needCatalog
      ? db.from("subject_groups").select("*").eq("workspace_id",workspaceId).order("name")
      : Promise.resolve({data:[] as Row<"subject_groups">[],error:null}),
    needCatalog
      ? db.from("subjects").select("*").eq("workspace_id",workspaceId).order("name")
      : Promise.resolve({data:[] as Row<"subjects">[],error:null}),
    effectiveManagement
      ? db
          .from("curriculum_plans")
          .select("*")
          .eq("workspace_id", workspaceId)
          .order("cohort_year", { ascending: false })
      : Promise.resolve({ data: [] as Row<"curriculum_plans">[], error: null }),
    effectiveManagement
      ? readAllRows((from, to) =>
          db
            .from("curriculum_hours")
            .select("*")
            .eq("workspace_id", workspaceId)
            .order("plan_id")
            .order("subject_id")
            .order("grade")
            .order("semester")
            .range(from, to),
        )
      : Promise.resolve({ data: [] as Row<"curriculum_hours">[], error: null }),
    needMembers
      ? db.rpc("list_members", { target: workspaceId })
      : Promise.resolve({ data: [] as Member[], error: null }),
    role === "admin" && ["full", "people", "teachers"].includes(section)
      ? db
          .from("invitations")
          .select("id,email,role,expires_at,accepted_at,revoked_at")
          .eq("workspace_id", workspaceId)
          .order("created_at", { ascending: false })
          .limit(30)
      : Promise.resolve({ data: [], error: null }),
    draftCalendar
      ? loadDraftAnnual(db, workspaceId, yearId)
      : Promise.resolve(null),
    ["full", "calendar", "people"].includes(section) ||
    (section === "teachers" && role === "admin")
      ? db.rpc("planning_completion_data", {
          target: workspaceId,
          year_id: yearId,
        })
      : Promise.resolve({ data: undefined, error: null }),
    db
      .from("school_plan_publications")
      .select("*")
      .eq("workspace_id", workspaceId)
      .eq("academic_year_id", yearId),
    (section === "curriculum" && !effectiveManagement) || section === "teaching"
      ? db.rpc("school_curriculum_publications", { target: workspaceId })
      : Promise.resolve({ data: undefined, error: null }),
    section === "teaching" && !effectiveManagement
      ? db.rpc("school_teaching_publications", {
          target: workspaceId,
          year_id: yearId,
        })
      : Promise.resolve({ data: undefined, error: null }),
    db.rpc("has_personal_archive"),
    showSchoolInfo
      ? db.from("schools").select("*").eq("id", workspaceId).single()
      : Promise.resolve({ data: undefined, error: null }),
    links ?? Promise.resolve({ data: undefined, error: null }),
    sharedYear,
    loadSchoolMenuConfig({
      db,
      workspaceId,
      userId: user.id,
      hiddenMenus: workspace.hidden_menus,
      legacyLinks: links && (async () => (await links).data ?? []),
    }),
    section === "home" || section === "full"
      ? loadPersonalWorkspaceData({ db, workspaceId, userId: user.id })
      : Promise.resolve(undefined),
    deferredPlansDraft ? undefined : loadPage?.(scope, effectiveManagement),
    Promise.all(edgeYears.map(async y => {
      if (deferredPlansDraft && !(await sharedYear).data) return null;
      const [releases, entries] = await Promise.all([
        db.from("school_plan_publications").select("*").eq("workspace_id", workspaceId)
          .eq("academic_year_id", y.id).in("domain", work ? ["calendar", "plans"] : ["calendar"]),
        work ? db.rpc("shared_work_year", {target: workspaceId, year_id: y.id}) : {data: null, error: null},
      ]);
      if (releases.error || entries.error) throw Error("인접 기간의 공개 일정을 읽지 못했습니다.");
      return { y, releases: releases.data, entries: entries.data };
    })),
  ]);
  if (
    [
      semestersResult,
      classesResult,
      eventsResult,
      groupsResult,
      subjectsResult,
      plansResult,
      hoursResult,
      membersResult,
      invitationsResult,
    ].some((r) => r.error)
  )
    throw new Error(
      "자료를 불러오지 못했습니다. 연결 상태를 확인하고 다시 시도해 주세요.",
    );
  if (shared.error) throw Error("공동 업무 일정을 읽지 못했습니다.");
  const sharedWork = shared.data ? sharedWorkSchema.parse(shared.data) : undefined;
  if (
    completion.error ||
    publications.error ||
    curriculum.error ||
    teaching.error ||
    archive.error
  )
    throw Error("업무 자료와 공개 계획을 불러오지 못했습니다.");

  let annual = annualData;
  let events = eventsResult.data!;
  let plans = plansResult.data!;
  let hours = hoursResult.data!;
  let finalManagement = effectiveManagement;
  let sharedPlansManage = false;

  if (deferredPlansDraft) {
    if (sharedWork) {
      sharedPlansManage = true;
      finalManagement = false;
    } else {
      // Legacy non-shared-work year: hydrate only the missing draft slices without re-running base queries.
      finalManagement = true;
      const [draftEvents, draftPlans, draftHours, draftAnnual] = await Promise.all([
        readAllRows((from, to) =>
          db
            .from("events")
            .select("*")
            .eq("workspace_id", workspaceId)
            .eq("academic_year_id", yearId)
            .order("start_date")
            .order("id")
            .range(from, to),
        ),
        db
          .from("curriculum_plans")
          .select("*")
          .eq("workspace_id", workspaceId)
          .order("cohort_year", { ascending: false }),
        readAllRows((from, to) =>
          db
            .from("curriculum_hours")
            .select("*")
            .eq("workspace_id", workspaceId)
            .order("plan_id")
            .order("subject_id")
            .order("grade")
            .order("semester")
            .range(from, to),
        ),
        loadDraftAnnual(db, workspaceId, yearId),
      ]);
      if (draftEvents.error || draftPlans.error || draftHours.error)
        throw new Error(
          "자료를 불러오지 못했습니다. 연결 상태를 확인하고 다시 시도해 주세요.",
        );
      events = draftEvents.data!;
      plans = draftPlans.data!;
      hours = draftHours.data!;
      annual = draftAnnual;
    }
  }

  if (annual && sharedWork)
    annual.document = {
      ...(annual.document as Record<string, import("./database.types").Json>),
      ...sharedWorkFields(sharedWork),
    };

  const context: Context = {
    ...(deferredPlansDraft ? await loadPage?.(scope, finalManagement) : pageData),
    sharedWork,
    school: school.data,
    schoolLinks: schoolLinks.data ?? undefined,
    schoolMenu,
    personalWorkspace,
    schoolLinksError: !!schoolLinks.error,
    schoolInfoError: !!school.error,
    access,
    hasPersonalArchive: !!archive.data,
    completion: completion.data as unknown as Context["completion"],
    schoolPublications: publications.data,
    curriculumPublications: curriculum.data as unknown as Context["curriculumPublications"],
    teachingPublications: teaching.data as unknown as Context["teachingPublications"],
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
    annual,
    semesters: semestersResult.data!,
    classes: classesResult.data!,
    events,
    activities: [],
    groups: groupsResult.data!,
    subjects: subjectsResult.data!,
    plans,
    hours,
    members: (membersResult.data ?? []) as Member[],
    invitations: invitationsResult.data!,
  };
  const finalDraftCalendar =
    finalManagement &&
    (section !== "teaching" || role === "admin" || access?.assessment);
  if (finalDraftCalendar) {
    return { context, management: finalManagement, sharedPlansManage };
  }
  if (adjacent.length) {
    // Only publish the six days that can appear across each school-year boundary.
    const selected = year.year;
    context.scheduleEdges = Object.fromEntries(adjacent.flatMap(edge => {
      if (!edge) return [];
      const { y, releases, entries } = edge;
      const march = Math.max(selected, y.year) + "-03-01";
      const dates = Array.from({length: 6}, (_,i) => addDays(march, y.year < selected ? i - 6 : i));
      return [...publishedScheduleDays({...context, year:y, schoolPublications: releases,
        sharedWork: entries ? sharedWorkSchema.parse(entries) : undefined}, dates, work)];
    }));
  }
  const today = seoulToday();
  const date =
    year.year === academicYearOf(today)
      ? today
      : year.year < academicYearOf(today)
        ? addDays(`${year.year + 1}-03-01`, -1)
        : `${year.year}-03-01`;
  return {
    context: publishedSchoolContext(context, date),
    management: finalManagement,
    sharedPlansManage,
  };
}

export async function getWorkspaceContext(
  workspaceId: string,
  selectedYear?: string,
  section = "full",
  management = section === "full",
): Promise<Context> {
  const { context } = await resolveWorkspaceContext(
    workspaceId,
    selectedYear,
    section,
    management,
    false,
  );
  return context;
}

export async function getWorkspacePageContext(
  workspaceId: string,
  selectedYear: string | undefined,
  section: string,
  management: boolean,
  loadPage?: PageReads,
): Promise<{ context: Context; management: boolean; sharedPlansManage: boolean }> {
  return resolveWorkspaceContext(
    workspaceId,
    selectedYear,
    section,
    management,
    true,
    loadPage,
  );
}

/** Minimal 2-wave context loader for periodic lesson reminder checks. */
export async function loadLessonNoticeContext(
  db: ServerDb,
  userId: string,
  workspaceId: string,
  schoolYear: number,
): Promise<Context | null> {
  const [workspaceResult, yearResult] = await Promise.all([
    db
      .from("workspaces")
      .select("*")
      .eq("id", workspaceId)
      .eq("kind", "school")
      .maybeSingle(),
    db
      .from("academic_years")
      .select("*")
      .eq("workspace_id", workspaceId)
      .eq("year", schoolYear)
      .maybeSingle(),
  ]);
  if (workspaceResult.error || yearResult.error)
    throw new Error("수업 운영 정보를 불러오지 못했습니다.");
  const workspace = workspaceResult.data;
  const year = yearResult.data;
  if (!workspace || !year) return null;

  const yearId = year.id;
  const [
    semestersResult,
    classesResult,
    subjectsResult,
    publicationsResult,
    directoryResult,
    timetablePubResult,
    effectiveResult,
  ] = await Promise.all([
    db
      .from("semesters")
      .select("*")
      .eq("academic_year_id", yearId)
      .order("number"),
    db
      .from("classes")
      .select("*")
      .eq("academic_year_id", yearId)
      .order("grade")
      .order("class_number"),
    db
      .from("subjects")
      .select("*")
      .eq("workspace_id", workspaceId)
      .order("name"),
    db
      .from("school_plan_publications")
      .select("*")
      .eq("workspace_id", workspaceId)
      .eq("academic_year_id", yearId)
      .eq("domain", "calendar"),
    db.rpc("staff_directory", { target: workspaceId, year_id: yearId }),
    db
      .from("timetable_publications")
      .select("*")
      .eq("workspace_id", workspaceId)
      .eq("academic_year_id", yearId)
      .order("published_at", { ascending: false })
      .limit(1),
    db.rpc("effective_timetables", { target: workspaceId, year_id: yearId }),
  ]);
  if (
    [
      semestersResult,
      classesResult,
      subjectsResult,
      publicationsResult,
      directoryResult,
      timetablePubResult,
      effectiveResult,
    ].some((r) => r.error)
  )
    throw new Error("수업 운영 정보를 불러오지 못했습니다.");

  const schoolType = schoolTypeSchema.parse(workspace.school_type);
  const context: Context = {
    schoolPublications: publicationsResult.data!,
    userId,
    email: "",
    profile: { id: userId, display_name: "", default_workspace_id: null },
    workspace,
    workspaces: [],
    role: "viewer",
    schoolType,
    grades: gradesForSchoolType(schoolType),
    years: [year],
    year,
    annual: null,
    semesters: semestersResult.data!,
    classes: classesResult.data!,
    events: [],
    activities: [],
    groups: [],
    subjects: subjectsResult.data!,
    plans: [],
    hours: [],
    members: [],
    invitations: [],
    operations: {
      ...emptyOperations(),
      directory: directoryResult.data as unknown as TeacherDirectory[],
      publication: timetablePubResult.data?.[0] ?? null,
      effectiveTimetables:
        effectiveResult.data as unknown as NonNullable<
          Context["operations"]
        >["effectiveTimetables"],
      resources: emptyResources(),
    },
  };
  const today = seoulToday();
  const date =
    year.year === academicYearOf(today)
      ? today
      : year.year < academicYearOf(today)
        ? addDays(`${year.year + 1}-03-01`, -1)
        : `${year.year}-03-01`;
  return publishedSchoolContext(context, date);
}
