import {describe,expect,it} from "vitest";
import {calendarChoices,appendCalendarNotes} from "../../src/lib/teaching-calendar-choices";
import {emptyTable,addColumn,addRow,writeCell} from "../../src/lib/dynamic-table";
const table=writeCell(addRow(addColumn(emptyTable(),{id:"day",name:"일",type:"range",typeVersion:1,width:100,options:{}}),"row"),"row","day",{start:"2026-09-28",end:"2026-10-02"});
const event=(id:string,title:string,start_date:string,end_date:string,target_grades:number[]=[],workspace_id="school",academic_year_id="year")=>({id,title,start_date,end_date,target_grades,workspace_id,academic_year_id});
describe("calendar note import",()=>{
 it("scopes events to workspace, year and grade and marks overlapping ranges",()=>{
  const events=[event("a","행사","2026-09-27","2026-09-29"),event("b","체험학습","2026-10-02","2026-10-02",[2]),event("c","다음 주","2026-10-05","2026-10-05"),event("d","1학년 행사","2026-09-29","2026-09-29",[1]),event("e","다른 학교","2026-09-29","2026-09-29",[],"other"),event("f","다른 학년도","2026-09-29","2026-09-29",[],"school","other")];
  expect(calendarChoices(events,table,table.rows[0],2,"year","school")).toEqual([{id:"a",label:"행사(9.27.~9.29.)",inWeek:true},{id:"b",label:"체험학습(10.2.)",inWeek:true},{id:"c",label:"다음 주(10.5.)",inWeek:false}]);
  expect(calendarChoices(events,table,table.rows[0],2,undefined,"school")).toEqual([]);
 });
 it("preserves prior notes, deduplicates exact imported lines and is idempotent",()=>{
  const original="직접 작성한 비고\n개학식(8.24.)";
  const result=appendCalendarNotes(original,["개학식(8.24.)","체험학습(10.2.)","체험학습(10.2.)"]);
  expect(result).toBe(original+"\n체험학습(10.2.)");
  expect(appendCalendarNotes(result,["체험학습(10.2.)"])).toBe(result);
 });
});
