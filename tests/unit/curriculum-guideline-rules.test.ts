import { describe, expect, it } from "vitest";
import { countsTowardMiddleSubjectLimit as counts, maximumStudentSubjectCount as maximum, curriculumStandardFor } from "../../src/lib/curriculum-standards";

describe("middle curriculum guideline profiles", () => {
  it("uses admission cohort rather than operation year", () => {
    const old = curriculumStandardFor("중학교",2024)!;
    const now = curriculumStandardFor("중학교",2025)!;
    expect([old.freeMinimum,old.informationMinimum,old.autonomyRequired]).toEqual([170,34,false]);
    expect([now.freeMinimum,now.informationMinimum,now.autonomyRequired]).toEqual([102,68,true]);
    expect(old.creativeAreas).toContain("봉사 활동");
    expect(now.creativeAreas).not.toContain("봉사 활동");
  });
  it("excludes eligible subjects, not the entire elective group", () => {
    expect(counts("선택","한문","2022")).toBe(true);
    expect(counts("선택","생활 일본어","2022")).toBe(true);
    expect(counts("선택","환경","2022")).toBe(false);
    expect(counts("예술(음악/미술)","미술","2015")).toBe(false);
    expect(counts("창의적 체험활동","학교스포츠클럽","2022")).toBe(false);
    expect(counts("학교자율시간","지역 탐구","2022")).toBe(false);
  });
  it("uses maximum counted courses across a mixed choice set", () => {
    expect(maximum(["a","b","c"],["a","b","c","d"],[{subjectIds:["b","c","d"],requiredCount:1}])).toBe(2);
    expect(maximum(["a","b"],["a","b"],[{subjectIds:["b"],requiredCount:2}])).toBeNull();
  });
});
