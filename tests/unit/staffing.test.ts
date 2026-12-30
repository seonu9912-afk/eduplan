import { describe, it, expect } from "vitest";
import { operationsPreviewContext } from "../../src/app/recovery-preview/operations-fixture";
import {
  staffingReport,
  emptyScenario,
  scenarioSchema,
  demandKey,
  staffInputSchema,
  staffAvailableHours,
  alreadyAppointed,
  nextYearStaffDraft,
} from "../../src/lib/staffing";
import { curriculumTeachingTargets } from "../../src/lib/teaching-targets";
describe("shared staffing and cohort demand", () => {
  it("links annual quota, balances support and isolates term-specific hours",()=>{
    const c=operationsPreviewContext();
    const from=c.subjects.find(s=>s.name==="국어")!.id,to=c.subjects.find(s=>s.name==="수학")!.id;
    const scenario=scenarioSchema.parse({...emptyScenario(),
      quotas:{[from]:{existing:3,vacancies:1,delta:1},[to]:{existing:1,delta:-1}},
      hours:{1:{[from]:{creative:3,externalIn:2,externalOut:1}}},
      transfers:[{from,to,hours:6,semester:1}]});
    const a=staffingReport(c,1,scenario).supply!,b=staffingReport(c,2,scenario).supply!;
    expect(a[from]).toMatchObject({subject:48,current:2,requested:4,total:56,average:14,outgoing:6});
    expect(a[to]).toMatchObject({incoming:6,requested:0,average:0});
    expect(b[from]).toMatchObject({outgoing:0,current:2,requested:4,total:48,average:12});
    expect(staffingReport(c,1).supply![from].requested).toBeNull();
    expect(scenarioSchema.safeParse({...scenario,quotas:{[from]:{existing:1,vacancies:2}}}).success).toBe(false);
    expect(scenarioSchema.safeParse({...scenario,transfers:[{from,to:from,hours:6,semester:1}]}).success).toBe(false);
    expect(scenarioSchema.safeParse(emptyScenario()).success).toBe(true);
  });
  it("computes the requested 12-class / 48-hour example with 3 teachers and reductions", () => {
    const c = operationsPreviewContext(),
      row = staffingReport(c, 1).rows.find((x) => x.name === "국어")!;
    expect(row.totalWeekly).toBe(48);
    expect(row.staffCount).toBe(3);
    expect(row.average).toBe(16);
    expect(row.capacity).toBe(48);
    expect(row.shortage).toBe(0);
  });
  it("isolates simulation and term changes from source and saved snapshots", () => {
    const c = operationsPreviewContext(),
      original = JSON.stringify(c),
      id = c.subjects.find((s) => s.name === "국어")!.id;
    const scenario = {
      ...emptyScenario(),
      classCounts: { "1": 5 },
      weekly: { [demandKey(id, 2, 1)]: 5 },
      staffCounts: { [id]: 2 },
    };
    const row = staffingReport(c, 1, scenario).rows.find(
      (r) => r.subjectId === id,
    )!;
    expect(row.totalWeekly).toBe(56);
    expect(row.average).toBe(28);
    expect(
      staffingReport(c, 2, scenario).rows.find((r) => r.subjectId === id)!
        .totalWeekly,
    ).toBe(52);
    expect(JSON.stringify(c)).toBe(original);
  });
  it("does not multiply qualified teacher capacity across subjects or count inactive staff", () => {
    const c = operationsPreviewContext(),
      teacher = c.operations!.staff.find((t) => t.display_name === "김국어")!,
      math = c.subjects.find((s) => s.name === "수학")!;
    teacher.subject_ids.push(math.id);
    teacher.status = "휴직";
    const rows = staffingReport(c, 1).rows;
    expect(rows.find((r) => r.name === "국어")!.staffCount).toBe(2);
    expect(rows.find((r) => r.name === "수학")!.staffCount).toBe(2);
  });
  it("does not invent weekly hours by dividing totals by 16 or equating credits", () => {
    const c = operationsPreviewContext();
    c.operations!.designs = {};
    expect(
      staffingReport(c, 1).rows.find((r) => r.name === "국어")!.totalWeekly,
    ).toBe(0);
    c.plans.forEach((p) => (p.unit = "credits"));
    expect(staffingReport(c, 1).issues.join()).toContain("학점");
  });
  it("builds only positive operating-year targets, skips existing annual plans", () => {
    const c = operationsPreviewContext(),
      targets = curriculumTeachingTargets(c);
    expect(
      targets.some(
        (t) =>
          t.subjectName === "국어" &&
          t.grade === 2 &&
          t.semester === 1 &&
          t.exists,
      ),
    ).toBe(true);
    expect(targets.some((t) => t.subjectName === "노작원예")).toBe(false);
  });
  it("rejects reductions beyond target and unrelated primary subjects", () => {
    const c = operationsPreviewContext(),
      t = c.operations!.staff[0];
    expect(
      staffInputSchema.safeParse({ ...t, reduction_hours: 30 }).success,
    ).toBe(false);
    expect(staffInputSchema.safeParse({ ...t, subject_ids: [] }).success).toBe(
      false,
    );
  });
  it("includes elementary grade six instead of silently restricting the operating year to three grades", async () => {
    const { operationalPlan } = await import(
      "../../legacy/workspace/lib/curriculum.js"
    );
    const { legacyTimetableSpace, newTimetableDocument } = await import(
      "../../src/lib/timetable-bridge"
    );
    const c = operationsPreviewContext();
    c.grades = [1, 2, 3, 4, 5, 6];
    const original = c.plans[0],
      copy = { ...original, id: "sixth-plan", cohort_year: 2022 };
    c.plans.push(copy);
    c.classes.push({ ...c.classes[0], id: "sixth-class", grade: 6 });
    c.operations!.designs[copy.id] = {
      ...c.operations!.designs[original.id],
      cells: c
        .operations!.designs[original.id].cells.filter((x) => x.grade === 1)
        .map((x) => ({ ...x, grade: 6 })),
    };
    expect(
      staffingReport(c, 1).rows.find((r) => r.name === "국어")!.totalWeekly,
    ).toBe(52);
    expect(
      operationalPlan(
        legacyTimetableSpace(c, newTimetableDocument(c)).curricula,
        2027,
      ).grades.map((g: { grade: number }) => g.grade),
    ).toEqual([1, 2, 3, 4, 5, 6]);
  });
});

