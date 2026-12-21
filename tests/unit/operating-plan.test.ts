import {describe,it,expect} from "vitest";
import {emptyAssessment,emptyTeachingDocument} from "../../src/lib/teaching";
import {personalDraft} from "../../src/lib/dynamic-teaching-draft";
import {schoolWeekDates} from "../../src/lib/operating-plan-import";
import {reconcilePlanTable,differentWording,applyCalendarDifferences,calendarDifferences,linkWeeks,projectOperatingPlan,weekLinks,updateEvaluation} from "../../src/lib/operating-plan";
const id=()=>crypto.randomUUID();
describe("semester document",()=>{
 it("checks the source wording per code and ignores line wrapping",()=>{
   expect(differentWording("[9국01-07] 문장을 쓴다.","[9국01-07] 문장을\n쓴다.")).toBe(false);
   expect(differentWording("[9국01-07] 문장을 쓴다.","[9국01-07] 글을 고쳐 쓴다.")).toBe(true);
 });
 it("interprets cross-month and next year dates without rollover of invalid days",()=>{
   expect(schoolWeekDates(2026,8,"31~4")).toEqual({start:"2026-08-31",end:"2026-09-04"});
   expect(schoolWeekDates(2026,12,"29~2")?.end).toBe("2027-01-02");
   expect(schoolWeekDates(2026,2,"1~2")?.start).toBe("2027-02-01");
   expect(schoolWeekDates(2026,2,"29")).toBeNull();
 });
 it("keeps the lesson note, other term, and individual judgments when linking and unlinking a task",()=>{
   const doc=emptyTeachingDocument(0),item=emptyAssessment(),other=emptyAssessment();
   doc.evaluations[1].items=[item,other];
   const {table}=personalDraft(id);
   const [a,b]=[id(),id()];
   table.rows=[a,b].map(id=>({id,cells:{"base:title":"독서","base:alignment":{ids:[other.id],note:"자기평가"}}}));
   table.presentation={merges:[{columnId:"base:alignment",rowIds:[a,b]}],styles:[]};
   const both=linkWeeks(table,item.id,new Set([a,b]));
   expect(both.presentation?.merges).toHaveLength(1);
   expect(weekLinks(both).map(w=>w.ids)).toEqual([[other.id,item.id],[other.id,item.id]]);
   const cleaned=reconcilePlanTable({...both,rows:[both.rows[0]],retiredRows:[both.rows[1]]},{...doc.evaluations[1],items:[other]});
   expect(cleaned.retiredRows[0].cells["base:alignment"]).toEqual({ids:[other.id],note:"자기평가"});
   expect(weekLinks(cleaned)[0].ids).toEqual([other.id]);
   const only=linkWeeks(both,item.id,new Set([b]));
   expect(only.presentation?.merges??[]).toHaveLength(0);
   expect(only.rows[0].cells["base:alignment"]).toEqual({ids:[other.id],note:"자기평가"});
   const next=projectOperatingPlan(doc,only,[],2,0,[]);
   expect(next.units[1].assessment_links?.map(l=>l.assessment_id)).toEqual([other.id,item.id]);
   const renamed=updateEvaluation(next,{...next.evaluations[1],items:[{...item,name:"토론"},other]});
   expect(renamed.evaluations[0]).toEqual(doc.evaluations[0]);
   expect(renamed.units[1].alignment).toBe("자기평가");
   expect(renamed.units[1].assessment_links).toEqual(next.units[1].assessment_links);
 });
 it("applies calendar changes only to selected rows and never removes the original memo",()=>{
   const {table}=personalDraft(id);
   const weeks=[7,14].map((d,i)=>{const start="2026-09-"+String(d).padStart(2,"0");return{start,anchor:start,end:"2026-09-"+(d+4),month:"9",week:String(i+1),period:"",day:"",calendarNotes:["학교 행사"]};});
   table.rows=weeks.map(w=>({id:id(),cells:{"base:day":{start:w.start,end:w.start},"base:note":{ids:[],note:"직접 입력"}}}));
   const changes=calendarDifferences(table,weeks);
   expect(changes).toHaveLength(2);
   const result=applyCalendarDifferences(table,[changes[1]]);
   expect(result.rows[0]).toEqual(table.rows[0]);
   expect(result.rows[1].cells["base:note"]).toEqual({ids:[],note:"직접 입력\n학교 행사"});
   expect(calendarDifferences(result,weeks).map(c=>c.id)).toEqual([table.rows[0].id]);
 });
});
