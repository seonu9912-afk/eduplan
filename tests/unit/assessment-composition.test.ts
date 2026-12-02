import {describe,it,expect} from "vitest";
import {assessmentComposition,assessmentPeriodLabel,fillRemainingAssessmentRatio} from "../../src/lib/assessment-composition";
import type {TeachingDocument,AssessmentItem} from "../../src/lib/teaching";
type Evaluation=TeachingDocument["evaluations"][number];
const item=(id:string,type:AssessmentItem["type"],ratio:number|null,points:number|null=100)=>({id,type,ratio,points,name:id} as AssessmentItem);
const evaluation=(items:AssessmentItem[],mode:Evaluation["mode"]="weighted")=>({semester:1,mode,items,notes:"",status:"작성 중"} as Evaluation);
describe("assessment composition",()=>{
 it("distinguishes missing ratio from explicit zero even when known weights total 100",()=>{
   const v=evaluation([item("a","정기시험",40),item("b","수행평가",60),item("c","기타",null)]);
   expect(assessmentComposition(v)).toMatchObject({state:"incomplete",sum:100,missingRatios:1,remainder:{itemId:"c",ratio:0}});
   expect(assessmentComposition(fillRemainingAssessmentRatio(v))).toMatchObject({state:"complete",sum:100,missingRatios:0});
   expect(v.items[2].ratio).toBeNull();
 });
 it("calculates each type independently and fills only one missing ratio",()=>{
   const v=evaluation([item("exam","정기시험",35),item("p1","수행평가",30,30),item("p2","수행평가",null,25)]);
   const r=assessmentComposition(v);
   expect(r.byType).toEqual([{type:"정기시험",count:1,ratio:35},{type:"수행평가",count:2,ratio:null},{type:"기타",count:0,ratio:0}]);
   const updated=fillRemainingAssessmentRatio(v);
   expect(updated.items.map(a=>a.ratio)).toEqual([35,30,35]);
   expect(updated.items.map(a=>a.points)).toEqual([100,30,25]);
   expect(updated.items[0]).toBe(v.items[0]);
 });
 it("does not distribute multiple blanks, overages or descriptive weights",()=>{
   for(const v of [evaluation([item("a","수행평가",null),item("b","수행평가",null)]),evaluation([item("a","정기시험",60),item("b","수행평가",50),item("c","기타",null)]),evaluation([item("a","수행평가",null)],"descriptive")])expect(fillRemainingAssessmentRatio(v)).toBe(v);
 });
 it("keeps score denominators independent and reports incomplete points",()=>{
   const v=evaluation([item("a","수행평가",50,20),item("b","수행평가",50,null)]);
   expect(assessmentComposition(v)).toMatchObject({state:"complete",sum:100,missingPoints:1});
   expect(assessmentComposition({...v,mode:"descriptive"})).toMatchObject({state:"descriptive",sum:null,missingPoints:0});
 });
 it("preserves the teacher’s written period, falling back only to a recorded date",()=>{
   expect(assessmentPeriodLabel({period:" 9~10월 ",start:"2026-11-01",end:"2026-11-02"})).toBe("9~10월");
   expect(assessmentPeriodLabel({period:"수시",start:"",end:""})).toBe("수시");
   expect(assessmentPeriodLabel({period:"",start:"2026-11-01",end:"2026-11-02"})).toBe("2026-11-01 ~ 2026-11-02");
   expect(assessmentPeriodLabel({period:"",start:"",end:""})).toBe("미입력");
 });
});
