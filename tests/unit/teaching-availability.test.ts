import { describe,it,expect } from "vitest";
import { teachingAvailability,availabilityRange } from "../../src/lib/teaching-availability";
import { defaultAnnual } from "../../src/lib/academic";
import type { Context } from "../../src/lib/models";
import type { SchoolPlanPublication } from "../../src/lib/school-publications";
const course={id:"p",grade:1,semester:1,subject_id:"s"};
function fixture(){
  const classes=[{id:"a",grade:1,class_number:1},{id:"b",grade:1,class_number:2}];
  const semesters=[{number:1,start_date:"2026-03-02",end_date:"2026-03-06"}];
  const annual=defaultAnnual([1]);
  const doc={year:2026,status:"confirmed",classes:classes.map(x=>({...x,label:x.id})),subjects:[{id:"s",label:"국어",kind:"subject"}],teachers:[{id:"t",label:"교사"},{id:"u",label:"교사2"}],groups:[],rooms:[],weekly:[{id:"a1",scope:"class",scopeId:"a",weekday:1,period:1,subjectId:"s",teacherId:"t",room:""},{id:"a2",scope:"class",scopeId:"a",weekday:2,period:1,subjectId:"s",teacherId:"t",room:""},{id:"b1",scope:"class",scopeId:"b",weekday:1,period:1,subjectId:"s",teacherId:"u",room:""}],dayRules:[],overrides:[],timetableConfig:{lessons:[],unavailable:[],periods:{},bell:[{type:"lesson",period:1,start:"09:00",end:"09:45"}]}};
  const c={year:{id:"y",year:2026},workspace:{id:"w"},grades:[1],classes,semesters,events:[],teaching:{classes:classes.map(x=>({course_id:"p",class_id:x.id}))},operations:{effectiveTimetables:[{id:"tt",starts_on:"2026-03-02",document:doc}]},schoolPublications:[{id:"cal",domain:"calendar",starts_on:"2026-03-02",source_version:1,published_at:"2026-03-01",payload:{document:annual,semesters,classes,events:[]}}]} as unknown as Context;
  return {c,annual,doc};
}
describe("teaching availability",()=>{
 it("counts separately per class and excludes an official closure",()=>{
  const {c,annual}=fixture();
  expect(teachingAvailability(c,course).totals).toEqual([{classId:"a",available:2,unknownDays:0},{classId:"b",available:1,unknownDays:0}]);
  annual.holidays["2026-03-03"]="휴업";
  expect(teachingAvailability(c,course).totals.map(t=>t.available)).toEqual([1,1]);
 });
 it("does not treat unavailable versions as zero",()=>{
  const {c}=fixture();
  c.operations!.effectiveTimetables![0].starts_on="2026-03-03";
  const result=teachingAvailability(c,course);
  expect(result.totals.every(t=>t.unknownDays>0)).toBe(true);
  expect(availabilityRange(result.totals)).toContain("확인 필요");
  c.schoolPublications=[] as SchoolPlanPublication[];
  expect(teachingAvailability(c,course).issue).toContain("확정");
 });
 it("uses revised timetable and does not overwrite authored data",()=>{
  const {c,doc}=fixture();
  c.operations!.effectiveTimetables!.push({id:"new",starts_on:"2026-03-03",document:{...doc,weekly:doc.weekly.filter(s=>s.id!=="a2")}});
  const before=JSON.stringify(c);
  expect(teachingAvailability(c,course).totals.map(t=>t.available)).toEqual([1,1]);
  expect(JSON.stringify(c)).toBe(before);
 });
});

it("marks the requested subject missing even when the class has other lessons",()=>{
 const {c,doc}=fixture();
 doc.subjects.push({id:"other",label:"수학",kind:"subject"});
 doc.weekly=doc.weekly.map(s=>s.scopeId==="a"?{...s,subjectId:"other"}:s);
 const totals=teachingAvailability(c,course).totals;
 expect(totals[0].available).toBe(0);
 expect(totals[0].unknownDays).toBeGreaterThan(0);
 expect(totals[1]).toMatchObject({available:1,unknownDays:0});
});
