import {describe,it,expect} from "vitest";
import {blankWeek,copiedWeeks,distributedTable,emptyCatalog,newTemplate,planCalendarWeekImport,setDistribution,setWeekPlan,templateCatalogSchema} from "../../src/lib/teaching-template-catalog";
const templateId="f44a1bee-b1e3-42b5-8fbf-e717f5ae1591",subjectId="4fd77c20-97ea-4f07-9cc0-36e7a63f2729",rowId="6c8b8fab-7de4-440b-93a8-b7a22748d843";
const target={semester:1 as const,grade:1,subjectId,subjectName:"국어"};
const source=()=>setWeekPlan({...emptyCatalog(),templates:[newTemplate(templateId)]},1,[{...blankWeek(rowId),month:3,week:1,start:"2027-03-02",end:"2027-03-05",note:"개학"}]);
describe("학기별 기본 행과 배부",()=>{
 it("학사일정 복사본과 행 ID는 독립적이다",()=>{const w={month:"3",week:"1",start:"2027-03-02",end:"2027-03-05",calendarNotes:["개학"]};const r=copiedWeeks([w],()=>rowId);w.calendarNotes.push("행사");expect(r[0].note).toBe("개학");expect(r[0].id).toBe(rowId);});
 it("학기별 기본 행을 저장하고 날짜 순서를 검증한다",()=>{const c=source();expect(templateCatalogSchema.safeParse(c).success).toBe(true);expect(templateCatalogSchema.safeParse(setWeekPlan(c,1,[{...c.weekPlans[0].rows[0],end:"2027-02-01"}])).success).toBe(false);});
 it("저장된 양식 및 학기 기본 행이 있어야 지정할 수 있다",()=>{const c=source();expect(()=>setDistribution(c,target,templateId,emptyCatalog(),1)).toThrow();expect(()=>setDistribution(c,target,templateId,c,0)).toThrow();expect(()=>setDistribution(c,{...target,semester:2},templateId,c,1)).toThrow();});
 it("교과별 배부는 버전과 고유 교과 ID를 보존한다",()=>{const c=source(),d=setDistribution(c,target,templateId,c,1);expect(d.distributions[0]).toEqual({semester:1,grade:1,subjectId,templateId,sourceVersion:1});expect(setDistribution(d,target,templateId,c,2).distributions).toHaveLength(1);expect(setDistribution(d,target,null,c,1).distributions).toEqual([]);});
 it("교사 표는 원본 양식과 기본 행을 복제한다",()=>{const c=source(),d=setDistribution(c,target,templateId,c,1);const t=distributedTable(c,d.distributions[0]);expect(t.rows[0].id).toBe(rowId);expect(t.rows[0].cells["base:month"]).toBe(3);expect(t.rows[0].cells["base:note"]).toEqual({ids:[],note:"개학"});expect(t.columns).not.toBe(c.templates[0].columns);});
 it("adds only missing calendar weeks without changing manual rows or copying notes by default",()=>{
   const old=source().weekPlans[0].rows[0];
   const overlap={month:"3",week:"1",start:"2027-03-01",end:"2027-03-05",calendarNotes:["새 행사"]};
   const next={...overlap,week:"2",start:"2027-03-08",end:"2027-03-12"};
   const append=planCalendarWeekImport([old],[overlap,next],"append",false,()=>subjectId);
   expect(append).toEqual({added:1,skipped:1,rows:[old,{id:subjectId,month:3,week:2,start:next.start,end:next.end,note:""}]});
   expect(append.rows[0]).toBe(old);
   expect(planCalendarWeekImport([old],[overlap],"replace",true,()=>subjectId).rows[0].note).toBe("새 행사");
   expect(()=>planCalendarWeekImport(Array(80).fill(old),[next],"append",false,()=>subjectId)).toThrow(/최대 80개/);
 });

});
