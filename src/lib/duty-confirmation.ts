import type { StaffAppointment, StaffInput } from "./staffing";

export type DutyStatusChoice =
  | "재직"
  | "휴직"
  | "파견"
  | "전출"
  | "퇴직"
  | "계약 종료";

export const DUTY_UNASSIGNED_STATUS_OPTIONS: readonly {
  value: DutyStatusChoice;
  label: string;
}[] = [
  { value: "재직", label: "근무(미배정) 유지" },
  { value: "휴직", label: "휴직" },
  { value: "파견", label: "파견" },
  { value: "전출", label: "전출" },
  { value: "퇴직", label: "퇴직" },
  { value: "계약 종료", label: "계약 종료" },
];

export const DUTY_EMPLOYMENT_OPTIONS: readonly StaffInput["employment"][] = [
  "정규",
  "기간제",
  "시간강사",
  "순회",
  "미정",
];

export type DutyNewPersonPlan = {
  rawLabel: string;
  displayName: string;
  candidates: {
    id: string;
    displayName: string;
    status: StaffAppointment["status"];
    department: string;
    subjectName: string;
  }[];
  mode: "create" | "link";
  linkId: string;
  employment: StaffInput["employment"];
  primarySubjectId: string;
  department: string;
  duties: string;
};

export type DutyStatusPlan = {
  unassignedActive: {
    person: StaffAppointment;
    nextStatus: DutyStatusChoice;
  }[];
  returningOnLeave: {
    person: StaffAppointment;
    reinstate: boolean;
  }[];
};

export function extractBareName(label: string): string {
  return label
    .split("·")[0]
    .split("(")[0]
    .trim();
}

export function buildPeopleChoiceMap(
  staff: readonly StaffAppointment[],
  subjects: ReadonlyMap<string, string>,
): Map<string, string> {
  // Include active ("재직") and on-leave ("휴직") staff so returning staff can be picked directly.
  const selectable = staff.filter(
    (person) => person.status === "재직" || person.status === "휴직",
  );
  const rawLabels = selectable.map((person) => {
    const subject = subjects.get(person.primary_subject_id ?? "") ?? "교과 미지정";
    const statusSuffix = person.status === "휴직" ? " · 휴직" : "";
    return `${person.display_name}(${subject})${statusSuffix}`;
  });
  const map = new Map<string, string>();
  selectable.forEach((person, index) => {
    const base = rawLabels[index];
    const unique =
      rawLabels.indexOf(base) === rawLabels.lastIndexOf(base)
        ? base
        : `${base} · ${person.id}`;
    map.set(unique, person.id);
  });
  return map;
}

export const DUTY_RECHECK_PREFIX = "재확인 필요 ";

export function isDutyRecheckToken(token: string): boolean {
  return token.trim().startsWith(DUTY_RECHECK_PREFIX);
}

export function classifyDutyPeople(
  rows: readonly { department: string; title: string; rawPeople: readonly string[] }[],
  staff: readonly StaffAppointment[],
  peopleMap: ReadonlyMap<string, string>,
  subjects: ReadonlyMap<string, string>,
): {
  resolvedIds: Set<string>;
  newOrAmbiguous: DutyNewPersonPlan[];
  unresolvedTokens: string[];
} {
  const resolvedIds = new Set<string>();
  const seenUnknown = new Map<string, DutyNewPersonPlan>();
  const unresolvedSet = new Set<string>();

  for (const row of rows) {
    for (const raw of row.rawPeople) {
      const token = raw.trim();
      if (!token) continue;
      if (isDutyRecheckToken(token)) {
        unresolvedSet.add(token);
        continue;
      }
      const directId = peopleMap.get(token);
      if (directId) {
        resolvedIds.add(directId);
        continue;
      }
      if (seenUnknown.has(token)) continue;
      const bare = extractBareName(token);
      const candidates = staff
        .filter((person) => person.display_name.trim() === bare)
        .map((person) => ({
          id: person.id,
          displayName: person.display_name,
          status: person.status,
          department: person.department,
          subjectName: subjects.get(person.primary_subject_id ?? "") ?? "교과 미지정",
        }));
      seenUnknown.set(token, {
        rawLabel: token,
        displayName: bare || token,
        candidates,
        mode: candidates.length === 1 ? "link" : "create",
        linkId: candidates.length === 1 ? candidates[0].id : "",
        employment: "정규",
        primarySubjectId: "",
        department: row.department,
        duties: row.title,
      });
    }
  }

  return {
    resolvedIds,
    newOrAmbiguous: [...seenUnknown.values()],
    unresolvedTokens: [...unresolvedSet],
  };
}

