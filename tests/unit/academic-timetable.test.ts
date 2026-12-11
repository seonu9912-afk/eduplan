import { describe, expect, it } from "vitest";
import { calculateAcademic, defaultAnnual } from "../../src/lib/academic";
import { academicTimetableLookup } from "../../src/lib/academic-timetable";
import { academicLinkSummary } from "../../src/lib/academic-rebuild";
import { recoveryPreviewContext } from "../../src/app/recovery-preview/fixture";
import type { TimetableDocument } from "../../src/lib/timetable-bridge";
const classes=[{id:"a",grade:1,class_number:1},{id:"b",grade:1,class_number:2}];
const terms=[{number:1,start_date:"2026-03-02",end_date:"2026-03-06"}];
const base:TimetableDocument={year:2026,status:"confirmed",classes:classes.map(c=>({id:c.id,grade:1,label:c.id})),subjects:[{id:"self",label:"자율·자치활동",kind:"creative_self"},{id:"club",label:"학교스포츠클럽",kind:"sports"},{id:"career",label:"진로활동",kind:"subject"},{id:"math",label:"수학",kind:"subject"}],teachers:[],groups:[{id:"g",label:"그룹",classIds:["a","b"]}],rooms:[],dayRules:[],overrides:[],weekly:[
 {id:"a1",scope:"class",scopeId:"a",weekday:1,period:5,subjectId:"self",teacherId:"",room:""},
 {id:"b1",scope:"class",scopeId:"b",weekday:2,period:5,subjectId:"self",teacherId:"",room:""},
 {id:"g1",scope:"group",scopeId:"g",weekday:3,period:5,subjectId:"club",teacherId:"",room:""},
 {id:"a2",scope:"class",scopeId:"a",weekday:4,period:5,subjectId:"career",teacherId:"",room:""}
]};
const version=(document=base,starts_on="2026-03-02")=>({id:starts_on,starts_on,document});
function plan(){const p=defaultAnnual([1]);p.vacations=[];p.days={};p.holidays={};p.timetable=[1,2,3,4,5].map(weekday=>({grade:1,weekday,start:1,end:6}));return p;}
function run(p=plan(),versions=[version()]){return calculateAcademic(2026,p,[1],terms,classes,true,academicTimetableLookup(2026,{effectiveTimetables:versions}));}
const counts=(r:ReturnType<typeof run>,id="a")=>r.classTotals.find(t=>t.classId===id&&t.semester===1)!.counts;
const event=(date:string,area:"자율·자치"|"진로"|"교과",classId?:string)=>({id:"event",eventId:"event",date,title:"학교폭력 예방교육",department:"생활교육부",start:5,end:5,areas:{"1":area},...(classId?{classId}:{})});
describe("calendar creative hours from effective base timetable",()=>{
 it("counts each class separately and sports clubs as club hours",()=>{const r=run();expect(counts(r)).toMatchObject({"교과":27,"자율·자치":1,"동아리":1,"진로":1});expect(counts(r,"b")).toMatchObject({"교과":28,"자율·자치":1,"동아리":1,"진로":0});});
 it("keeps a named sports group in club hours and excludes shortened periods",()=>{
  const document={...base,subjects:base.subjects.map(s=>s.id==="club"?{...s,label:"가상 배드민턴반"}:s)};
  expect(counts(run(plan(),[version(document)]),"a")["동아리"]).toBe(1);
  expect(counts(run(plan(),[version(document)]),"b")["동아리"]).toBe(1);
  const shortened=plan();
  shortened.days["2026-03-04"]={type:"instructional",name:"가상 단축일",enabled:true,weekday:3,start:1,end:4};
  expect(counts(run(shortened,[version(document)]),"a")["동아리"]).toBe(0);
  expect(counts(run(shortened,[version(document)]),"b")["동아리"]).toBe(0);
 });
 it("replaces the title for a same-area event, not the hour count",()=>{const p=plan();p.allocations=[event("2026-03-02","자율·자치","a")];const r=run(p);expect(counts(r)).toEqual(counts(run()));expect(r.assignments.filter(a=>a.date==="2026-03-02"&&a.classNumber===1)).toMatchObject([{title:"학교폭력 예방교육",source:"event",area:"자율·자치"}]);});
 it("counts different area event as replacement and ordinary period event as a new creative period",()=>{const p=plan();p.allocations=[event("2026-03-02","진로","a"),{...event("2026-03-06","자율·자치","a"),id:"event2",eventId:"event2"}];expect(counts(run(p))).toMatchObject({"교과":26,"자율·자치":1,"동아리":1,"진로":2});});
 it("keeps recurring activity when no event, without double counting",()=>{const p=plan();p.recurring=[{id:"r",name:"정기 자율",grade:1,semester:1,weekday:1,area:"자율·자치",start:5,end:5,exclude:[]}];const r=run(p);expect(counts(r)["자율·자치"]).toBe(1);expect(counts(r,"b")["자율·자치"]).toBe(2);});
 it("honours calendar holidays, shortened days and weekday swaps",()=>{const p=plan();p.holidays["2026-03-02"]="공휴일";p.days["2026-03-03"]={type:"swap",name:"월요일 시간표",enabled:true,weekday:1,start:1,end:6};p.days["2026-03-04"]={type:"instructional",name:"단축",enabled:true,weekday:3,start:1,end:4};expect(counts(run(p))).toMatchObject({"자율·자치":1,"동아리":0,"진로":1});expect(counts(run(p),"b")["자율·자치"]).toBe(0);});
 it("supports manual planning before publication and respects effective version dates",()=>{const p=plan();p.allocations=[event("2026-03-02","자율·자치","a")];expect(counts(run(p,[]))["자율·자치"]).toBe(1);expect(counts(run(plan(),[version(base,"2026-03-04")]))["자율·자치"]).toBe(0);expect(counts(run(plan(),[version(),version({...base,weekly:[]},"2026-03-04")]))["동아리"]).toBe(0);});
 it("does not double-count parallel groups in the same area, and flags different areas",()=>{const group={...base.weekly[2],id:"g2"};expect(counts(run(plan(),[version({...base,weekly:[...base.weekly,group]})]))["동아리"]).toBe(1);const r=run(plan(),[version({...base,weekly:[...base.weekly,{...group,subjectId:"career"}]})]);expect(counts(r)["동아리"]).toBe(0);expect(r.warnings.some(w=>w.includes("시간표 창체 영역 확인"))).toBe(true);});
});


