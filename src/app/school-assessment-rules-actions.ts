"use server";
import { z } from "zod";
import { schoolAssessmentRulesSchema } from "../lib/school-assessment-rules";
import { revision, schoolSettingStore } from "../lib/supabase/school-settings";

const store = schoolSettingStore({
  name: "assessment_rules",
  label: "평가 운영 기준",
  noun: "기준",
  input: schoolAssessmentRulesSchema,
  snapshot: z.object({
    version: revision,
    rules: schoolAssessmentRulesSchema.nullable(),
    updated_at: z.string().nullable(),
  }).refine(value => value.version === 0
    ? value.rules === null && value.updated_at === null
    : value.rules !== null && value.updated_at !== null),
});

export async function readSchoolAssessmentRules(workspace: string, yearId: string, version?: number) {
  return store.read(workspace, yearId, version);
}

export async function listSchoolAssessmentRuleVersions(workspace: string, yearId: string) {
  return store.list(workspace, yearId);
}

export async function saveSchoolAssessmentRules(workspace: string, yearId: string, expectedVersion: number, input: unknown) {
  return store.save(workspace, yearId, expectedVersion, input);
}
