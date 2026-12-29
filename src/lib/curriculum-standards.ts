import type { SchoolType } from "./domain";
import { curriculumGroupRank, orderedCurriculumGroups } from "./curriculum-group-order";
import { MIDDLE_2022_GROUPS, MIDDLE_2022_MINIMUM, MIDDLE_2022_SOURCE, MIDDLE_2015_SOURCE } from "./curriculum-design";
import { isCreativeGroup, type MiddleRevision } from "./middle-curriculum";

export type CurriculumArea = "subject" | "autonomy" | "creative" | "free";

export const CURRICULUM_AREA_META: Record<
  CurriculumArea,
  { label: string; shortLabel: string; subtotalLabel: string; rank: number }
> = {
  subject: {
    label: "교과",
    shortLabel: "교과",
    subtotalLabel: "교과 소계",
    rank: 0,
  },
  autonomy: {
    label: "학교자율시간",
    shortLabel: "자율시간",
    subtotalLabel: "학교자율시간 소계",
    rank: 1,
  },
  creative: {
    label: "창의적 체험활동",
    shortLabel: "창의적 체험활동",
    subtotalLabel: "창의적 체험활동 소계",
    rank: 2,
  },
  free: {
    label: "자유학기 활동",
    shortLabel: "자유학기 활동",
    subtotalLabel: "자유학기 활동 소계",
    rank: 3,
  },
};

export type StandardGroupRule = Readonly<{
  key: string;
  label: string;
  hours: number;
  cannotReduce?: boolean;
}>;

export type CurriculumStandard = Readonly<{
  version: MiddleRevision;
  label: string;
  source: string;
  verified: boolean;
  subjectTotal: number;
  creativeTotal: number;
  grandTotal: number;
  groups: readonly StandardGroupRule[];
  freeActivities: readonly string[];
  creativeAreas: readonly string[];
  freeMinimum: number;
  informationMinimum: number;
  subjectLimit: number;
  sportsTotal: number;
  autonomyRequired: boolean;
}>;

const MIDDLE_STANDARD_GROUPS: readonly StandardGroupRule[] = MIDDLE_2022_GROUPS.map((g) => ({
  key: g.key,
  label: g.label,
  hours: g.hours,
  cannotReduce: g.key === "체육" || g.key === "예술",
}));

const MIDDLE_SUBJECT_STANDARD_SUM = MIDDLE_2022_GROUPS.filter((g) => g.key !== "창체").reduce(
  (sum, g) => sum + g.hours,
  0,
);
const MIDDLE_CREATIVE_STANDARD_SUM =
  MIDDLE_2022_GROUPS.find((g) => g.key === "창체")?.hours ?? 306;

export function curriculumStandardFor(
  schoolType: SchoolType,
  cohortYear: number,
  credits = false,
): CurriculumStandard | null {
  if (schoolType !== "중학교" || credits) return null;
  const version: MiddleRevision = cohortYear >= 2025 ? "2022" : "2015";
  return {
    version,
    label: version === "2022" ? "2022 개정 교육과정" : "2015 개정 교육과정",
    source: version === "2022" ? MIDDLE_2022_SOURCE : MIDDLE_2015_SOURCE,
    verified: true,
    subjectTotal: MIDDLE_SUBJECT_STANDARD_SUM,
    creativeTotal: MIDDLE_CREATIVE_STANDARD_SUM,
    grandTotal: MIDDLE_2022_MINIMUM,
    groups: MIDDLE_STANDARD_GROUPS,
    freeMinimum: version === "2022" ? 102 : 170,
    informationMinimum: version === "2022" ? 68 : 34,
    subjectLimit: 8,
    sportsTotal: 136,
    autonomyRequired: version === "2022",
    freeActivities:
      version === "2022"
        ? ["주제선택활동", "진로탐색활동"]
        : ["주제선택활동", "예술·체육활동", "동아리활동", "진로탐색활동"],
    creativeAreas:
      version === "2022"
        ? ["자율·자치 활동", "동아리 활동", "진로 활동"]
        : ["자율 활동", "동아리 활동", "봉사 활동", "진로 활동"],
  };
}

export function isSchoolAutonomyGroup(name: string): boolean {
  return /학교\s*자율\s*시간/.test(name);
}

export function isFreeActivityGroup(name: string): boolean {
  return /자유\s*학기\s*활동|^자유\s*학기$/.test(name.trim());
}

