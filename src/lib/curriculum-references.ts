import {
  freeSemesterKeys,
  pairedInputBasis,
  resolveSubjectArea,
  resolveSubjectGroup,
  resolveSubjectName,
  semesterScenarios,
  weekRule,
  type CurriculumDocument,
} from "./curriculum-design";
import { canPlan } from "./planning-completion";
import {
  operatingPublishedTerms,
  publishedCurriculumRows,
} from "./published-curriculum-table";
import { type CurriculumArea } from "./curriculum-standards";
import type { Context } from "./models";

export type CurriculumReferenceSourceMode = "draft" | "published" | "auto";

export type CertificateSubjectMapping = Record<
  string,
  { certificateId: string; certificateName: string }
>;

export type CurriculumReferenceItem = {
  key: string;
  planId: string;
  cohortYear: number;
  subjectId: string;
  grade: number;
  semester: number;
  area: CurriculumArea;
  group: string;
  name: string;
  certificateSubjectId: string;
  certificateSubjectName: string;
  unit: "hours" | "credits";
  totalHours: number | null;
  /** Authoritative explicit weekly hours (null if only total hours were entered or elective). */
  weeklyRaw: number | null;
  /** Converted weekly estimate from total / weeks when weeklyRaw is absent (for staffing estimation only; never auto-assigns fractional periods to timetable). */
  weeklyConverted: number | null;
  /** True when weeklyConverted had to be estimated from total hours or unconfirmed weeks. */
  estimated: boolean;
  elective: boolean;
  choiceSetId: string | null;
  excluded: boolean;
  source: "draft" | "published";
  sourceVersion: number;
};

export type CurriculumReferenceBundle = {
  year: number;
  source: "draft" | "published" | "mixed" | "none";
  items: CurriculumReferenceItem[];
  byKey: Map<string, CurriculumReferenceItem>;
  sourceVersions: Record<string, number>;
  /** Optional working-draft comparison for timetable planners with curriculum permission. */
  draftComparison?: CurriculumReferenceItem[];
};

export type SubjectNameMatch<T extends { subjectId: string; name: string }> = {
  exact: T | null;
  candidates: T[];
  ambiguous: boolean;
};

export type ReferenceLinkStatus = "ok" | "renamed" | "recheck";

export type ReconciledReferenceLink = {
  subjectId: string;
  previousName?: string;
  currentName?: string;
  status: ReferenceLinkStatus;
  reference?: CurriculumReferenceItem;
  candidates: CurriculumReferenceItem[];
  versionChanged: boolean;
};

/** Normalize whitespace strictly for search matching — never mutates stored names. */
export function normalizeSearchName(value: string): string {
  return value.replace(/\s+/g, "").toLocaleLowerCase("ko-KR");
}

/** Match a query against reference items using exact match first, then whitespace-normalized search. */
export function matchCurriculumSubjectName<
  T extends { subjectId: string; name: string },
>(query: string, items: readonly T[]): SubjectNameMatch<T> {
  const trimmed = query.trim();
  if (!trimmed) return { exact: null, candidates: [], ambiguous: false };

  const uniqueById = new Map<string, T>();
  for (const item of items) {
    if (!uniqueById.has(item.subjectId)) uniqueById.set(item.subjectId, item);
  }
  const unique = [...uniqueById.values()];

  const exactMatches = unique.filter((item) => item.name.trim() === trimmed);
  if (exactMatches.length === 1) {
    return { exact: exactMatches[0], candidates: exactMatches, ambiguous: false };
  }
  if (exactMatches.length > 1) {
    return { exact: null, candidates: exactMatches, ambiguous: true };
  }

  const normalized = normalizeSearchName(trimmed);
  const wsMatches = unique.filter(
    (item) => normalizeSearchName(item.name) === normalized,
  );
  if (wsMatches.length === 1) {
    return { exact: wsMatches[0], candidates: wsMatches, ambiguous: false };
  }
  if (wsMatches.length > 1) {
    return { exact: null, candidates: wsMatches, ambiguous: true };
  }

  const partial = unique.filter((item) =>
    normalizeSearchName(item.name).includes(normalized),
  );
  return {
    exact: null,
    candidates: partial,
    ambiguous: partial.length > 1,
  };
}

export function curriculumRefKey(
  planId: string,
  subjectId: string,
  grade: number,
  semester: number,
): string {
  return `${planId}|${subjectId}|${grade}|${semester}`;
}

function resolveCertificate(
  subjectId: string,
  subjectName: string,
  mapping?: CertificateSubjectMapping,
): { id: string; name: string } {
  const mapped = mapping?.[subjectId];
  if (mapped && mapped.certificateId && mapped.certificateName.trim()) {
    return { id: mapped.certificateId, name: mapped.certificateName.trim() };
  }
  return { id: subjectId, name: subjectName };
}

