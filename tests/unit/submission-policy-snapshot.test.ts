import { describe,it,expect } from "vitest";
import { submissionReportPolicy } from "../../src/lib/teaching-submissions";
import { emptySchoolAssessmentPolicy } from "../../src/lib/school-assessment-policy";
describe("submitted school policy",()=>{
  const scope="assessment_2" as const;
  const policy={...emptySchoolAssessmentPolicy(),policy:"과거 원문"};
  it("never infers legacy or lesson policy",()=>{
    expect(submissionReportPolicy({scope})).toBeUndefined();
    expect(submissionReportPolicy({scope:"lesson",assessment_policy_version:1,assessment_policy_snapshot:policy})).toBeUndefined();
  });
  it("distinguishes no policy from an actual pinned snapshot",()=>{
    expect(submissionReportPolicy({scope,assessment_policy_version:0,assessment_policy_snapshot:null})).toEqual({kind:"ready",version:0,policy:null});
    expect(submissionReportPolicy({scope,assessment_policy_version:1,assessment_policy_snapshot:policy})).toEqual({kind:"ready",version:1,policy});
  });
  it("does not silently substitute the latest policy if a recorded snapshot is unavailable",()=>{
    expect(submissionReportPolicy({scope,assessment_policy_version:1})).toEqual({kind:"error"});
    expect(submissionReportPolicy({scope,assessment_policy_version:0,assessment_policy_snapshot:policy})).toEqual({kind:"error"});
  });
});
