import {describe,expect,it} from "vitest";
import {academicDays,defaultAnnual,isTeachingDay} from "../../src/lib/academic";
import {buildRecurringRules,recurringGroups} from "../../src/lib/academic-recurring";

describe("recurring academic activities",()=>{
 it("encodes a custom period, multiple grades and weekday-specific periods in existing annual rules",()=>{
  const plan=defaultAnnual([1,2]);plan.vacations=[];plan.holidays={"2027-03-15":"공휴일"};
  const days=academicDays(2027,plan,[{number:1,start_date:"2027-03-02",end_date:"2027-07-20"},{number:2,start_date:"2027-08-20",end_date:"2028-02-29"}]);
  const rows=buildRecurringRules({name:"학교스포츠클럽",area:"동아리",grades:[1,2],weekdays:[{weekday:1,start:6,end:6},{weekday:3,start:5,end:6}],from:"2027-03-08",to:"2027-03-31",exclude:["2027-03-17"]},days,"series:test");
  expect(rows).toHaveLength(4);
  expect(recurringGroups(rows)).toHaveLength(1);
  const monday=rows.find(r=>r.weekday===1)!;
  const dates=days.filter(d=>isTeachingDay(d)&&d.semester===monday.semester&&d.weekday===monday.weekday&&!monday.exclude.includes(d.date)).map(d=>d.date);
  expect(dates).toEqual(["2027-03-08","2027-03-22","2027-03-29"]);
  expect(rows.find(r=>r.weekday===3)?.exclude).toContain("2027-03-17");
  expect(rows.every(r=>r.area==="동아리")).toBe(true);
 });
});
