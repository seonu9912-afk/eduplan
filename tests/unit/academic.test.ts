import { describe, it, expect } from "vitest";
import {
  defaultAnnual,
  calculateAcademic,
  academicDays,
  summarizeAcademicDays,
  academicHolidayImport,
} from "../../src/lib/academic";
const terms = [
  { number: 1, start_date: "2026-03-01", end_date: "2026-07-20" },
  { number: 2, start_date: "2026-08-17", end_date: "2027-02-28" },
];
describe("annual academic calculation", () => {
  it("shows teaching days before period setup and agrees with month and semester totals", () => {
    const p = defaultAnnual([1, 2, 3]);
    p.timetable = [];
    const result = calculateAcademic(2026, p, [1, 2, 3], terms);
    const summary = summarizeAcademicDays(result.days, p);
    expect(summary.total).toBeGreaterThan(0);
    expect(summary.total).toBe(summary.semesters.reduce((a, b) => a + b, 0));
    expect(summary.total).toBe(summary.months.reduce((a, b) => a + b.days, 0));
    expect(
      result.totals
        .filter((t) => t.grade === 1)
        .reduce((a, t) => a + t.days, 0),
    ).toBe(summary.total);
    expect(result.totals.every((t) => t.hours === 0)).toBe(true);
    expect(result.warnings.length).toBeGreaterThan(0);
  });
  it("immediately recalculates holidays, vacations, discretionary days, swaps and leap February", () => {
    const p = defaultAnnual([1]);
    const allYear = [
      { number: 1, start_date: "2027-03-01", end_date: "2027-07-31" },
      { number: 2, start_date: "2027-08-01", end_date: "2028-02-29" },
    ];
    const baseline = summarizeAcademicDays(
      academicDays(2027, p, allYear),
      p,
    ).total;
    p.holidays["2027-03-02"] = "공휴일";
    p.vacations = [{ name: "방학", start: "2027-03-03", end: "2027-03-05" }];
    p.days["2027-03-08"] = {
      type: "discretionary",
      name: "휴업",
      enabled: true,
      weekday: 1,
      start: 1,
      end: 6,
    };
    p.days["2027-03-06"] = {
      type: "swap",
      name: "토요 수업",
      enabled: true,
      weekday: 1,
      start: 1,
      end: 6,
    };
    const days = academicDays(2027, p, allYear),
      summary = summarizeAcademicDays(days, p);
    expect(days).toHaveLength(366);
    expect(summary.total).toBe(baseline - 4);
    expect(summary.discretionary).toBe(1);
    expect(summary.vacations[0].days).toBe(3);
    expect(days.at(-1)?.date).toBe("2028-02-29");
  });
  it("imports both calendar years only after success and keeps manual overrides", () => {
    const responses: { ok: boolean; days: Record<string, string> }[] = [
      {
        ok: true,
        days: { "2026-01-01": "outside", "2026-03-02": "대체공휴일" },
      },
      { ok: true, days: { "2027-01-01": "신정", "2027-03-01": "outside" } },
    ];
    expect(academicHolidayImport(2026, responses).days).toEqual({
      "2026-03-02": "대체공휴일",
      "2027-01-01": "신정",
    });
    expect(
      academicHolidayImport(2026, [responses[0], { ok: false, days: {} }]),
    ).toEqual({ ok: false, days: {} });
    const p = defaultAnnual([1]);
    p.days["2026-03-02"] = {
      type: "swap",
      name: "수동 교체",
      enabled: true,
      weekday: 2,
      start: 1,
      end: 3,
    };
    p.holidays = academicHolidayImport(2026, responses).days;
    expect(
      academicDays(2026, p, terms).find((d) => d.date === "2026-03-02"),
    ).toMatchObject({ type: "swap", name: "수동 교체", weekday: 2 });
  });
  it("uses a full academic year, fixed March 1 holiday and real semester dates", () => {
    const p = defaultAnnual([1]);
    const days = academicDays(2026, p, terms);
    expect(days).toHaveLength(365);
    expect(days[0]).toMatchObject({
      date: "2026-03-01",
      type: "holiday",
      name: "삼일절",
      semester: 1,
    });
    expect(days.at(-1)?.date).toBe("2027-02-28");
    expect(days.find((d) => d.date === "2026-08-10")?.semester).toBe(0);
  });
  it("excludes disabled instructional days from every total", () => {
    const p = defaultAnnual([1]);
    p.days["2026-03-02"] = {
      type: "instructional",
      name: "",
      enabled: false,
      weekday: 1,
      start: 1,
      end: 6,
    };
    const a = calculateAcademic(2026, p, [1], terms);
    expect(a.details.find((d) => d.date === "2026-03-02")).toMatchObject({
      active: false,
      hours: 0,
      counts: {},
    });
    expect(a.totals[0].hours).toBe(
      a.details
        .filter((d) => d.semester === 1)
        .reduce((s, d) => s + d.hours, 0),
    );
  });
  it("preserves manual overrides, uses swapped weekday and grade-specific periods", () => {
    const p = defaultAnnual([1, 6]);
    p.vacations = [{ name: "방학", start: "2026-03-02", end: "2026-03-04" }];
    p.days["2026-03-03"] = {
      type: "swap",
      name: "대체수업",
      enabled: true,
      weekday: 1,
      start: 2,
      end: 4,
    };
    const a = calculateAcademic(2026, p, [1, 6], terms);
    expect(a.details.find((d) => d.date === "2026-03-02")?.hours).toBe(0);
    expect(
      a.details.find((d) => d.date === "2026-03-03" && d.grade === 6)?.hours,
    ).toBe(3);
  });
  it("counts overlapping activity once, gives events priority and reports ambiguous slots", () => {
    const p = defaultAnnual([1]);
    p.recurring = [
      {
        id: "r",
        name: "스포츠클럽",
        area: "자율",
        grade: 1,
        semester: 1,
        weekday: 1,
        start: 1,
        end: 2,
        exclude: [],
      },
    ];
    p.allocations = [
      {
        id: "a",
        date: "2026-03-02",
        title: "진로교육",
        department: "",
        start: 1,
        end: 1,
        areas: { 1: "진로" },
      },
    ];
    let a = calculateAcademic(2026, p, [1], terms);
    expect(a.details.find((d) => d.date === "2026-03-02")?.counts).toEqual({
      진로: 1,
      동아리: 1,
      교과: 4,
    });
    p.allocations.push({ ...p.allocations[0], id: "b" });
    a = calculateAcademic(2026, p, [1], terms);
    expect(a.details.find((d) => d.date === "2026-03-02")?.conflicts).toBe(1);
    expect(a.warnings.some((w) => w.includes("중복 배정"))).toBe(true);
  });
  it("supports exclusions and does not use inactive vacation events in hour totals", () => {
    const p = defaultAnnual([1]);
    p.recurring = [
      {
        id: "r",
        name: "활동",
        area: "동아리",
        grade: 1,
        semester: 1,
        weekday: 1,
        start: 1,
        end: 1,
        exclude: ["2026-03-02"],
      },
    ];
    p.vacations = [{ name: "휴업", start: "2026-03-09", end: "2026-03-09" }];
    p.allocations = [
      {
        id: "a",
        date: "2026-03-09",
        title: "행사",
        department: "",
        start: 1,
        end: 2,
        areas: { 1: "진로" },
      },
    ];
    const a = calculateAcademic(2026, p, [1], terms);
    expect(a.details.find((d) => d.date === "2026-03-02")?.counts).toEqual({
      교과: 6,
    });
    expect(a.details.find((d) => d.date === "2026-03-09")?.hours).toBe(0);
    expect(a.warnings).toContain(
      "2026-03-09 1학년 행사: 수업일·교시 범위 확인",
    );
  });
});

