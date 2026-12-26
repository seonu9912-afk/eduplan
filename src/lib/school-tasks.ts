import { z } from "zod";
import { dateLabel, addDays, isoDate } from "./domain";
import { externalUrl, resourceList } from "./external-links";
import { publicationAt, type SchoolPlanPublication } from "./school-publications";
import type { ResourceLink } from "./external-links";

export const TASK_LIST_ICONS = [
  "list",
  "book",
  "briefcase",
  "users",
  "flask",
  "calendar",
  "folder",
  "star",
  "pen",
  "clipboard",
  "bookmark",
  "graduation",
] as const;

export type TaskListIcon = (typeof TASK_LIST_ICONS)[number];

export type SchoolTaskList = {
  id: string;
  workspace_id: string;
  owner_id: string;
  name: string;
  icon: TaskListIcon;
  sort_order: number;
  created_at: string;
  updated_at: string;
};

export type SchoolTask = {
  id: string;
  workspace_id: string;
  academic_year_id: string;
  owner_id: string | null;
  author_name: string | null;
  kind: "personal" | "distributed";
  list_id?: string | null;
  title: string;
  description: string;
  department: string;
  due_date: string | null;
  due_time: string | null;
  resources: ResourceLink[];
  submission_url: string | null;
  source_business_id: string | null;
  deadline_from_source: boolean;
  completed_at: string | null;
  cancelled_at: string | null;
  created_at: string;
  updated_at: string;
  version: number;
};

export type TaskRecipient = {
  workspace_id: string;
  academic_year_id: string;
  task_id: string;
  teacher_id: string;
  user_id: string | null;
  recipient_name: string;
  assigned_at: string;
  completed_at: string | null;
  removed_at: string | null;
};

const recipientKey = z.object({ teacher_id: z.uuid(), user_id: z.uuid() });
export const taskDirectorySchema = z.array(recipientKey.extend({
  departments: z.array(z.string()).optional(), is_department_head: z.boolean().nullable().optional(),
  display_name: z.string(), department: z.string(), grade: z.number().int().min(1).max(6).nullable(),
}));
export type TaskTeacher = z.infer<typeof taskDirectorySchema>[number];
export type TaskData = {
  tasks: SchoolTask[];
  recipients: TaskRecipient[];
  directory: TaskTeacher[];
  lists?: SchoolTaskList[];
  flags?: string[];
  listsSupported?: boolean;
};

// PostgreSQL accepts all canonical 128-bit UUIDs, including legacy imported IDs.
// Database RPCs retain ownership, workspace and version checks.
const taskId = z.guid("할 일 식별자를 확인해 주세요.");
const listIdSchema = z.guid("목록 식별자를 확인해 주세요.");
const audienceSchema = z.array(recipientKey).min(1, "수신 교원을 선택해 주세요.").max(1000);
export const taskSaveSchema = z.object({
  workspace: z.uuid(), year: z.uuid(), id: taskId, version: z.number().int().min(0),
  kind: z.enum(["personal", "distributed"]),
  list_id: listIdSchema.nullable().optional(),
  title: z.string().trim().max(200),
  description: z.string().trim().max(4000),
  department: z.string().trim().max(60),
  due_date: isoDate.nullable(),
  due_time: z.string().regex(/^([01][0-9]|2[0-3]):[0-5][0-9]$/, "마감 시각을 확인해 주세요.").nullable(),
  resources: resourceList,
  submission_url: externalUrl.nullable(),
  source_business_id: z.string().min(1).max(80).nullable(),
  deadline_from_source: z.boolean(),
  audience: audienceSchema.optional(),
}).superRefine((task, context) => {
  if (!task.title && !task.source_business_id)
    context.addIssue({ code: "custom", path: ["title"], message: "제목을 입력해 주세요." });
  if (task.due_time && !task.due_date && !task.deadline_from_source)
    context.addIssue({ code: "custom", path: ["due_time"], message: "마감 시각을 지정하려면 마감일이 필요합니다." });
  if (task.kind === "distributed" && !task.version && !task.audience)
    context.addIssue({ code: "custom", path: ["audience"], message: "수신 교원을 선택해 주세요." });
  if (task.kind === "distributed" && task.list_id)
    context.addIssue({ code: "custom", path: ["list_id"], message: "학교 배포 업무는 개인 또는 사용자 지정 목록으로 이동할 수 없습니다." });
});

