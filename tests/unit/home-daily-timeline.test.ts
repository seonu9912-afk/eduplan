import { describe, expect, it } from "vitest";
import { homeAgendaDays, homeBellRows, homeTimelineRows, homeTimelinePosition } from "../../src/lib/home-daily-timeline";
import { operationsPreviewContext } from "../../src/app/recovery-preview/operations-fixture";
import { timetableAt, timetableDay } from "../../src/lib/timetable-view";
const day={teaching:true,periodCount:3,firstPeriod:1,operatingRanges:[{start:1,end:3}]};
const bells=[
  {type:"lesson",period:1,start:"09:00",end:"09:45"},
  {type:"break",label:"쉬는 시간",start:"09:45",end:"09:55"},
  {type:"lesson",period:2,start:"09:55",end:"10:25"},
  {type:"lunch",label:"점심시간",start:"10:25",end:"11:25"},
  {type:"lesson",period:3,start:"11:25",end:"12:10"},
];
describe("home daily timeline",()=>{
  it("uses identical row units, independent of lessons/lunch duration, and passing time uses the gap",()=>{
    const rows=homeTimelineRows(day,bells,[]);
    expect(rows.map(r=>r.label)).toEqual(["1교시","2교시","점심시간","3교시"]);
    expect(homeTimelinePosition(rows,9*60+22.5)).toEqual({rows:.5,gaps:0,edge:null});
    expect(homeTimelinePosition(rows,9*60+50)).toEqual({rows:1,gaps:.5,edge:null});
    expect(homeTimelinePosition(rows,10*60+10)).toEqual({rows:1.5,gaps:1,edge:null});
    expect(homeTimelinePosition(rows,10*60+55)).toEqual({rows:2.5,gaps:2,edge:null});
    expect(homeTimelinePosition(rows,8*60)).toEqual({rows:0,gaps:0,edge:"before"});
    expect(homeTimelinePosition(rows,13*60)).toEqual({rows:4,gaps:3,edge:"after"});
  });
  it("uses dated published special bells and not the normal schedule",()=>{
    const c=operationsPreviewContext(true);
    const date="2027-03-05";
    const doc=timetableAt(c,date).document;
    const rows=homeTimelineRows(timetableDay(c,date).weekdays[0],homeBellRows(c,doc,date),[]);
    expect(rows[0].start).toBe("10:00");
    expect(rows[1].start).toBe("10:40");
    expect(homeTimelinePosition(rows,10*60+15)).toEqual({rows:.5,gaps:0,edge:null});
  });
  it("keeps the bell timetable on closed days but rejects invalid and overlapping clocks",()=>{
    expect(homeTimelineRows({...day,teaching:false},bells,[])).toEqual(homeTimelineRows(day,bells,[]));
    expect(homeTimelineRows({...day,teaching:false,periodCount:0,operatingRanges:[]},bells,[])).toEqual(homeTimelineRows(day,bells,[]));
    const rows=homeTimelineRows(day,[],[]);
    expect(homeTimelinePosition(rows,600)).toBeNull();
    expect(homeTimelinePosition([
      {key:"one",label:"1교시",start:"09:00",end:"10:00"},
      {key:"two",label:"2교시",start:"09:55",end:"10:40"},
    ],600)).toBeNull();
    expect(homeTimelinePosition(homeTimelineRows(day,bells.filter(b=>b.period!==2),[]),600)).toBeNull();
  });
  it("resolves today agenda entries consistently with weekly schedule rules and hidden menus",()=>{
    const c=operationsPreviewContext();
    const target="2027-03-04";
    const single=homeAgendaDays(c,[target],"교육과정부").get(target);
    const week=homeAgendaDays(c,["2027-03-01","2027-03-02","2027-03-03","2027-03-04","2027-03-05"],"교육과정부").get(target);
    expect(single).toEqual(week);
    expect(single?.available).toBe(true);
    expect(single?.entries.some(entry=>entry.title.includes("진로"))).toBe(true);
    const hidden=homeAgendaDays({...c,workspace:{...c.workspace,hidden_menus:["calendar","plans"]}},[target],"교육과정부").get(target);
    expect(hidden?.entries).toEqual([]);
  });
});
