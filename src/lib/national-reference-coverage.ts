import type { NationalReference } from "./national-reference";

export const curriculumOriginalUrl = "https://ncic.re.kr/inv/org/list.do";
export const achievementLevelLibraryUrl = "https://ncic.re.kr/bbs/standard/list.do";

// Verified NCIC publication pages, not a claim that their attachments are imported.
const middleLevelPages: Record<string, string> = {
  "정보": "https://ncic.re.kr/bbs/standard/view/774.do?page=4&searchkey=&searchword=",
  "한문": "https://ncic.re.kr/bbs/standard/view/775.do?page=4&searchkey=&searchword=",
  "보건": "https://ncic.re.kr/bbs/standard/view/776.do?page=4&searchkey=&searchword=",
};

export function referenceSourceLinks(school: string, version: string, subject: string) {
  const specific = school === "중학교" && version === "2022 개정" ? middleLevelPages[subject] : undefined;
  return { official: curriculumOriginalUrl, levels: specific ?? achievementLevelLibraryUrl, specific: !!specific };
}

export function referenceCoverage(data: NationalReference) {
  const official = data.official.length;
  const quoted = data.source?.standards.length ?? 0;
  const levels = data.source?.standards.reduce((total, standard) => total + standard.groups.length, 0) ?? 0;
  const areas = data.source?.areas.reduce((total, area) => total + area.levels.length, 0) ?? 0;
  return { official, quoted, levels, areas, hasLevelSource: data.source !== null };
}
