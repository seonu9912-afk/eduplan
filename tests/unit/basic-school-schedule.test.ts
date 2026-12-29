import { describe, expect, it } from "vitest";
import { academicDays, defaultAnnual, isTeachingDay } from "../../src/lib/academic";
import { basicScheduleValues, parseSchoolDate, updateBasicSchedule, projectBasicSchedule, basicPreviewEdges } from "../../src/lib/basic-school-schedule";

describe("direct academic dates",()=>{
  it("normalizes school-year dates and rejects impossible dates",()=>{
    for(const input of ["303","0303","3.3","03.03"])expect(parseSchoolDate(input,2027)).toBe("2027-03-03");
    expect(parseSchoolDate("1.8",2027)).toBe("2028-01-08");
    expect(parseSchoolDate("2.29",2027)).toBe("2028-02-29");
    expect(parseSchoolDate("2.29",2026)).toBeNull();
    expect(parseSchoolDate("4.31",2027)).toBeNull();
  });
  it("updates vacations without changing unrelated holidays or special rules",()=>{
    const plan=defaultAnnual([1,2,3]);
    plan.holidays["2027-08-15"]="광복절";
    plan.days["2027-10-04"]={type:"discretionary",enabled:true,name:"재량휴업일",weekday:1};
    plan.days["2027-07-22"]={type:"vacation",enabled:true,name:"여름방학",weekday:1};
    const next=updateBasicSchedule(plan,2027,"summer",["7.23","8.18"]);
    expect(next.days["2027-07-22"]).toBeUndefined();
    expect(next.days["2027-10-04"]).toEqual(plan.days["2027-10-04"]);
    expect(next.holidays).toEqual(plan.holidays);
    expect(basicScheduleValues(next,[],2027).summer).toEqual(["2027-07-23","2027-08-18"]);
    expect(plan.days["2027-07-22"]).toBeDefined();
  });
  it("clears winter vacation with two blank fields",()=>{
    const plan=updateBasicSchedule(defaultAnnual(),2027,"winter",["12.30","1.31"]);
    expect(basicScheduleValues(plan,[],2027).winter).toEqual(["2027-12-30","2028-01-31"]);
    expect(updateBasicSchedule(plan,2027,"winter",["",""]).vacations).toEqual([]);
    expect(()=>updateBasicSchedule(plan,2027,"winter",["12.30",""])).toThrow();
  });
  it("derives out-of-school periods from the two boundaries",()=>{
    const start=updateBasicSchedule(defaultAnnual(),2027,"start",["3.3"]);
    const plan=updateBasicSchedule(start,2027,"end",["1.7"]);
    const terms=[{number:1,start_date:"2027-03-01",end_date:"2027-08-31"},{number:2,start_date:"2027-09-01",end_date:"2028-02-29"}];
    const days=academicDays(2027,plan,terms);
    expect(isTeachingDay(days.find(d=>d.date==="2027-03-02")!)).toBe(false);
    expect(isTeachingDay(days.find(d=>d.date==="2027-03-03")!)).toBe(true);
    expect(isTeachingDay(days.find(d=>d.date==="2028-01-07")!)).toBe(true);
    expect(isTeachingDay(days.find(d=>d.date==="2028-01-10")!)).toBe(false);
    expect(basicScheduleValues(plan,[],2027).end).toEqual(["2028-01-07"]);
  });
  it("refuses overlapping vacations and preserves explicit teaching-day overrides",()=>{
    const plan=updateBasicSchedule(defaultAnnual(),2027,"summer",["7.22","8.18"]);
    expect(()=>updateBasicSchedule(plan,2027,"winter",["8.1","8.3"])).toThrow();
    plan.days["2027-12-30"]={type:"swap",enabled:true,name:"요일 교체",weekday:2};
    expect(()=>updateBasicSchedule(plan,2027,"winter",["12.29","1.2"])).toThrow();
  });
});

describe("draft academic preview",()=>{
  it("uses a separate draft, with continuous month edges and unchanged saved vacation",()=>{
    const plan=updateBasicSchedule(defaultAnnual(),2027,"summer",["7.24","8.17"]);
    const preview=projectBasicSchedule(plan,2027,{summer:["7.22","8.18"]});
    expect(preview.errors).toEqual({});
    expect(preview.plan.vacations[0].start).toBe("2027-07-22");
    expect(plan.vacations[0].start).toBe("2027-07-24");
    expect(basicPreviewEdges("2027-07-22",preview.ranges)).toEqual({first:true,last:false,removed:false});
    expect(basicPreviewEdges("2027-07-31",preview.ranges)).toEqual({first:false,last:true,removed:false});
    expect(basicPreviewEdges("2027-08-01",preview.ranges)).toEqual({first:true,last:false,removed:false});
    expect(basicPreviewEdges("2027-08-18",preview.ranges)).toEqual({first:false,last:true,removed:false});
    expect(basicPreviewEdges("2027-08-19",preview.ranges)).toBeUndefined();
  });
  it("does not apply an invalid multi-field draft even partially",()=>{
    const plan=defaultAnnual();
    const preview=projectBasicSchedule(plan,2027,{summer:["7.22","8.18"],winter:["12.30",""]});
    expect(preview.errors.winter).toBeTruthy();
    expect(preview.plan).toBe(plan);
    expect(preview.ranges).toEqual([]);
  });
  it("previews cleared winter vacation as removal until save",()=>{
    const plan=updateBasicSchedule(defaultAnnual(),2027,"winter",["12.30","1.31"]);
    const preview=projectBasicSchedule(plan,2027,{winter:["",""]});
    expect(preview.plan.vacations).toEqual([]);
    expect(plan.vacations).toHaveLength(1);
    expect(basicPreviewEdges("2028-01-03",preview.ranges)?.removed).toBe(true);
  });
});