export function isFreeActivitySubject(name: string): boolean {
  const compact = name.replace(/[\s·⋅]/g, "");
  return /주제선택활동|진로탐색활동|자유학기/.test(compact);
}

export const AREA_BY_LABEL: Readonly<Record<string, CurriculumArea>> = Object.fromEntries(
  (Object.entries(CURRICULUM_AREA_META) as [CurriculumArea, (typeof CURRICULUM_AREA_META)[CurriculumArea]][]).flatMap(
    ([area, meta]) => [
      [meta.label, area],
      [meta.label.replace(/\s+/g, ""), area],
      [meta.shortLabel, area],
      [meta.shortLabel.replace(/\s+/g, ""), area],
    ],
  ),
);

export function areaFromLabel(raw: string): CurriculumArea | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed === "subject" || trimmed === "autonomy" || trimmed === "creative" || trimmed === "free") {
    return trimmed;
  }
  const compact = trimmed.replace(/[\s·⋅ㆍ]/g, "");
  if (AREA_BY_LABEL[trimmed]) return AREA_BY_LABEL[trimmed];
  if (AREA_BY_LABEL[compact]) return AREA_BY_LABEL[compact];
  if (/^창체$/.test(compact)) return "creative";
  if (/^자유학기$/.test(compact)) return "free";
  return null;
}

const AREA_AUTO_DEFAULT_GROUPS: Record<CurriculumArea, readonly string[]> = {
  subject: [],
  autonomy: ["학교자율시간"],
  creative: ["창의적 체험활동"],
  free: ["자유학기 활동", "자유학기활동"],
};

export function defaultGroupForArea(area: CurriculumArea): string {
  if (area === "autonomy") return "학교자율시간";
  if (area === "free") return "자유학기 활동";
  return "";
}

export function isAutoDefaultGroup(area: CurriculumArea, group: string): boolean {
  const trimmed = group.trim();
  if (!trimmed) return true;
  return AREA_AUTO_DEFAULT_GROUPS[area].includes(trimmed) ||
    trimmed === CURRICULUM_AREA_META[area].label;
}

export function recommendedGroupsForArea(
  area: CurriculumArea,
  schoolType: SchoolType,
  cohortYear: number,
  existingGroups: readonly string[] = [],
): string[] {
  const standard = curriculumStandardFor(schoolType, cohortYear, false);
  const base: string[] =
    area === "subject"
      ? (standard
          ? standard.groups.filter((g) => g.key !== "창체").map((g) => g.label)
          : ["국어", "사회", "수학", "과학", "체육", "예술", "영어", "선택"])
      : area === "autonomy"
        ? ["학교자율시간"]
        : area === "creative"
          ? (standard?.version === "2015"
              ? ["자율활동", "동아리활동", "봉사활동", "진로활동"]
              : ["자율·자치활동", "동아리활동", "진로활동", "봉사활동"])
          : ["자유학기 활동"];
  const seen = new Set<string>(base);
  const out = [...base];
  for (const name of existingGroups) {
    const trimmed = name.trim();
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    out.push(trimmed);
  }
  return out;
}

export function classifyCurriculumArea(
  groupName: string,
  subjectName = "",
  explicitArea?: CurriculumArea | null,
): CurriculumArea {
  if (explicitArea) return explicitArea;
  if (isFreeActivityGroup(groupName) || (!isCreativeGroup(groupName) && isFreeActivitySubject(subjectName))) {
    return "free";
  }
  if (isCreativeGroup(groupName)) return "creative";
  if (isSchoolAutonomyGroup(groupName)) return "autonomy";
  return "subject";
}

const STANDARD_SUBJECT_ORDER: readonly string[] = [
  "국어",
  "사회",
  "역사",
  "도덕",
  "수학",
  "과학",
  "기술·가정",
  "기술가정",
  "정보",
  "체육",
  "음악",
  "미술",
  "영어",
  "한문",
  "환경",
  "보건",
  "진로와 직업",
  "자율·자치 활동",
  "자율·자치활동",
  "자율 활동",
  "자율활동",
  "동아리 활동",
  "동아리활동",
  "봉사 활동",
  "봉사활동",
  "진로 활동",
  "진로활동",
  "학교스포츠클럽",
  "학교스포츠클럽 활동",
  "주제선택활동",
  "주제선택 활동",
  "진로탐색활동",
  "진로탐색 활동",
];

const standardSubjectRankMap = new Map(
  STANDARD_SUBJECT_ORDER.map((label, index) => [
    label.replace(/[\s·⋅]/g, ""),
    index,
  ]),
);

