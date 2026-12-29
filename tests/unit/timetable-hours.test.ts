import {describe,it,expect} from "vitest";
import {operationsPreviewContext} from "../../src/app/recovery-preview/operations-fixture";
import {operatingHourReport,periodHourMeasures,recordedHourCounts} from "../../src/lib/timetable-hours";
import {createLessonResolver,publishedTimetable} from "../../src/lib/school-operations";
import type {TimetableDocument} from "../../src/lib/timetable-bridge";
const date="2027-03-02";
const all={classId:"",subjectId:"",teacherId:""};
describe("timetable operation hour ledger",()=>{
  it("distinguishes a dated subject replacement, the published term goal and actual evidence",()=>{
    const c=operationsPreviewContext(),doc=c.operations!.publication!.document as TimetableDocument;
    const slot=doc.weekly.find(row=>row.weekday===2)!;
    const other=doc.subjects.find(row=>row.id!==slot.subjectId)!;
    doc.overrides=[{id:"new-subject",date,scope:slot.scope,scopeId:slot.scopeId,period:slot.period,action:"replace",subjectId:other.id,teacherId:slot.teacherId,room:""}];
    const single=operatingHourReport(c,date,date,"subject",{...all,classId:slot.scopeId},new Date("2028-01-01"));
    expect(single.groups.get(other.id)).toMatchObject({base:0,elapsed:1,held:0,target:null});
    expect(single.groups.get(slot.subjectId)).toMatchObject({base:1,elapsed:0,held:0});
    const cls=c.classes.find(row=>row.id===slot.scopeId)!;
    c.curriculumPublications=[{id:"plan",cohort_year:2028-cls.grade,version:1,confirmed_at:"2027-03-01",unit:"hours",
      hours:[{grade:cls.grade,semester:1,subject_id:other.id,hours:34}]}];
    const term=c.semesters.find(t=>t.number===1)!;
    expect(operatingHourReport(c,term.start_date,term.end_date,"subject",{...all,classId:slot.scopeId}).groups.get(other.id)?.target).toBe(34);
    const held={date,period:1,lesson_id:"combined",class_id:slot.scopeId,subject_id:other.id,teacher_id:slot.teacherId,outcome:"held" as const};
    expect(recordedHourCounts([held,{...held,class_id:"second"}],"teacher",all,c.classes).get(slot.teacherId)).toBe(1);
    expect(recordedHourCounts([{...held,outcome:"cancelled"}],"subject",all,c.classes).size).toBe(0);
  });
  it("counts one class hour across three exclusive groups and retains fractional co-teacher credit",()=>{
    const c=operationsPreviewContext(),doc=publishedTimetable(c)!;
    const lesson=createLessonResolver(c,doc)(date).find(row=>!row.blockedBy.length)!;
    const ids=lesson.classIds;doc.groups=["a","b","c"].map(id=>({id,label:id,classIds:ids}));
    doc.groupSplits=Object.fromEntries(doc.groups.map(g=>[g.id,{bundleId:"split",coverage:"full",exclusive:true}]));
    const rows=doc.groups.map(g=>({...lesson,scope:"group" as const,scopeId:g.id,teacherId:g.id}));
    rows[0].additionalTeachers=[{teacherId:"co",role:"co",occupies:true,credit:.5,absence:"replace"}];
    expect(periodHourMeasures(doc,rows,"class").counts.get(ids[0])).toBe(1);
    expect(periodHourMeasures(doc,rows,"group").counts.size).toBe(3);
    expect(periodHourMeasures(doc,rows,"teacher").credit.get("co")).toBe(.5);
  });
});
