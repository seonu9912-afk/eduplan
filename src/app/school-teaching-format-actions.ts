"use server";
import { z } from "zod";
import { schoolTeachingFormatSchema } from "../lib/school-teaching-format";
import { revision, schoolSettingStore } from "../lib/supabase/school-settings";

const store = schoolSettingStore({
  name: "teaching_format",
  label: "공통 작성·출력 양식",
  noun: "양식",
  input: schoolTeachingFormatSchema,
  snapshot: z.object({
    version: revision,
    settings: schoolTeachingFormatSchema.nullable(),
    updated_at: z.string().nullable(),
  }).refine(value => value.version === 0
    ? value.settings === null && value.updated_at === null
    : value.settings !== null && value.updated_at !== null),
});

export async function readSchoolTeachingFormat(workspace: string, yearId: string, version?: number) {
  return store.read(workspace, yearId, version);
}

export async function listSchoolTeachingFormatVersions(workspace: string, yearId: string) {
  return store.list(workspace, yearId);
}

export async function saveSchoolTeachingFormat(workspace: string, yearId: string, expectedVersion: number, input: unknown) {
  return store.save(workspace, yearId, expectedVersion, input);
}
