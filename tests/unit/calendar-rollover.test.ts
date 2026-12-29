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

it("uses a Wednesday pair only with two days of slack",()=>{
  const target=scope(2027),prior=scope(2026);
  target.plan.holidays["2027-04-07"]="수요일 휴일";
  const count=academicDays(2027,target.plan,target.terms).filter(isTeachingDay).length;
  expect(Object.keys(proposeCalendar(target,prior,[],count-1).proposed)).toHaveLength(0);
  const result=proposeCalendar(target,prior,[],count-2);
  expect(Object.keys(result.proposed)).toEqual(["2027-04-05","2027-04-06"]);
  expect(result.actual).toBe(count-2);
});

it("keeps winter vacation boundaries within the second term and fills prior holiday gaps",()=>{
  const target=scope(2027),prior=scope(2026);
  prior.plan.vacations=[{name:"겨울방학",start:"2026-12-24",end:"2027-01-31"}];
  prior.plan.holidays["2026-12-25"]="성탄절";
  const result=proposeCalendar(target,prior,[
    {id:"start",title:"겨울방학식",start_date:"2026-12-23",end_date:"2026-12-23"},
    {id:"end",title:"개학식",start_date:"2027-02-01",end_date:"2027-02-01"},
  ],366);
  expect(result.proposed["2027-12-25"].type).toBe("vacation");
  expect(result.moves.map(m=>m.start)).toEqual(["2027-12-23","2028-02-01"]);
});
