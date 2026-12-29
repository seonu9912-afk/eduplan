"use server";
import { z } from "zod";
import { schoolAssessmentPolicySchema } from "../lib/school-assessment-policy";
import { revision, schoolSettingStore } from "../lib/supabase/school-settings";

const store = schoolSettingStore({
  name: "assessment_policy",
  label: "공통 평가 방침",
  noun: "방침",
  input: schoolAssessmentPolicySchema,
  snapshot: z.object({
    version: revision,
    policy: schoolAssessmentPolicySchema.nullable(),
    updated_at: z.string().nullable(),
  }).refine(value => value.version === 0
    ? value.policy === null && value.updated_at === null
    : value.policy !== null && value.updated_at !== null),
});

export async function readSchoolAssessmentPolicy(workspace: string, yearId: string, version?: number) {
  return store.read(workspace, yearId, version);
}

export async function listSchoolAssessmentPolicyVersions(workspace: string, yearId: string) {
  return store.list(workspace, yearId);
}

export async function saveSchoolAssessmentPolicy(workspace: string, yearId: string, expectedVersion: number, input: unknown) {
  return store.save(workspace, yearId, expectedVersion, input);
}