describe("coverage for academic hour validation",()=>{
 it("distinguishes ordinary scheduled periods from empty timetable slots",()=>{
  const full={...base,weekly:[...base.weekly,...classes.flatMap(cl=>[1,2,3,4,5].flatMap(weekday=>[1,2,3,4,5,6].filter(period=>!base.weekly.some(l=>l.weekday===weekday&&l.period===period&&(l.scope==="group"||l.scopeId===cl.id))).map(period=>({id:cl.id+":"+weekday+":"+period,scope:"class" as const,scopeId:cl.id,weekday,period,subjectId:"math",teacherId:"",room:""}))))]};
  const first=(r:ReturnType<typeof run>)=>r.classTotals.find(t=>t.classId==="a"&&t.semester===1)!;
  expect(first(run(plan(),[version(full)])).missingTimetable).toBe(0);
  expect(first(run()).missingTimetable).toBe(27);
  expect(first(run(plan(),[])).missingTimetable).toBe(30);
  expect(first(run(plan(),[version(full,"2026-03-04")])).missingTimetable).toBe(12);
  const p=plan();p.allocations=[event("2026-03-02","자율·자치","a")];
  expect(first(run(p,[])).missingTimetable).toBe(29);
 });
});

describe("academic source linkage",()=>{
 const targets=[{grade:1,semester:1,subject:20,creative:5,byArea:{},autonomous:null}];
 it("counts each class once and distinguishes effective timetable and manual calendar periods",()=>{
  const p=plan();p.allocations=[event("2026-03-02","자율·자치","a")];
  const [s]=academicLinkSummary(run(p),targets,1);
  expect(s).toMatchObject({grade:1,classes:2,days:5,registered:2,periods:60,calendarPeriods:1,timetablePeriods:4,missing:55,conflicts:0,ready:false});
  expect(s.calendarPeriods+s.timetablePeriods+s.missing+s.conflicts).toBe(s.periods);
 });
 it("falls back to the grade common plan when no class is registered",()=>{
  const p=plan();p.allocations=[event("2026-03-02","진로")];
  const r=calculateAcademic(2026,p,[1],terms,[],true);
  const [s]=academicLinkSummary(r,[],1);
  expect(s).toMatchObject({classes:0,registered:0,periods:30,calendarPeriods:1,timetablePeriods:0,missing:29,ready:false});
 });
});


