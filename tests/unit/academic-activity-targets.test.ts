import { describe, it, expect } from "vitest";
import { calculateAcademic, defaultAnnual } from "../../src/lib/academic";
import { activityHours, curriculumTargets } from "../../src/lib/academic-rebuild";
import { recoveryPreviewContext } from "../../src/app/recovery-preview/fixture";

describe("curriculum activity targets", () => {
  it("keeps aggregate club hours while separating sports and ordinary clubs", () => {
    const p = defaultAnnual([1]);
    p.recurring = [{id:"sports",name:"학교스포츠클럽",area:"동아리",grade:1,semester:1,weekday:4,start:1,end:2,exclude:[]}];
    p.allocations = [
      {id:"club",date:"2026-03-05",title:"일반 동아리",department:"",start:1,end:1,areas:{"1":"동아리"}},
    ];
    const report=calculateAcademic(2026,p,[1],[{number:1,start_date:"2026-03-05",end_date:"2026-03-05"}]);
    const day=report.details.find(d=>d.date==="2026-03-05")!;
    expect(day.counts["동아리"]).toBe(2);
    expect(activityHours(day,"학교스포츠클럽")).toBe(1);
    expect(activityHours(day,"일반 동아리")).toBe(1);
  });
  it("uses cohort-specific exact curriculum labels and does not infer ordinary club from a generic row", () => {
    const c=recoveryPreviewContext();
    const plan=c.plans.find(p=>p.cohort_year===2027&&p.unit==="hours")!;
    const group={...c.groups[0],id:"creative-test",name:"창의적 체험활동"};
    const rows=[["동아리 활동",10],["학교스포츠클럽",34],["자율·자치 활동",21],["진로 활동",16]] as const;
    const subjects=rows.map(([name],i)=>({...c.subjects[0],id:"activity-"+i,name,group_id:group.id}));
    const hours=rows.map(([,hours],i)=>({...c.hours[0],plan_id:plan.id,grade:1,semester:1,subject_id:subjects[i].id,hours}));
    const input={...c,grades:[1],groups:[group],subjects,hours};
    const target=curriculumTargets(2027,input)[0];
    expect(target.creative).toBe(81);
    expect(target.activityTargets).toEqual({"동아리":44,"일반 동아리":10,"학교스포츠클럽":34,"자율·자치":21,"진로":16});
    const generic=curriculumTargets(2027,{...input,hours:[hours[0]]})[0];
    expect(generic.activityTargets).toEqual({"동아리":10});
  });
});
