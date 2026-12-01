import {describe,it,expect} from "vitest";
import {operationsPreviewContext} from "../../src/app/recovery-preview/operations-fixture";
import {annualSchema} from "../../src/lib/academic";
import {calculateLinkedAcademic} from "../../src/lib/academic-timetable-hours";
import {emptyResources} from "../../src/lib/planning-resources";
function fixture(){
 const c=operationsPreviewContext(),plan=annualSchema.parse(c.annual!.document),cls=c.classes[0];
 plan.recurring=[{id:"old",name:"학교스포츠클럽",area:"스포츠 동아리",grade:1,semester:1,weekday:2,start:1,end:1,exclude:[]}];
 plan.allocations=[];
 const doc=c.operations!.timetable!.document;
 doc.subjects.push({id:"sports",label:"스포츠 동아리",kind:"sports"});
 doc.weekly=[{id:"sports-1",scope:"class",scopeId:cls.id,weekday:2,period:1,subjectId:"sports",teacherId:doc.teachers[0].id,room:""}];
 c.operations!.effectiveTimetables=[{id:"one",starts_on:"2027-03-01",document:structuredClone(doc)}];
 return {c,plan,cls,doc};
}
const daily=(r:ReturnType<typeof calculateLinkedAcademic>,id:string,date="2027-03-02")=>r.report.classDetails.find(d=>d.classId===id&&d.date===date)!;
describe("calendar hours from effective timetable",()=>{
 it("counts the class once, ignores legacy recurring, keeps unassigned periods unknown",()=>{
  const {c,plan,cls}=fixture(),r=calculateLinkedAcademic(c,plan);
  expect(r.mode).toBe("published");expect(daily(r,cls.id).counts["스포츠 동아리"]).toBe(1);
  expect(daily(r,cls.id).unknown).toBe(5);
  expect(daily(r,c.classes[1].id).counts["스포츠 동아리"]).toBeUndefined();
  expect(r.report.assignments.filter(a=>a.date==="2027-03-02"&&a.area==="스포츠 동아리")).toHaveLength(1);
  expect(daily(calculateLinkedAcademic(c,plan,"manual"),c.classes[1].id).counts["스포츠 동아리"]).toBe(1);
 });
 it("event substitution, holiday, weekday swap and special bells apply",()=>{
  const {c,plan,cls}=fixture();
  plan.allocations=[{id:"trip",date:"2027-03-02",title:"진로체험",department:"교무",start:1,end:1,areas:{"1":"진로"}}];
  let r=calculateLinkedAcademic(c,plan);expect(daily(r,cls.id).counts.진로).toBe(1);expect(daily(r,cls.id).counts["스포츠 동아리"]).toBeUndefined();
  plan.allocations=[];plan.holidays["2027-03-02"]="휴업";
  plan.days["2027-03-03"]={type:"swap",name:"화요일 수업",enabled:true,weekday:2};
  r=calculateLinkedAcademic(c,plan);expect(daily(r,cls.id).hours).toBe(0);expect(daily(r,cls.id,"2027-03-03").counts["스포츠 동아리"]).toBe(1);
  const resources=emptyResources();resources.bells=[{id:"12345678-0000-4000-8000-000000000001",name:"특별",kind:"event",rows:[{type:"lesson",label:"2교시",period:2,start:"10:00",end:"10:35"}]}];
  resources.applications=[{id:"12345678-0000-4000-8000-000000000002",schedule_id:resources.bells[0].id,starts_on:"2027-03-03",ends_on:"2027-03-03",reason:"특별"}];
  c.operations!.resources=resources;r=calculateLinkedAcademic(c,plan);
  expect(daily(r,cls.id,"2027-03-03").hours).toBe(1);expect(daily(r,cls.id,"2027-03-03").counts["스포츠 동아리"]).toBeUndefined();
 });
 it("does not replace old dates with draft or later publication",()=>{
  const {c,plan,cls,doc}=fixture();doc.weekly=[];
  c.operations!.effectiveTimetables!.push({id:"two",starts_on:"2027-04-01",document:structuredClone(doc)});
  const r=calculateLinkedAcademic(c,plan);expect(daily(r,cls.id).counts["스포츠 동아리"]).toBe(1);expect(daily(r,cls.id,"2027-04-06").counts["스포츠 동아리"]).toBeUndefined();
 });
 it("uses saved draft only without a publication, and falls back to direct mode with no timetable",()=>{
  const {c,plan,cls}=fixture();c.operations!.effectiveTimetables=[];c.operations!.publication=null;
  expect(calculateLinkedAcademic(c,plan).mode).toBe("draft");
  expect(daily(calculateLinkedAcademic(c,plan),cls.id).counts["스포츠 동아리"]).toBe(1);
  c.operations!.timetable=null;expect(calculateLinkedAcademic(c,plan).mode).toBe("manual");
 });
 it("treats group membership without student partition as unknown",()=>{
  const {c,plan,cls,doc}=fixture();doc.groups=[{id:"group",label:"선택반",classIds:[cls.id]}];doc.weekly[0]={...doc.weekly[0],scope:"group",scopeId:"group"};
  c.operations!.effectiveTimetables![0].document=structuredClone(doc);
  expect(daily(calculateLinkedAcademic(c,plan),cls.id).counts["스포츠 동아리"]).toBeUndefined();
 });
});