const taskCommand = z.object({ workspace: z.uuid(), id: taskId, version: z.number().int().positive() });
export const taskCommandSchema = z.discriminatedUnion("command", [
  taskCommand.extend({ command: z.literal("complete"), completed: z.boolean() }),
  taskCommand.extend({ command: z.literal("move"), list_id: listIdSchema.nullable() }),
  taskCommand.extend({ command: z.enum(["cancel", "delete"]) }),
  taskCommand.extend({ command: z.enum(["remove", "redo"]), teacher_id: z.uuid() }),
  taskCommand.extend({ command: z.literal("add"), audience: audienceSchema }),
]);

export const taskListSaveSchema = z.object({
  workspace: z.uuid(),
  id: listIdSchema,
  name: z.string().trim().min(1, "목록 이름을 입력해 주세요.").max(60, "목록 이름은 60자 이하로 입력해 주세요."),
  icon: z.enum(TASK_LIST_ICONS).default("list"),
});

export const taskListDeleteSchema = z.object({
  workspace: z.uuid(),
  id: listIdSchema,
});

export const taskListReorderSchema = z.object({
  workspace: z.uuid(),
  orderedIds: z.array(listIdSchema).max(100),
});

export type TaskTarget = {
  all: boolean; homerooms: boolean; departments: string[]; grades: number[]; teachers: string[];
};

export function taskAudience(teachers: TaskTeacher[], target: TaskTarget) {
  const matched = teachers.filter((teacher) => target.all || target.teachers.includes(teacher.teacher_id)
    || (teacher.departments ?? [teacher.department]).some(dept => !!dept && target.departments.includes(dept))
    || (teacher.grade !== null && (target.homerooms || target.grades.includes(teacher.grade))));
  return Array.from(new Map(matched.map(person => [person.user_id,person])).values());
}

export function urgentTask(dueDate: string | null, today: string, manual = false) {
  return manual || Boolean(dueDate && dueDate <= addDays(today,2));
}

const publishedWorkItem = z.object({
  id: z.string().min(1).max(80), text: z.string(), date: isoDate, department: z.string().optional(),
});
export type TaskSource = z.infer<typeof publishedWorkItem>;

function publicationWorkItems(release?: SchoolPlanPublication): TaskSource[] {
  const payload = release?.payload;
  if (!payload || typeof payload !== "object" || Array.isArray(payload) || !Array.isArray(payload.business))
    return [];
  return payload.business.flatMap((row) => {
    const result = publishedWorkItem.safeParse(row);
    return result.success ? [result.data] : [];
  });
}

export function taskPlanSources(publications: SchoolPlanPublication[], schoolYear: number, today: string, shared?: import("./shared-work").SharedWork) {
  const first = `${schoolYear}-03-01`, last = addDays(`${schoolYear + 1}-03-01`, -1);
  const date = today < first ? first : today > last ? last : today;
  const visible = publicationAt(publications, "plans", date);
  const current = new Map(publicationWorkItems(visible).map((item) => [item.id, item]));
  const history = new Map(current);
  for (const release of publications.filter((item) => item.domain === "plans" && item.starts_on <= date)
    .sort((a, b) => b.starts_on.localeCompare(a.starts_on) || b.source_version - a.source_version ||
      b.published_at.localeCompare(a.published_at))) {
    if (release.id === visible?.id) continue;
    for (const item of publicationWorkItems(release)) if (!history.has(item.id)) history.set(item.id, item);
  }
  if (shared) {
    current.clear();
    for (const entry of shared.entries) {
      history.set(entry.item.id,entry.item);
      if (!entry.deleted) current.set(entry.item.id,entry.item);
    }
  }
  return { current, history };
}