describe("independent calendar planning review",()=>{
 const targets=[{grade:1,semester:1,subject:29,creative:1,byArea:{},autonomous:null}];
 const review=(p=plan())=>calculateAcademic(2026,p,[1],terms,classes,true,academicTimetableLookup(2026,{effectiveTimetables:[version()]}),"calendar");
 it("uses manually allocated activities and counts remaining periods as explicitly assumed subjects",()=>{
  const p=plan();p.recurring=[{id:"r",name:"정기 자율",grade:1,semester:1,weekday:1,area:"자율·자치",start:5,end:5,exclude:[]}];
  const r=review(p);
  expect(r.basis).toBe("calendar");
  expect(counts(r)).toMatchObject({"교과":29,"자율·자치":1,"동아리":0,"진로":0});
  expect(academicLinkSummary(r,targets,1)[0]).toMatchObject({ready:true,calendarPeriods:2,timetablePeriods:0,assumedSubjectPeriods:58,missing:0});
  expect(academicLinkSummary(run(p,[]),targets,1)[0].ready).toBe(false);
 });
 it("does not bypass real calendar conflicts or missing operating periods",()=>{
  const p=plan();p.timetable=p.timetable.filter(t=>t.weekday!==2);
  p.allocations=[event("2026-03-02","진로"),{...event("2026-03-02","자율·자치"),id:"event2",eventId:"event2"}];
  const s=academicLinkSummary(review(p),targets,1)[0];
  expect(s.ready).toBe(false);
  expect(s.conflicts).toBe(2);
  expect(s.unconfigured).toBe(2);
 });
 it("retains holiday exclusion and class-specific event precedence",()=>{
  const p=plan();p.holidays["2026-03-03"]="휴일";p.allocations=[event("2026-03-02","진로","a")];
  const r=review(p);
  expect(counts(r,"a")).toMatchObject({"교과":23,"진로":1});
  expect(counts(r,"b")).toMatchObject({"교과":24,"진로":0});
  expect(academicLinkSummary(r,targets,1)[0].assumedSubjectPeriods).toBe(47);
 });
});

it("uses the applicable curriculum publication and subject ID rather than the timetable label",()=>{
 const c=recoveryPreviewContext(),g=c.groups.find(g=>/창의적|창체/.test(g.name))!;
 const subject={...c.subjects[0],id:"club",name:"가상 탐구반",group_id:g.id};
 const document={...base,subjects:base.subjects.map(s=>s.id==="club"?{...s,label:"스포츠동아리",kind:"subject"}:s)};
 const publication={id:"spring",cohort_year:2026,version:1,confirmed_at:"2026-02-20",starts_on:"2026-03-01",hours:[{subject_id:"club",grade:1,semester:1,hours:17}],design:{creativeActivityGroups:{club:"동아리활동"}}};
 const catalog={...c,subjects:[subject],curriculumPublications:[publication]};
 const runWith=(ctx:typeof catalog)=>calculateAcademic(2026,plan(),[1],terms,classes,true,academicTimetableLookup(2026,{effectiveTimetables:[version(document)]},ctx));
 expect(counts(runWith(catalog))["동아리"]).toBe(1);
 const changed={...publication,id:"later",starts_on:"2026-03-05",design:{creativeActivityGroups:{club:"진로활동"}}};
 expect(counts(runWith({...catalog,curriculumPublications:[publication,changed]}))["동아리"]).toBe(1);
 const early={...changed,starts_on:"2026-03-04"};
 expect(counts(runWith({...catalog,curriculumPublications:[publication,early]}))["동아리"]).toBe(0);
 const unresolved=runWith({...catalog,curriculumPublications:[{...publication,design:{creativeActivityGroups:{club:"소속 미지정"}}}]});
 expect(unresolved.warnings.some(w=>w.includes("소속 미지정"))).toBe(true);
});