function buildFromDraft(
  c: Context,
  year: number,
  mapping?: CertificateSubjectMapping,
): { items: CurriculumReferenceItem[]; sourceVersions: Record<string, number> } {
  const designs = c.operations?.designs ?? {};
  const groupNameById = new Map(c.groups.map((g) => [g.id, g.name]));
  const items: CurriculumReferenceItem[] = [];
  const sourceVersions: Record<string, number> = {};

  for (const grade of c.grades) {
    const cohortYear = year - grade + 1;
    const plan = c.plans.find((p) => p.cohort_year === cohortYear);
    if (!plan) continue;
    const doc: CurriculumDocument | undefined = designs[plan.id];
    if (!doc) continue;

    sourceVersions[plan.id] = plan.version;
    const excluded = new Set(doc.excludedSubjectIds ?? []);
    const unit: "hours" | "credits" = plan.unit === "credits" ? "credits" : "hours";
    const freeKeys = new Set(freeSemesterKeys(doc));

    for (const semester of [1, 2] as const) {
      const weeks = weekRule(doc, grade, semester);
      const termKey = `${grade}:${semester}`;
      const isFreeTerm = freeKeys.has(termKey);

      for (const subject of c.subjects) {
        const rawGroup = groupNameById.get(subject.group_id) ?? "";
        const area = resolveSubjectArea(doc, subject.id, rawGroup, subject.name);
        const group = resolveSubjectGroup(doc, subject.id, rawGroup);
        const name = resolveSubjectName(doc, subject.id, subject.name);
        const isExcluded = excluded.has(subject.id);

        const cell = doc.cells.find(
          (entry) =>
            entry.subjectId === subject.id &&
            entry.grade === grade &&
            entry.semester === semester,
        );
        if (!cell && !isExcluded) continue;

        const scenarios = cell ? semesterScenarios(doc, cell) : null;
        const totalHours = scenarios
          ? isFreeTerm
            ? scenarios.adjusted
            : scenarios.normal
          : null;
        const basis = cell ? pairedInputBasis(doc, cell) : null;
        const hasExplicitWeekly =
          cell != null &&
          unit === "hours" &&
          basis !== "total" &&
          Number.isFinite(cell.weekly) &&
          cell.weekly >= 0;

        // Avoid double-counting normal vs free semester: pick active semester hours only
        const weeklyRaw = hasExplicitWeekly
          ? isFreeTerm
            ? scenarios?.adjustedWeekly ?? cell.weekly
            : cell.weekly
          : unit === "credits" && cell
            ? cell.weekly
            : null;
        const weeklyConverted =
          weeklyRaw != null
            ? weeklyRaw
            : totalHours != null && weeks.count > 0
              ? Number((totalHours / weeks.count).toFixed(2))
              : null;
        const estimated =
          (weeklyRaw == null && weeklyConverted != null) ||
          weeks.status !== "confirmed";

        const choiceSet = (doc.choiceSets ?? []).find(
          (set) =>
            set.grade === grade &&
            set.semester === semester &&
            set.requiredCount < set.subjectIds.length &&
            set.subjectIds.includes(subject.id),
        );
        const cert = resolveCertificate(subject.id, name, mapping);

        items.push({
          key: curriculumRefKey(plan.id, subject.id, grade, semester),
          planId: plan.id,
          cohortYear,
          subjectId: subject.id,
          grade,
          semester,
          area,
          group,
          name,
          certificateSubjectId: cert.id,
          certificateSubjectName: cert.name,
          unit,
          totalHours,
          weeklyRaw,
          weeklyConverted,
          estimated,
          elective: Boolean(choiceSet),
          choiceSetId: choiceSet?.id ?? null,
          excluded: isExcluded,
          source: "draft",
          sourceVersion: plan.version,
        });
      }
    }
  }

  return { items, sourceVersions };
}

function areaFromCategory(category: string): CurriculumArea {
  if (/창의적|창체/.test(category)) return "creative";
  if (/학교\s*자율/.test(category)) return "autonomy";
  if (/자유\s*학기/.test(category)) return "free";
  return "subject";
}

function buildFromPublished(
  c: Context,
  year: number,
  mapping?: CertificateSubjectMapping,
): { items: CurriculumReferenceItem[]; sourceVersions: Record<string, number> } {
  const terms = operatingPublishedTerms(c);
  const rows = publishedCurriculumRows(c, terms);
  const items: CurriculumReferenceItem[] = [];
  const sourceVersions: Record<string, number> = {};

  terms.forEach(({ grade, semester, plan }, idx) => {
    if (!plan) return;
    const cohortYear = year - grade + 1;
    const planRecord = c.plans.find((p) => p.cohort_year === cohortYear);
    const planId = planRecord?.id ?? plan.id;
    sourceVersions[planId] = plan.version;
    const unit: "hours" | "credits" = plan.unit === "credits" ? "credits" : "hours";
    const weeks =
      plan.design?.termWeeks?.[`${year}:${semester}`]?.count ??
      plan.design?.weeks?.[String(year)]?.count ??
      16;

    for (const row of rows) {
      const value = row.values[idx];
      if (!value || value.actual === null) continue;
      const choiceSet = plan.design?.choiceSets?.find(
        (set) =>
          set.grade === grade &&
          set.semester === semester &&
          set.requiredCount < set.subjectIds.length &&
          set.subjectIds.includes(row.id),
      );
      const weeklyRaw = unit === "hours" && !choiceSet ? value.weekly : null;
      const weeklyConverted =
        weeklyRaw != null
          ? weeklyRaw
          : weeks > 0
            ? Number((value.actual / weeks).toFixed(2))
            : null;
      const cert = resolveCertificate(row.id, row.name, mapping);

      items.push({
        key: curriculumRefKey(planId, row.id, grade, semester),
        planId,
        cohortYear,
        subjectId: row.id,
        grade,
        semester,
        area: areaFromCategory(row.category),
        group: row.group,
        name: row.name,
        certificateSubjectId: cert.id,
        certificateSubjectName: cert.name,
        unit,
        totalHours: value.actual,
        weeklyRaw,
        weeklyConverted,
        estimated: weeklyRaw == null && weeklyConverted != null,
        elective: Boolean(choiceSet),
        choiceSetId: null,
        excluded: false,
        source: "published",
        sourceVersion: plan.version,
      });
    }
  });

  return { items, sourceVersions };
}

