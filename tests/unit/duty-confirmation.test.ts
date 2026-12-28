import { describe, expect, it } from "vitest";
import {
  buildPeopleChoiceMap,
  classifyDutyPeople,
  computeStaffStatusPlan,
} from "../../src/lib/duty-confirmation";
import type { StaffAppointment } from "../../src/lib/staffing";

function makeStaff(overrides: Partial<StaffAppointment>): StaffAppointment {
  return {
    id: overrides.id ?? crypto.randomUUID(),
    workspace_id: overrides.workspace_id ?? "ws-1",
    academic_year_id: overrides.academic_year_id ?? "yr-1",
    teacher_id: overrides.teacher_id ?? crypto.randomUUID(),
    display_name: overrides.display_name ?? "홍길동",
    user_id: overrides.user_id ?? null,
    subject_ids: overrides.subject_ids ?? [],
    primary_subject_id: overrides.primary_subject_id ?? null,
    department: overrides.department ?? "교무부",
    duties: overrides.duties ?? "",
    homeroom_class_id: overrides.homeroom_class_id ?? null,
    is_department_head: overrides.is_department_head ?? false,
    employment: overrides.employment ?? "정규",
    status: overrides.status ?? "재직",
    target_hours: overrides.target_hours ?? 18,
    reduction_hours: overrides.reduction_hours ?? 0,
    version: overrides.version ?? 1,
    updated_at: overrides.updated_at ?? "2026-12-28T00:00:00Z",
  };
}

describe("duty-confirmation helpers", () => {
  const subjects = new Map([
    ["sub-ko", "국어"],
    ["sub-ma", "수학"],
  ]);

  it("includes active and on-leave staff in choices and detects new names and homonyms", () => {
    const activeA = makeStaff({ id: "a1", display_name: "김철수", primary_subject_id: "sub-ko", status: "재직" });
    const activeB = makeStaff({ id: "a2", display_name: "김철수", primary_subject_id: "sub-ma", status: "재직" });
    const onLeave = makeStaff({ id: "l1", display_name: "이휴직", primary_subject_id: "sub-ko", status: "휴직" });
    const staff = [activeA, activeB, onLeave];
    const choices = buildPeopleChoiceMap(staff, subjects);

    expect(choices.get("김철수(국어)")).toBe("a1");
    expect(choices.get("김철수(수학)")).toBe("a2");
    expect(choices.get("이휴직(국어) · 휴직")).toBe("l1");

    const result = classifyDutyPeople(
      [
        { department: "교무부", title: "기획", rawPeople: ["김철수(국어)", "박신규", "김철수"] },
      ],
      staff,
      choices,
      subjects,
    );

    expect([...result.resolvedIds]).toEqual(["a1"]);
    expect(result.newOrAmbiguous).toHaveLength(2);
    expect(result.newOrAmbiguous[0]).toMatchObject({
      rawLabel: "박신규",
      displayName: "박신규",
      mode: "create",
      candidates: [],
    });
    expect(result.newOrAmbiguous[1]).toMatchObject({
      rawLabel: "김철수",
      displayName: "김철수",
      mode: "create",
    });
    expect(result.newOrAmbiguous[1].candidates).toHaveLength(2);
  });

  it("keeps omitted active staff as active by default, checks returning leave staff, and ignores still-on-leave staff", () => {
    const activeAssigned = makeStaff({ id: "s1", display_name: "배정교사", status: "재직" });
    const activeOmitted = makeStaff({ id: "s2", display_name: "미배정교사", status: "재직" });
    const leaveReturned = makeStaff({ id: "s3", display_name: "복직후보", status: "휴직" });
    const leaveStillOut = makeStaff({ id: "s4", display_name: "계속휴직", status: "휴직" });

    const plan = computeStaffStatusPlan(
      new Set(["s1", "s3"]),
      [activeAssigned, activeOmitted, leaveReturned, leaveStillOut],
    );

    expect(plan.unassignedActive).toHaveLength(1);
    expect(plan.unassignedActive[0].person.id).toBe("s2");
    expect(plan.unassignedActive[0].nextStatus).toBe("재직");

    expect(plan.returningOnLeave).toHaveLength(1);
    expect(plan.returningOnLeave[0].person.id).toBe("s3");
    expect(plan.returningOnLeave[0].reinstate).toBe(true);
  });
});