it("recalculates a six-class school's swaps, closure, grade event move and cancellation", () => {
  const p=defaultAnnual([1,2,3]);
  p.timetable=p.timetable.map(r=>({...r,end:r.weekday===1?7:r.weekday===5?5:6}));
  const terms=[{number:1,start_date:"2027-03-02",end_date:"2027-07-20"},{number:2,start_date:"2027-08-23",end_date:"2028-02-29"}];
  const classes=[1,2,3].flatMap(grade=>[1,2].map(class_number=>({id:`${grade}-${class_number}`,grade,class_number})));
  const calc=()=>calculateAcademic(2027,p,[1,2,3],terms,classes,true);
  const one=(r:ReturnType<typeof calc>,date:string,grade:number)=>r.details.find(d=>d.date===date&&d.grade===grade)!;
  const before=calc();
  p.days["2027-10-11"]={type:"swap",name:"금요일 수업",enabled:true,weekday:5};
  const swap=calc();
  expect(summarizeAcademicDays(swap.days,p).total).toBe(summarizeAcademicDays(before.days,p).total);
  expect([one(before,"2027-10-11",2).hours,one(swap,"2027-10-11",2).hours]).toEqual([7,5]);
  p.days["2027-10-12"]={type:"discretionary",name:"재량휴업",enabled:true,weekday:2};
  const closure=calc();
  expect(summarizeAcademicDays(closure.days,p).total).toBe(summarizeAcademicDays(swap.days,p).total-1);
  expect(one(closure,"2027-10-12",2).hours).toBe(0);
  p.allocations=[{id:"event-period",eventId:"trip",date:"2027-10-15",title:"체험학습",department:"교무",start:1,end:3,areas:{2:"진로"}}];
  const trip=calc();
  expect([1,2,3].map(g=>one(trip,"2027-10-15",g).counts)).toEqual([{교과:5},{진로:3,교과:2},{교과:5}]);
  p.allocations=p.allocations.map(a=>({...a,date:"2027-10-18"}));
  const moved=calc();
  expect(one(moved,"2027-10-15",2).counts).toEqual({교과:5});
  expect(one(moved,"2027-10-18",2).counts).toEqual({진로:3,교과:4});
  p.allocations=[];
  const cancelled=calc();
  expect(cancelled.totals).toEqual(closure.totals);
  expect(cancelled.classTotals).toEqual(closure.classTotals);
});

