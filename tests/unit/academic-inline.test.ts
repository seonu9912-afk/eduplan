import { describe, expect, it } from "vitest";
import { parseInlinePeriod,parseInlineAllocation,formatInlineAllocation,parseInlineDepartments,inlineAllocations,patchInlineAllocation,moveInlinePeriod } from "../../src/lib/academic-inline";
import { eventDraft,eventAllocations } from "../../src/lib/academic-calendar";
import { defaultAnnual } from "../../src/lib/academic";
import { recoveryPreviewContext } from "../../src/app/recovery-preview/fixture";
describe("inline event editing",()=>{
  it("recognizes valid academic-year dates, shorthand, rollover and leap days",()=>{
    expect(parseInlinePeriod("3.31~4.2",2026)).toEqual({start:"2026-03-31",end:"2026-04-02"});
    expect(parseInlinePeriod("3.3~5",2026)).toEqual({start:"2026-03-03",end:"2026-03-05"});
    expect(parseInlinePeriod("12/30~1/2",2026)).toEqual({start:"2026-12-30",end:"2027-01-02"});
    expect(parseInlinePeriod("2.29",2027).start).toBe("2028-02-29");
    for(const value of ["2.29","4.31","3.5~3.3","2027-03-01"])expect(()=>parseInlinePeriod(value,2026)).toThrow();
  });
  it("parses noncontiguous periods, explicit grades, full school range and order",()=>{
    const result=parseInlineAllocation("1,2학년 1~3,7교시 진로",[1,2,3]);
    expect(result).toEqual({periods:[1,2,3,7],grades:[1,2],area:"진로"});
    expect(formatInlineAllocation(result,[1,2,3])).toBe("1~3, 7교시 · 1~2학년 · 진로4");
    expect(parseInlineAllocation("12교시 6학년 자율·자치",[1,2,3,4,5,6]).grades).toEqual([6]);
    for(const value of ["3~1교시 진로","13교시 자율","1교시 4학년 봉사","1교시 자율 진로","1교시 1학년 전체 진로"])expect(()=>parseInlineAllocation(value,[1,2,3])).toThrow();
  });
  it("accepts shorthand, grade defaults and controlled area aliases without guessing ambiguous numbers",()=>{
    expect(parseInlineAllocation("1~3 자율자치",[1,2,3])).toEqual({periods:[1,2,3],grades:[1,2,3],area:"자율·자치"});
    expect(formatInlineAllocation(parseInlineAllocation("2, 5, 6교시 진로",[1,2,3]),[1,2,3])).toBe("2, 5~6교시 · 진로3");
    expect(parseInlineAllocation("2 1학년 자율 자치",[1,2,3])).toEqual({periods:[2],grades:[1],area:"자율·자치"});
    expect(parseInlineAllocation("동아리활동 4",[1,2,3],[2])).toEqual({periods:[4],grades:[2],area:"동아리"});
    expect(parseInlineAllocation("학교자율 5~6 전체",[1,2,3],[2])).toEqual({periods:[5,6],grades:[1,2,3],area:"교과"});
    expect(()=>parseInlineAllocation("1교시 2 진로",[1,2,3])).toThrow();
  });
  it("recognizes multiple distinct departments, rejects ambiguous names, permits no department",()=>{
    const known=["교무지원부","학생부","기숙사부"];
    expect(parseInlineDepartments("교무,학생,교무",known)).toBe("교무지원부, 학생부");
    expect(parseInlineDepartments("",known)).toBe("");
    expect(()=>parseInlineDepartments("부",known)).toThrow();
  });
  it("retains the same underlying grade allocation shape, rejects overlap and preserves all dates during moves",()=>{
    const c=recoveryPreviewContext(),plan=defaultAnnual(c.grades);
    const e={...c.events[0],start_date:"2027-03-31",end_date:"2027-04-02",target_grades:[...c.grades],target_class_ids:[]};
    const draft=eventDraft(e,plan);
    const area=parseInlineAllocation("1~3교시 진로",c.grades);
    const next=patchInlineAllocation(draft,"2027-03-31",area);
    expect(inlineAllocations(next,"2027-03-31")).toEqual([area]);
    expect(()=>patchInlineAllocation(next,"2027-03-31",area)).toThrow();
    const moved=moveInlinePeriod(next,"2027-04-07","2027-04-09",2027);
    expect(inlineAllocations(moved,"2027-04-07")).toEqual([area]);
    expect(eventAllocations(moved,c,()=>crypto.randomUUID()).every(r=>r.date==="2027-04-07")).toBe(true);
    expect(()=>moveInlinePeriod(next,"2027-04-01","2027-04-02",2027)).toThrow();
    expect(patchInlineAllocation(next,"2027-03-31",null,area).slots["g:"+c.grades[0]]["2027-03-31"]).toEqual({});
    expect(draft.slots).toEqual({});
  });
});

it("moves existing class exceptions without discarding them and blocks unsafe inline edits",()=>{
  const c=recoveryPreviewContext(),plan=defaultAnnual(c.grades);
  const event={...c.events[0],start_date:"2027-03-31",end_date:"2027-04-02",target_grades:[...c.grades],target_class_ids:[]};
  const draft=eventDraft(event,plan);
  const cls=c.classes[0];
  draft.slots={["g:"+cls.grade]:{"2027-03-31":{1:"진로"}},["c:"+cls.id]:{"2027-03-31":{1:"동아리"}}};
  const moved=moveInlinePeriod(draft,"2027-04-07","2027-04-09",2027);
  expect(moved.slots["c:"+cls.id]["2027-04-07"]).toEqual({1:"동아리"});
  expect(()=>patchInlineAllocation(draft,"2027-03-31",parseInlineAllocation("2교시 진로",c.grades))).toThrow("학급별 예외");
  expect(draft.slots["c:"+cls.id]["2027-03-31"]).toEqual({1:"동아리"});
});
