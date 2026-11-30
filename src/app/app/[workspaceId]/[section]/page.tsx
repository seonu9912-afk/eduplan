import { getOperationsData } from "@/lib/operations-data";
import { loadTeachingDeadlines } from "@/lib/teaching-deadlines-data";
import { getTeachingData } from "@/lib/teaching-data";
import { notFound, redirect } from "next/navigation";
import { getWorkspaceContext } from "@/lib/data";
import { seoulToday, uuid } from "@/lib/domain";
import { loadSchoolTasks } from "@/lib/school-tasks-data";
import { WorkspaceApp } from "@/components/workspace-app";
import { managementDomains } from "@/lib/school-publications";
import { SchoolHomePublicData } from "@/components/features/school-home-public-data";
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
  let management = p.section === "lesson-operations" || p.section === "teachers" || p.section === "teaching" || (q.view === "manage" && !!managementDomains[p.section]);
  let sharedPlansManage = false;
  let sharedContext: Awaited<ReturnType<typeof getWorkspaceContext>> | undefined;
  if (p.section === "plans" && management) {
    const reader = await getWorkspaceContext(p.workspaceId, q.year, "plans", false);
    if (reader.sharedWork) {
      if (reader.role !== "admin" && !reader.access?.plans) notFound();
      sharedContext = reader;
      sharedPlansManage = true;
      management = false;
    }
  }
  const context = sharedContext ?? await getWorkspaceContext(p.workspaceId, q.year, dataSection, management);
  if (p.section === "teaching" && q.view === "manage" && context.role !== "admin" && !context.access?.assessment) notFound();
  const taskYear = !management && !sharedPlansManage && (p.section === "home" || p.section === "plans" || p.section === "tasks") ? context.year?.id : undefined;
  const [operations, tasks, teachingDeadlines] = await Promise.all([
    getOperationsData(context, dataSection, management),
    taskYear ? loadSchoolTasks(context.workspace.id, taskYear) : undefined,
    context.year ? loadTeachingDeadlines(context.workspace.id,context.year.id) : undefined,
  ]);
  context.operations = operations;
  context.myTasks = tasks;
  context.teachingDeadlines = teachingDeadlines;
  if (taskYear) context.taskFocus = {
    id: uuid.safeParse(q.task).data,
    source: typeof q.source === "string" && q.source.length <= 80 ? q.source : undefined,
  };
  if (p.section === "teaching" && context.year && management)
    context.teaching = await getTeachingData(p.workspaceId, context.year.id);
  const [planOverview,operationAudit] = p.section === "settings" && context.role === "admin" ? await Promise.all([loadPlanOverview(context),loadOperationAudit(context)]) : [undefined,undefined];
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
      homePublicData={p.section === "home"
        ? <SchoolHomePublicData school={context.school} today={today} unavailable={context.schoolInfoError} mealEnds={schoolMealEndTimes(context, today)} />
        : undefined}
    />
  );
}