it("rejects wrong-year, invalid-date and empty successful holiday responses", () => {
  const first = { ok: true, days: { "2026-05-05": "어린이날" } };
  for (const days of [{ "2026-05-05": "잘못된 응답" }, { "2027-02-30": "잘못된 날짜" }, {}]) {
    expect(academicHolidayImport(2026, [first, { ok: true, days: days as Record<string,string> }])).toEqual({ ok: false, days: {} });
  }
  expect(academicHolidayImport(2026, [first, { ok: true, days: { "2027-01-01": "신정" } }])).toEqual({ ok: true, days: { "2026-05-05": "어린이날", "2027-01-01": "신정" } });
});

it("preserves every class's academic area totals after sports day postponement and compensating clubs",()=>{
 const p=defaultAnnual([1,2,3]);
 p.timetable=p.timetable.map(r=>({...r,end:r.weekday===1?7:6}));
 p.recurring=[1,2,3].map(grade=>({id:"club-"+grade,name:"동아리",area:"동아리" as const,grade,semester:2 as const,weekday:1,start:5,end:7,exclude:[]}));
 const classes=[1,2,3].flatMap(grade=>Array.from({length:6},(_,i)=>({id:grade+"-"+(i+1),grade,class_number:i+1})));
 const terms=[{number:1,start_date:"2027-03-02",end_date:"2027-07-20"},{number:2,start_date:"2027-08-23",end_date:"2028-02-29"}];
 const calc=()=>calculateAcademic(2027,p,[1,2,3],terms,classes,true);
 const sum=(r:ReturnType<typeof calc>,id:string)=>r.classDetails.filter(d=>d.classId===id&&["2027-10-15","2027-10-18","2027-10-20"].includes(d.date)).reduce((acc,d)=>({교과:acc.교과+(d.counts.교과??0),자율:acc.자율+(d.counts.자율??0),동아리:acc.동아리+(d.counts.동아리??0)}),{교과:0,자율:0,동아리:0});
 const empty=calc();
 p.allocations=[{id:"sports",eventId:"sports",title:"체육대회",department:"교무실",date:"2027-10-15",start:1,end:6,areas:{1:"자율",2:"자율",3:"자율"}}];
 const before=calc();
 p.allocations=p.allocations.map(a=>({...a,date:"2027-10-18"}));
 const moved=calc();
 p.allocations.push({id:"makeup",eventId:"makeup",title:"동아리 보충",department:"교무실",date:"2027-10-20",start:5,end:6,areas:{1:"동아리",2:"동아리",3:"동아리"}});
 const after=calc();
 for(const cl of classes){
  expect(sum(before,cl.id)).toEqual({교과:10,자율:6,동아리:3});
  expect(sum(moved,cl.id)).toEqual({교과:12,자율:6,동아리:1});
  expect(sum(after,cl.id)).toEqual(sum(before,cl.id));
 }
 expect(after.classTotals).toEqual(before.classTotals);
 expect(after.totals).toEqual(before.totals);
 expect(after.warnings).toEqual([]);
 p.allocations=[];
 const cancelled=calc();
 expect(cancelled.classTotals).toEqual(empty.classTotals);
 for(const cl of classes)expect(sum(cancelled,cl.id)).toEqual({교과:16,자율:0,동아리:3});
});

it("counts explicitly selected sports club separately from ordinary club and once per period",()=>{
 const p=defaultAnnual([1]);
 p.recurring=[{id:"sports",name:"학교스포츠클럽",area:"스포츠 동아리",grade:1,semester:1,weekday:1,start:1,end:1,exclude:[]},{id:"club",name:"일반 동아리",area:"동아리",grade:1,semester:1,weekday:1,start:2,end:2,exclude:[]}];
 let result=calculateAcademic(2026,p,[1],terms,[],true);
 const day=()=>result.details.find(d=>d.date==="2026-03-02")!;
 expect(day().counts).toEqual({"스포츠 동아리":1,동아리:1,교과:4});
 expect(result.assignments.find(a=>a.date==="2026-03-02"&&a.period===1)?.area).toBe("스포츠 동아리");
 p.allocations=[{id:"event",title:"진로체험",department:"교무",date:"2026-03-02",start:1,end:1,areas:{"1":"진로"}}];
 result=calculateAcademic(2026,p,[1],terms,[],true);
 expect(day().counts).toEqual({진로:1,동아리:1,교과:4});
});
