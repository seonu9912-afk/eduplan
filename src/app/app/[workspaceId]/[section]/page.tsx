import { workspaceReadYear } from "@/lib/schedule-dates";
import { getOperationsData } from "@/lib/operations-data";
import { loadTeachingDeadlines } from "@/lib/teaching-deadlines-data";
import { getTeachingData } from "@/lib/teaching-data";
import { notFound, redirect } from "next/navigation";
import { getWorkspaceContext, getWorkspacePageContext } from "@/lib/data";
import { seoulToday, uuid } from "@/lib/domain";
import { canDistributeScheduleTask, loadSchoolTasks } from "@/lib/school-tasks-data";
import { WorkspaceApp } from "@/components/workspace-app";
import { managementDomains } from "@/lib/school-publications";
import { HomeHeaderWeather, HomeMealWidget } from "@/components/features/school-home-public-data";
import { schoolMealEndTimes } from "@/lib/school-operations";
import { loadPlanOverview } from "@/lib/plan-overview.server";
import { loadOperationAudit } from "@/lib/operation-audit.server";
export default async function WorkspacePage({
  params,
  searchParams,
}: {
  params: Promise<{ workspaceId: string; section: string }>;
  searchParams: Promise<{ year?: string; cohort?: string; view?: string; date?: string; period?: string; task?: string; source?: string; workItem?: string; quick?: string; submissionCourse?: string; staff?: string }>;
}) {
  const [p, q] = await Promise.all([params, searchParams]);
  if (
    ![
      "home",
      "notifications",
      "teachers",
      "lab-staff",
      "calendar",
      "curriculum",
      "timetable",
      "lesson-operations",
      "plans",
      "tasks",
      "settings",
      "people",
      "teaching",
    ].includes(p.section)
  )
    notFound();
  if (p.section === "people") {
    const query = new URLSearchParams({ staff: "accounts" });
    if (q.year) query.set("year", q.year);
    redirect(`/app/${p.workspaceId}/teachers?${query}`);
  }
  const dataSection = p.section === "lesson-operations" ? "timetable" : p.section;
  const requestedManagement =
    p.section === "lesson-operations" ||
    p.section === "teachers" ||
    p.section === "teaching" ||
    (q.view === "manage" && !!managementDomains[p.section]);
  const { context, management, sharedPlansManage } = await getWorkspacePageContext(
    p.workspaceId,
    workspaceReadYear(p.section, q, seoulToday(), requestedManagement),
    dataSection,
    requestedManagement,
    p.section === "lab-staff" ? undefined : async (scope, editing) => {
      if (p.section === "teaching" && q.view === "manage" && scope.role !== "admin" && !scope.access?.assessment) notFound();
      const yearId = scope.year.id;
      const [operations, teachingDeadlines, myTasks, canDistribute] = await Promise.all([
        getOperationsData(scope, dataSection, editing),
        loadTeachingDeadlines(p.workspaceId, yearId),
        p.section === "home" || p.section === "tasks" ? loadSchoolTasks(p.workspaceId, yearId) : undefined,
        p.section === "plans" && !requestedManagement
          ? canDistributeScheduleTask(p.workspaceId, yearId, scope.userId) : undefined,
      ]);
      return { operations, teachingDeadlines, myTasks, canDistributeScheduleTask: canDistribute };
    },
  );
  const adminSettings = p.section === "settings" && context.role === "admin" && !!context.year;
  const settingsDraftPromise = adminSettings
    ? getWorkspaceContext(context.workspace.id, String(context.year!.year), "settings", true).catch(() => null)
    : undefined;
  const [teachingData, planOverview, operationAudit] = await Promise.all([
    p.section === "teaching" && context.year && management
      ? getTeachingData(p.workspaceId, context.year.id, { subjects: context.subjects })
      : undefined,
    adminSettings ? loadPlanOverview(context, settingsDraftPromise) : undefined,
    adminSettings ? loadOperationAudit(context, settingsDraftPromise) : undefined,
  ]);
  if (p.section === "tasks") context.taskFocus = {
    id: uuid.safeParse(q.task).data,
    source: typeof q.source === "string" && q.source.length <= 80 ? q.source : undefined,
  };
  if (teachingData) context.teaching = teachingData;
  const today = seoulToday();
  return (
    <WorkspaceApp
      key={`${context.userId}-${p.workspaceId}-${context.year?.id}`}
      context={context}
      section={p.section}
      initialStaffAccounts={q.staff === "accounts"}
      today={today}
      initialCohort={q.cohort}
      initialScheduleDate={q.date}
      initialSchedulePeriod={q.period}
      initialQuickAdd={q.quick==="1"}
      initialSubmissionCourse={uuid.safeParse(q.submissionCourse).data}
      initialWorkItem={typeof q.workItem === "string" && q.workItem.length <= 80 ? q.workItem : undefined}
      management={management}
      sharedPlansManage={sharedPlansManage}
      teachingManage={p.section === "teaching" && q.view === "manage" && (context.role === "admin" || context.access?.assessment === true)}
      planOverview={planOverview}
      operationAudit={operationAudit}
      homeWeather={p.section === "home"
        ? <HomeHeaderWeather school={context.school} unavailable={context.schoolInfoError} />
        : undefined}
      homeMeal={p.section === "home"
        ? <HomeMealWidget school={context.school} today={today} unavailable={context.schoolInfoError} mealEnds={schoolMealEndTimes(context, today)} />
        : undefined}
    />
  );
}