export type DutyHeadSuggestion = {
  person: StaffAppointment;
  department: string;
  applyHead: boolean;
};

export function isDepartmentHeadRole(dutyRole: string | null | undefined): boolean {
  return String(dutyRole ?? "").replace(/\s+/g, "") === "부장";
}

/** Suggest setting is_department_head when 업무분장 equals '부장' after whitespace normalization.
 * Explicit user toggle always wins; never auto-grants any permissions. */
export function suggestDepartmentHeads(
  rows: readonly { department: string; dutyRole?: string; peopleIds: readonly string[] }[],
  staff: readonly StaffAppointment[],
): DutyHeadSuggestion[] {
  const byId = new Map(staff.map((p) => [p.id, p]));
  const seen = new Set<string>();
  const suggestions: DutyHeadSuggestion[] = [];
  for (const row of rows) {
    if (!isDepartmentHeadRole(row.dutyRole)) continue;
    const dept = row.department.trim();
    if (!dept) continue;
    for (const id of row.peopleIds) {
      if (seen.has(id)) continue;
      const person = byId.get(id);
      if (!person || person.is_department_head) continue;
      seen.add(id);
      suggestions.push({ person, department: dept, applyHead: false });
    }
  }
  return suggestions;
}

/** Stable department ID derived from normalized department text so merged/unmerged rows preserve ownership without mutating distinct names. */
export function departmentIdFor(name: string): string {
  const normalized = name.trim().replace(/\s+/g, " ");
  return normalized ? `dept:${normalized}` : "";
}

/** Build default vertical merges for consecutive identical non-empty departments (preserving each row's underlying text and department ID). */
export function computeDepartmentVerticalMerges(
  rows: readonly { id: string; department: string }[],
): { columnId: "department"; rowIds: string[]; mode: "normal" }[] {
  const merges: { columnId: "department"; rowIds: string[]; mode: "normal" }[] = [];
  let start = 0;
  while (start < rows.length) {
    const baseDept = departmentIdFor(rows[start].department);
    if (!baseDept) {
      start += 1;
      continue;
    }
    let end = start + 1;
    while (end < rows.length && departmentIdFor(rows[end].department) === baseDept) {
      end += 1;
    }
    if (end - start >= 2) {
      merges.push({
        columnId: "department",
        rowIds: rows.slice(start, end).map((r) => r.id),
        mode: "normal",
      });
    }
    start = end;
  }
  return merges;
}

export function aggregateDutyAssignments(
  rows: readonly { department: string; title: string; peopleIds: readonly string[] }[],
): Map<string, { department: string; departments: string[]; duties: string }> {
  const grouped = new Map<string, { departments: string[]; titles: string[] }>();
  for (const row of rows) {
    const dept = row.department.trim();
    const title = row.title.trim();
    for (const id of row.peopleIds) {
      const bucket = grouped.get(id) ?? { departments: [], titles: [] };
      if (dept && !bucket.departments.includes(dept)) bucket.departments.push(dept);
      if (title && !bucket.titles.includes(title)) bucket.titles.push(title);
      grouped.set(id, bucket);
    }
  }
  const summary = new Map<string, { department: string; departments: string[]; duties: string }>();
  for (const [id, bucket] of grouped) {
    // Preserve concurrent multi-department assignments instead of clobbering with only the first department.
    const department = bucket.departments.join(" · ").slice(0, 60);
    const duties = bucket.titles.join(", ").slice(0, 300);
    summary.set(id, { department, departments: [...bucket.departments], duties });
  }
  return summary;
}

export function computeStaffStatusPlan(
  assignedIds: ReadonlySet<string>,
  staff: readonly StaffAppointment[],
): DutyStatusPlan {
  // Active staff omitted from duty rows stay active ("근무(미배정)") by default — never auto-transferred.
  const unassignedActive = staff
    .filter((person) => person.status === "재직" && !assignedIds.has(person.id))
    .map((person) => ({ person, nextStatus: "재직" as DutyStatusChoice }));

  // Previously on-leave staff who are newly assigned in the duty book prompt reinstatement check.
  // On-leave staff who remain unassigned are left untouched.
  const returningOnLeave = staff
    .filter((person) => person.status === "휴직" && assignedIds.has(person.id))
    .map((person) => ({ person, reinstate: true }));

  return { unassignedActive, returningOnLeave };
}
