import {expect,it} from "vitest";
import {defaultAnnual,academicDays,isTeachingDay} from "../../src/lib/academic";
import {nearestPeriod,proposeCalendar} from "../../src/lib/calendar-rollover";
import {addDays} from "../../src/lib/domain";

const scope=(year:number)=>({year,plan:defaultAnnual(),terms:[
  {number:1,start_date:year+"-03-01",end_date:year+"-08-15"},
  {number:2,start_date:year+"-08-16",end_date:addDays((year+1)+"-03-01",-1)},
]});
it("moves entire periods by the shortest feasible offset with earlier ties",()=>{
  expect(nearestPeriod("2027-03-10",1,x=>x!=="2027-03-10")).toBe("2027-03-09");
  expect(nearestPeriod("2027-03-10",3,x=>x!=="2027-03-11")).toBe("2027-03-08");
  expect(nearestPeriod("2027-03-10",1,()=>false)).toBeNull();
});
it("counts the union of holidays in leap years and retains manual instructional exceptions",()=>{
  const target=scope(2027),prior=scope(2026);
  target.plan.vacations=[{start:"2027-07-01",end:"2027-08-10",name:"여름방학"}];
  target.plan.holidays={"2027-07-04":"일요일과 방학 중복","2027-03-09":"화요일","2027-03-18":"목요일"};
  target.plan.days["2027-03-06"]={weekday:1,name:"특별수업",type:"instructional",enabled:true};
  const before=JSON.stringify(target);
  const days=academicDays(2027,target.plan,target.terms);
  expect(days.length).toBe(366);
  const result=proposeCalendar(target,prior,[],days.filter(isTeachingDay).length-2);
  expect(result.remaining).toBe(2);
  expect(result.actual).toBe(result.goal);
  expect(Object.keys(result.proposed).sort()).toEqual(["2027-03-08","2027-03-19"]);
  expect(JSON.stringify(target)).toBe(before);
});
it("uses the actual prior year, reports shortage and checks period interiors",()=>{
  const target=scope(2027),prior=scope(2026);
  const e={id:"a",title:"체험 학습",start_date:"2026-04-06",end_date:"2026-04-08"};
  target.plan.holidays[addDays(e.start_date,365)]="휴일";
  const result=proposeCalendar(target,prior,[e]);
  expect(result.goal).toBeGreaterThan(190);
  expect(result.goal).toBe(academicDays(prior.year,prior.plan,prior.terms).filter(isTeachingDay).length);
  expect(result.moves[0].start).not.toBe(addDays(e.start_date,364));
  expect(result.moves[0].end).toBe(addDays(result.moves[0].start,2));
  expect(proposeCalendar(target,prior,[],366).notes.join(" ")).toContain("차이");
});
