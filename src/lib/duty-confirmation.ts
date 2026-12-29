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

export function aggregateDutyAssignments(
  rows: readonly { department: string; title: string; peopleIds: readonly string[] }[],
): Map<string, { department: string; duties: string }> {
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
  const summary = new Map<string, { department: string; duties: string }>();
  for (const [id, bucket] of grouped) {
    const department = (bucket.departments[0] ?? "").slice(0, 60);
    const duties = bucket.titles.join(", ").slice(0, 300);
    summary.set(id, { department, duties });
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
