import "server-only";
import { getServerClient } from "./data";
import { readAllRows } from "./pagination";
import {
  sortCustomTaskLists,
  taskDirectorySchema,
  type SchoolTaskList,
  type TaskData,
} from "./school-tasks";

function isMissingSchemaObject(error: { code?: string; message?: string } | null | undefined) {
  if (!error) return false;
  return (
    error.code === "42P01" ||
    error.code === "PGRST205" ||
    error.code === "42883" ||
    error.code === "PGRST202" ||
    /school_task_lists|cleanup_my_expired_personal_tasks/i.test(error.message ?? "")
  );
}

/** Schedule detail only needs to know whether the viewer can distribute a task. */
export async function canDistributeScheduleTask(workspace: string, year: string, userId: string) {
  const db = await getServerClient();
  const audience = await db.rpc("school_task_audience", { target: workspace, year_id: year });
  const directory = taskDirectorySchema.safeParse(audience.data);
  return !audience.error && directory.success && directory.data.some(t => t.user_id === userId);
}

export async function loadSchoolTasks(workspace: string, year: string): Promise<TaskData | null> {
  const db = await getServerClient();
  // Best-effort safe retention cleanup for the signed-in user's own expired personal completed tasks (> 30 days).
  // Distributed tasks and other users' records are never touched.
  const cleanup = await db.rpc("cleanup_my_expired_personal_tasks", {
    target: workspace,
    retention_days: 30,
  });
  const schemaReady = !cleanup.error || !isMissingSchemaObject(cleanup.error);

  const [tasks, recipients, audience, listsResult, flags] = await Promise.all([
    readAllRows((from, to) =>
      db
        .from("school_tasks")
        .select("*")
        .eq("workspace_id", workspace)
        .order("id")
        .range(from, to),
    ),
    readAllRows((from, to) =>
      db
        .from("school_task_recipients")
        .select("*")
        .eq("workspace_id", workspace)
        .order("task_id")
        .order("teacher_id")
        .range(from, to),
    ),
    db.rpc("school_task_audience", { target: workspace, year_id: year }),
    schemaReady
      ? readAllRows((from, to) =>
          db
            .from("school_task_lists")
            .select("*")
            .eq("workspace_id", workspace)
            .order("sort_order")
            .order("created_at")
            .order("id")
            .range(from, to),
        )
      : Promise.resolve({ data: [] as SchoolTaskList[], error: null }),
    readAllRows((from,to) => db.from("school_task_flags").select("task_id")
      .eq("workspace_id",workspace).order("task_id").range(from,to)),
  ]);

  const directory = taskDirectorySchema.safeParse(audience.data);
  if (tasks.error || recipients.error || audience.error || !directory.success) return null;

  const missingListsTable = listsResult.error && isMissingSchemaObject(listsResult.error);
  if (listsResult.error && !missingListsTable) return null;

  const listsSupported = schemaReady && !missingListsTable;
  return {
    flags: flags.data?.map(row => row.task_id) ?? [],
    tasks: tasks.data ?? [],
    recipients: recipients.data ?? [],
    directory: directory.data,
    lists: listsSupported ? sortCustomTaskLists(listsResult.data ?? []) : [],
    listsSupported,
  };
}