export function resolveSchoolTask(task: SchoolTask, sources: ReturnType<typeof taskPlanSources>, year?: string) {
  if (year && task.academic_year_id !== year) sources = { current: new Map(), history: new Map() };
  const sourceId = task.source_business_id;
  const source = sourceId ? sources.current.get(sourceId) : undefined;
  const previous = sourceId ? sources.history.get(sourceId) : undefined;
  return {
    title: source?.text ?? previous?.text ?? task.title,
    dueDate: task.deadline_from_source ? (source?.date ?? previous?.date ?? task.due_date) : task.due_date,
    dueTime: task.due_time?.slice(0, 5) ?? null,
    source, sourceMissing: Boolean(sourceId && !source),
  };
}

export function taskDeadlineLabel(date: string | null, time: string | null, today: string) {
  if (!date) return "";
  const dateText = date.slice(0, 4) === today.slice(0, 4) ? dateLabel(date) : `${date.slice(0, 4)}년 ${dateLabel(date)}`;
  return time ? `${dateText} ${time}` : dateText;
}

export function taskOverdue(date: string | null, time: string | null, today: string, clock: string) {
  return !!date && (date < today || (date === today && !!time && time <= clock));
}

export type TaskDateTone = "overdue" | "today" | "upcoming";

export type TaskDateDisplay = {
  tone: TaskDateTone;
  text: string;
};

/**
 * Formats an active task's due date for list display using KST date/time:
 * - Overdue: actual deadline date in danger tone
 * - Due today: "오늘" (plus time if set) in accent tone
 * - Upcoming: deadline date in secondary tone
 * - No due date: null (omitted)
 */
export function taskDateDisplay(
  dueDate: string | null,
  dueTime: string | null,
  today: string,
  clock: string,
): TaskDateDisplay | null {
  if (!dueDate) return null;
  if (taskOverdue(dueDate, dueTime, today, clock)) {
    return { tone: "overdue", text: taskDeadlineLabel(dueDate, dueTime, today) };
  }
  if (dueDate === today) {
    return { tone: "today", text: dueTime ? `오늘 ${dueTime}` : "오늘" };
  }
  return { tone: "upcoming", text: taskDeadlineLabel(dueDate, dueTime, today) };
}

function taskPriorityBucket(
  dueDate: string | null,
  dueTime: string | null,
  today: string,
  clock: string,
): number {
  if (!dueDate) return 3;
  if (taskOverdue(dueDate, dueTime, today, clock)) return 0;
  if (dueDate === today) return 1;
  return 2;
}

export function compareActiveTasks(
  a: { task: Pick<SchoolTask, "id" | "created_at">; detail: { dueDate: string | null; dueTime: string | null } },
  b: { task: Pick<SchoolTask, "id" | "created_at">; detail: { dueDate: string | null; dueTime: string | null } },
  today: string,
  clock: string,
): number {
  const bucketDiff =
    taskPriorityBucket(a.detail.dueDate, a.detail.dueTime, today, clock) -
    taskPriorityBucket(b.detail.dueDate, b.detail.dueTime, today, clock);
  if (bucketDiff !== 0) return bucketDiff;
  return (
    (a.detail.dueDate ?? "9999-12-31").localeCompare(b.detail.dueDate ?? "9999-12-31") ||
    (a.detail.dueTime ?? "24:00").localeCompare(b.detail.dueTime ?? "24:00") ||
    a.task.created_at.localeCompare(b.task.created_at) ||
    a.task.id.localeCompare(b.task.id)
  );
}

export const COMPLETED_RETENTION_DAYS = 30;
const COMPLETED_RETENTION_MS = COMPLETED_RETENTION_DAYS * 24 * 60 * 60 * 1000;

export function isWithinCompletedRetention(completedAt: string | null | undefined, nowMs: number): boolean {
  if (!completedAt) return false;
  const parsed = Date.parse(completedAt);
  if (Number.isNaN(parsed)) return false;
  return nowMs - parsed <= COMPLETED_RETENTION_MS;
}

export function sortCustomTaskLists(lists: SchoolTaskList[]): SchoolTaskList[] {
  return [...lists].sort(
    (a, b) =>
      a.sort_order - b.sort_order ||
      a.created_at.localeCompare(b.created_at) ||
      a.id.localeCompare(b.id),
  );
}