/**
 * Unified curriculum reference reader for staffing, timetable allocations, and operations.
 * Source policy:
 * - Staffing planners with curriculum permission default to latest working draft ("draft").
 * - Timetable allocations default to published curriculum ("published"), attaching an optional
 *   working-draft comparison when the user holds curriculum permission.
 * - Never fabricates 0-hour rows when no curriculum source exists.
 */
export function resolveCurriculumReferences(
  c: Context,
  options?: {
    year?: number;
    purpose?: "staffing" | "timetable";
    sourceMode?: CurriculumReferenceSourceMode;
    certificateMap?: CertificateSubjectMapping;
  },
): CurriculumReferenceBundle {
  const year = options?.year ?? c.year?.year ?? new Date().getFullYear();
  const hasCurriculumPerm = canPlan(c, "curriculum");
  const purpose = options?.purpose ?? "timetable";
  const preferred: "draft" | "published" =
    options?.sourceMode === "draft"
      ? "draft"
      : options?.sourceMode === "published"
        ? "published"
        : purpose === "staffing" && hasCurriculumPerm
          ? "draft"
          : "published";

  const draftData = hasCurriculumPerm
    ? buildFromDraft(c, year, options?.certificateMap)
    : { items: [], sourceVersions: {} };
  const publishedData = buildFromPublished(c, year, options?.certificateMap);

  let chosenItems: CurriculumReferenceItem[] = [];
  let sourceVersions: Record<string, number> = {};
  let source: CurriculumReferenceBundle["source"] = "none";

  if (preferred === "draft") {
    if (draftData.items.length > 0) {
      chosenItems = draftData.items;
      sourceVersions = draftData.sourceVersions;
      source = "draft";
    } else if (publishedData.items.length > 0) {
      chosenItems = publishedData.items;
      sourceVersions = publishedData.sourceVersions;
      source = "published";
    }
  } else {
    if (publishedData.items.length > 0) {
      chosenItems = publishedData.items;
      sourceVersions = publishedData.sourceVersions;
      source = "published";
    } else if (draftData.items.length > 0 && options?.sourceMode === "auto") {
      chosenItems = draftData.items;
      sourceVersions = draftData.sourceVersions;
      source = "draft";
    }
  }

  const byKey = new Map(chosenItems.map((item) => [item.key, item]));
  return {
    year,
    source,
    items: chosenItems,
    byKey,
    sourceVersions,
    ...(purpose === "timetable" && hasCurriculumPerm && draftData.items.length > 0
      ? { draftComparison: draftData.items }
      : {}),
  };
}

/**
 * Reconcile saved/in-progress references against updated curriculum sources.
 * Never zeroes out unresolved hours; marks vanished/excluded sources as "recheck" ("연결 확인")
 * with suggested reconnect candidates.
 */
export function reconcileReferenceLinks(
  existing: readonly {
    subjectId: string;
    name: string;
    grade?: number;
    semester?: number;
    sourceVersion?: number;
  }[],
  bundle: CurriculumReferenceBundle,
): ReconciledReferenceLink[] {
  return existing.map((entry) => {
    const active = bundle.items.filter(
      (item) =>
        !item.excluded &&
        (entry.grade == null || item.grade === entry.grade) &&
        (entry.semester == null || item.semester === entry.semester),
    );
    const byId = active.find((item) => item.subjectId === entry.subjectId);
    if (byId) {
      const renamed = entry.name.trim() !== "" && byId.name.trim() !== entry.name.trim();
      const versionChanged =
        entry.sourceVersion != null && entry.sourceVersion !== byId.sourceVersion;
      return {
        subjectId: entry.subjectId,
        previousName: entry.name,
        currentName: byId.name,
        status: renamed ? "renamed" : "ok",
        reference: byId,
        candidates: [],
        versionChanged,
      };
    }

    const match = matchCurriculumSubjectName(entry.name, active);
    return {
      subjectId: entry.subjectId,
      previousName: entry.name,
      currentName: undefined,
      status: "recheck",
      reference: undefined,
      candidates: match.candidates,
      versionChanged: true,
    };
  });
}