export function standardSubjectRank(name: string): number {
  const normalized = name.replace(/[\s·⋅]/g, "");
  const exact = standardSubjectRankMap.get(normalized);
  if (/스포츠클럽/.test(normalized)) return (standardSubjectRankMap.get("동아리활동") ?? 22) + 0.5;
  if (exact !== undefined) return exact;
  if (/생활(독일어|프랑스어|스페인어|중국어|일본어|러시아어|아랍어|베트남어)/.test(normalized)) return 15;
  return 500;
}

/**
 * Curriculum 3.0 display ordering:
 * 1) Area (subject -> autonomy -> creative -> free)
 * 2) National group order
 * 3) Explicit teacher-reordered curriculum_position (if set)
 * 4) Standard Korean curriculum subject sequence (e.g. 사회 -> 역사 -> 도덕, 자율·자치 -> 동아리 -> 진로)
 * 5) Korean alphabetical fallback
 */
export function orderedCurriculumSubjectsV3<
  T extends { id: string; group_id: string; name: string; curriculum_position?: number | null },
>(subjects: readonly T[], groups: readonly { id: string; name: string }[]): T[] {
  const groupById = new Map(groups.map((g) => [g.id, g]));
  const groupPositions = new Map(
    orderedCurriculumGroups(groups).map((group, index) => [group.id, index]),
  );
  const fallback = groups.length + 1;
  return [...subjects].sort((a, b) => {
    const groupA = groupById.get(a.group_id)?.name ?? "";
    const groupB = groupById.get(b.group_id)?.name ?? "";
    const areaDiff =
      CURRICULUM_AREA_META[classifyCurriculumArea(groupA, a.name)].rank -
      CURRICULUM_AREA_META[classifyCurriculumArea(groupB, b.name)].rank;
    if (areaDiff !== 0) return areaDiff;

    const groupDiff =
      (groupPositions.get(a.group_id) ?? fallback) -
      (groupPositions.get(b.group_id) ?? fallback);
    if (groupDiff !== 0) return groupDiff;

    const posA = a.curriculum_position;
    const posB = b.curriculum_position;
    if (posA != null || posB != null) {
      return (posA ?? Number.MAX_SAFE_INTEGER) - (posB ?? Number.MAX_SAFE_INTEGER);
    }

    const stdDiff = standardSubjectRank(a.name) - standardSubjectRank(b.name);
    if (stdDiff !== 0) return stdDiff;

    const groupRankDiff = curriculumGroupRank(groupA) - curriculumGroupRank(groupB);
    if (groupRankDiff !== 0) return groupRankDiff;

    return a.name.localeCompare(b.name, "ko") || a.id.localeCompare(b.id);
  });
}

/** General middle-school subject-limit rule. Local or approved exceptions remain reviews. */
export function countsTowardMiddleSubjectLimit(
  groupName: string,
  subjectName: string,
  revision: MiddleRevision,
  explicitArea?: CurriculumArea | null,
): boolean {
  const area = classifyCurriculumArea(groupName, subjectName, explicitArea);
  if (area === "creative" || area === "free") return false;
  if (area === "autonomy" && revision === "2022") return false;
  const group = groupName.replace(/[\s·⋅]/g, "");
  const name = subjectName.replace(/[\s·⋅]/g, "");
  if (/^(체육|예술)/.test(group) || /^(체육|음악|미술)$/.test(name)) return false;
  if (/선택/.test(group) && /^(환경|보건|진로와직업)$/.test(name)) return false;
  return true;
}

/** Maximum possible counted courses for one student, not a sum of all offered alternatives.
 * Null means the choice configuration is incomplete or inconsistent.
 */
export function maximumStudentSubjectCount(
  countedIds: readonly string[],
  activeIds: readonly string[],
  choices: readonly { subjectIds: readonly string[]; requiredCount: number }[],
): number | null {
  const active = new Set(activeIds), counted = new Set(countedIds), assigned = new Set<string>();
  let total = counted.size;
  for (const choice of choices) {
    const ids = choice.subjectIds.filter(id => active.has(id));
    if (choice.subjectIds.some(id => assigned.has(id))) return null;
    choice.subjectIds.forEach(id => assigned.add(id));
    if (!ids.length) continue;
    if (!Number.isInteger(choice.requiredCount) || choice.requiredCount < 1 || choice.requiredCount > ids.length) return null;
    const n = ids.filter(id => counted.has(id)).length;
    total -= n - Math.min(n, choice.requiredCount);
  }
  return total;
}