it("carries school teacher identity across years without copying confirmed duties",()=>{
 const source={...operationsPreviewContext().operations!.staff[0],teacher_id:crypto.randomUUID(),user_id:crypto.randomUUID(),status:"재직" as const,is_department_head:true,department:"교무",duties:"교무기획",reduction_hours:2,homeroom_class_id:crypto.randomUUID()};
 const old=structuredClone(source),target=crypto.randomUUID();
 const next=nextYearStaffDraft(source,target,[]);
 expect(next).toMatchObject({teacher_id:source.teacher_id,academic_year_id:target,id:"",version:0,user_id:null,homeroom_class_id:null,is_department_head:false,duties:"",reduction_hours:0,status:"배치 예정"});
 expect(next.subject_ids).toEqual(source.subject_ids);
 expect(next.subject_ids).not.toBe(source.subject_ids);
 expect(source).toEqual(old);
 expect(alreadyAppointed(source,[next])).toBe(true);
 expect(alreadyAppointed({...source,user_id:null},[next])).toBe(true);
 expect(alreadyAppointed(source,[])).toBe(false);
 expect(nextYearStaffDraft(source,target,[source.user_id]).user_id).toBe(source.user_id);
 expect(nextYearStaffDraft({...source,status:"휴직"},target,[]).status).toBe("휴직");
});

it("uses zero current capacity for leave and preserves target/reduction for return",()=>{
 const c=operationsPreviewContext();
 const teacher=c.operations!.staff.find(t=>t.display_name==="김국어")!;
 const prior={...teacher};
 expect(staffAvailableHours(teacher)).toBe(Math.max(0,teacher.target_hours-teacher.reduction_hours));
 teacher.status="휴직";
 expect(staffAvailableHours(teacher)).toBe(0);
 expect(staffAvailableHours({...teacher,status:"전출"})).toBe(0);
 expect(staffAvailableHours({...teacher,status:"퇴직"})).toBe(0);
 const row=staffingReport(c,1).rows.find(r=>r.name==="국어")!;
 expect(row.staffCount).toBe(2);
 expect(row.capacity).toBe(48-staffAvailableHours(prior));
 teacher.status="재직";
 expect(staffAvailableHours(teacher)).toBe(staffAvailableHours(prior));
 expect(staffingReport(c,1).rows.find(r=>r.name==="국어")!.capacity).toBe(48);
});
