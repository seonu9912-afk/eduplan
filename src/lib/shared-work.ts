import { z } from "zod";
import { annualSchema, type AnnualPlan } from "./academic";
import { workItemChoice } from "./work-operation-items";
import type { TeacherDirectory } from "./staffing";

export type WorkItem = AnnualPlan["business"][number];
export const sharedWorkSchema = z.object({
  departments: annualSchema.shape.departments,
  operations: z.array(z.string()),
  version: z.number().int(),
  entries: z.array(
    z.object({
      item: annualSchema.shape.business.element,
      owner: z.string().nullable(),
      version: z.number().int(),
      deleted: z.boolean(),
    }),
  ),
  activatedAt: z.string(),
  changes: z.array(
    z.object({
      id: z.string(),
      at: z.string(),
      rows: z.array(
        z.object({
          title: z.string(),
          before: z.string().optional(),
          after: z.string().optional(),
        }),
      ),
    }),
  ),
});
export type SharedWork = z.infer<typeof sharedWorkSchema>;
export type WorkEntry = SharedWork["entries"][number];
export function sharedWorkFields(
  work: SharedWork,
): Pick<AnnualPlan, "departments" | "business" | "workSettings"> {
  return {
    departments: work.departments,
    workSettings: {
      operationNames: work.operations,
      dutyEnabled: work.operations.includes("당직"),
    },
    business: work.entries
      .filter((entry) => !entry.deleted)
      .map((entry) => entry.item),
  };
}
export function workSignature(item: WorkItem) {
  return JSON.stringify([
    item.date,
    item.department,
    workItemChoice(item),
    item.text.trim(),
    item.time?.trim() ?? "",
    item.location?.trim() ?? "",
    item.participants?.trim() ?? "",
  ]);
}
export function workDepartmentOptions(configured:readonly string[],directory:readonly TeacherDirectory[]=[]){
  return [...new Set([...directory.filter(p=>p.active).map(p=>p.department),...configured].filter(Boolean))];
}
export function defaultWorkDepartment(user:string, configured:readonly string[], directory:readonly TeacherDirectory[]=[]){
  const person=directory.find(p=>p.active&&p.user_id===user&&p.department);
  return person?.department??"";
}
export function canChangeWork(user: string, role: string, entry: WorkEntry, directory:readonly TeacherDirectory[] = []) {
  return !entry.deleted && (role === "admin" || entry.owner === user || (!!entry.item.department && directory.some(p=>p.active&&p.is_department_head&&p.user_id===user&&p.department===entry.item.department)));
}
const workRows = z.array(annualSchema.shape.business.element);
export const workCommandSchema = z.discriminatedUnion("op", [
  z.object({ op: z.literal("create"), items: workRows.length(1) }),
  z.object({ op: z.literal("batch"), items: workRows.min(1).max(300) }),
  z.object({ op: z.literal("transfer"), items: workRows.min(1).max(3000) }),
  z.object({
    op: z.literal("edit"),
    id: z.string().min(1).max(80),
    version: z.number().int().positive(),
    items: workRows.length(1),
  }),
  z.object({
    op: z.literal("delete"),
    id: z.string().min(1).max(80),
    version: z.number().int().positive(),
  }),
  z.object({
    op: z.literal("settings"),
    version: z.number().int().positive(),
    departments: annualSchema.shape.departments,
    operations: z.array(z.string().trim().min(1).max(40)).max(20),
  }),
]);
export type WorkCommand = z.infer<typeof workCommandSchema>;
