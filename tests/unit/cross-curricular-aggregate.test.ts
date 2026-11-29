import {describe,it,expect} from "vitest";
import {aggregateCrossCurricular,type AggregateCourse} from "../../src/lib/cross-curricular-aggregate";
import {emptyTeachingDocument,emptyUnit} from "../../src/lib/teaching";
const id="123e4567-e89b-42d3-a456-426614174000";
const settings={schema_version:1 as const,counting_note:"",topics:[{id,name:"안전",active:true,source_note:"",targets:[{grade:2,minimum_hours:5}]}]};
const classes=[{id:"a",grade:2,class_number:1},{id:"b",grade:2,class_number:2}];
const week={anchor:"2026-09-07",start:"2026-09-07",end:"2026-09-11",month:"9",week:"1",day:"7~11",period:"9월 1주",calendarNotes:[]};
const terms=[{number:2,start_date:"2026-08-01",end_date:"2027-02-28"}];
const row={topic_id:id,topic_name:"안전",hours:2,note:""};
const course=(patch:Partial<AggregateCourse>={}):AggregateCourse=>({id:"course",grade:2,semester:2,subject_id:"subject",subject_name:"국어",visibility:"workspace",archived:false,classIds:["a","b"],document:{...emptyTeachingDocument(2),units:[{...emptyUnit(),start:week.start,end:week.end,lessons:4,cross_curricular:[row]}]},weeks:[week],calendarIssue:null,...patch});
describe("cross-curricular planning aggregation",()=>{
 it("counts each linked class once",()=>{const r=aggregateCrossCurricular(settings,classes,[course({classIds:["a","a","b"]})],terms);expect(r.topicRows.map(x=>x.planned)).toEqual([2,2]);expect(r.gradeRows[0]).toMatchObject({min:2,max:2,belowTarget:2});});
 it("excludes duplicate shared plans even if one has no topics, and personal plans",()=>{const r=aggregateCrossCurricular(settings,classes,[course(),course({id:"other",classIds:["a"],semester:0,document:emptyTeachingDocument(0)}),course({id:"private",visibility:"private"})],terms);expect(r.topicRows.map(x=>x.planned)).toEqual([0,2]);expect(r.topicRows[0].pendingCount).toBe(1);expect(r.sharedCourseCount).toBe(2);});
 it("holds multiple topics, unlinked classes and changed dates",()=>{const doc=course().document!;const u=doc.units[0];const r=aggregateCrossCurricular(settings,classes,[course({document:{...doc,units:[{...u,cross_curricular:[row,{...row,topic_id:"other"}]}]}})],terms);expect(r.entries.every(x=>x.status==="review")).toBe(true);expect(r.topicRows.every(x=>x.planned===0)).toBe(true);expect(aggregateCrossCurricular(settings,classes,[course({classIds:[]})],terms).topicRows.every(x=>x.unresolved)).toBe(true);expect(aggregateCrossCurricular(settings,classes,[course({document:{...doc,units:[{...u,start:"2026-09-08"}]}})],terms).entries.every(x=>x.status==="review")).toBe(true);});
 it("separates draft and confirmed and unset target",()=>{const c=course();const r=aggregateCrossCurricular(settings,classes,[course({document:{...c.document!,lesson_status:"확정"}})],terms);expect(r.topicRows[0]).toMatchObject({confirmed:2,draft:0,remaining:3});expect(aggregateCrossCurricular({...settings,topics:[{...settings.topics[0],targets:[]}]},classes,[c],terms).topicRows[0].remaining).toBeNull();});
});
