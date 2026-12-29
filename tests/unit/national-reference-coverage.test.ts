import { describe, expect, it } from "vitest";
import { referenceSubject } from "../../src/lib/national-reference";
import { referenceCoverage, referenceSourceLinks, achievementLevelLibraryUrl } from "../../src/lib/national-reference-coverage";

describe("national reference coverage", () => {
  it("supports the health subject without inventing records", () => {
    expect(referenceSubject("보건")).toBe("보건");
    expect(referenceCoverage({ official: [], source: null })).toEqual({
      official: 0, quoted: 0, levels: 0, areas: 0, hasLevelSource: false,
    });
  });
  it("links missing middle-school 2022 references to their official publication", () => {
    for (const subject of ["정보", "한문", "보건"]) {
      const result = referenceSourceLinks("중학교", "2022 개정", subject);
      expect(result.specific).toBe(true);
      expect(result.levels).toContain("https://ncic.re.kr/bbs/standard/view/");
    }
  });
  it("does not mislabel a 2022 middle-school source as another curriculum", () => {
    expect(referenceSourceLinks("중학교", "2015 개정", "정보").levels).toBe(achievementLevelLibraryUrl);
    expect(referenceSourceLinks("고등학교", "2022 개정", "한문").specific).toBe(false);
  });
});
