"use server";
import { z } from "zod";
import { schoolCrossCurricularSchema } from "../lib/school-cross-curricular";
import { revision, schoolSettingStore } from "../lib/supabase/school-settings";

const store = schoolSettingStore({
  name: "cross_curricular",
  label: "범교과 주제학습 기준",
  noun: "기준",
  input: schoolCrossCurricularSchema,
  snapshot: z.object({
    version: revision,
    settings: schoolCrossCurricularSchema.nullable(),
    updated_at: z.string().nullable(),
  }).refine(value => value.version === 0
    ? value.settings === null && value.updated_at === null
    : value.settings !== null && value.updated_at !== null),
});

export async function readSchoolCrossCurricular(workspace: string, yearId: string, version?: number) {
  return store.read(workspace, yearId, version);
}

export async function listSchoolCrossCurricularVersions(workspace: string, yearId: string) {
  return store.list(workspace, yearId);
}

export async function saveSchoolCrossCurricular(workspace: string, yearId: string, expectedVersion: number, input: unknown) {
  return store.save(workspace, yearId, expectedVersion, input);
}
