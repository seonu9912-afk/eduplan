import { describe,expect,it } from "vitest";
import { operationsPreviewContext } from "../../src/app/recovery-preview/operations-fixture";
import { analyzeDailyCase,dailyCaseOptions,type DailyCaseInput } from "../../src/lib/daily-operations-cases";
import { dailyOperationsGrid } from "../../src/lib/daily-operations-grid";
import { planDailyBatch } from "../../src/lib/daily-operations-batch";
import { projectDailyDraft } from "../../src/lib/daily-operations-drafts";
import { dailyPublicationReview } from "../../src/lib/daily-operations-publication";
import { createLessonResolver,publishedTimetable } from "../../src/lib/school-operations";
import { timetableDay } from "../../src/lib/timetable-view";
import type { TimetableDocument } from "../../src/lib/timetable-bridge";

const date="2027-03-02",clock=new Date("2027-03-01T08:00:00+09:00");
const abroad=(teacherIds:string[],periods:number[],to=date):DailyCaseInput=>
  ({kind:"absence",reason:periods.length?"출장":"병가",from:date,to,teacherIds,periods});

describe("20-class synthetic daily-operation acceptance",()=>{
  it("uses a separate fixture school, tracks a period, a whole day, or a multi-date absence",()=>{
    const c=operationsPreviewContext(true), doc=publishedTimetable(c)!;
    expect(c.workspace.id).not.toBe(operationsPreviewContext().workspace.id);
    expect(c.classes).toHaveLength(20);
    expect(dailyOperationsGrid(c,date,"class").rows).toHaveLength(20);
    const tid=doc.weekly.find(item=>item.weekday===2&&item.period===2)!.teacherId;
    expect(analyzeDailyCase(c,abroad([tid],[2])).affected).toHaveLength(1);
    expect(analyzeDailyCase(c,abroad([tid],[])).affected).toHaveLength(4);
    expect(analyzeDailyCase(c,abroad([tid],[],"2027-03-03")).affected).toHaveLength(8);
  });

  it("resolves the five-teacher interview window without double assignments and preserves the weekly basis",()=>{
    const c=operationsPreviewContext(true), original=publishedTimetable(c)!;
    const teachers=[...new Set(original.weekly.filter(item=>item.weekday===2&&item.period===2).map(item=>item.teacherId))];
    expect(teachers).toHaveLength(5);
    const work=abroad(teachers,[2,3,4,5]);
    const batch=planDailyBatch(c,work,[],clock);
    expect(batch.total).toBe(15);
    expect(batch.solved).toBe(15);
    expect(batch.unresolved).toHaveLength(0);
    const review=dailyPublicationReview(c,batch.draft!,clock);
    expect(review.after).toHaveLength(1);
    expect(review.changes).toBe(15);
    const simulated=projectDailyDraft(c,batch.draft!).context;
    const next=publishedTimetable(simulated)!;
    expect(next.weekly).toEqual(original.weekly);
    expect(original.overrides).toHaveLength(0);
    const expected=createLessonResolver(c,original)(date).filter(l=>!l.blockedBy.length);
    const dated=createLessonResolver(simulated,next)(date).filter(l=>!l.blockedBy.length);
    expect(dated).toHaveLength(expected.length);
    expect(new Set(dated.map(l=>l.period+":"+l.teacherId)).size).toBe(dated.length);
    expect(dated.filter(l=>l.period>=2).some(l=>teachers.includes(l.teacherId))).toBe(false);
    expect(timetableDay(simulated,date).weekdays[0].cells.filter(cell=>cell.badges?.includes("보결"))).toHaveLength(15);
  },30000);

  it("distinguishes a grade trip and a shortened bell timetable from free periods, including grouped lessons",()=>{
    const c=operationsPreviewContext(true), doc=publishedTimetable(c)!;
    const resolve=createLessonResolver(c,doc);
    expect(dailyCaseOptions(c,"2027-03-04","2027-03-04").events.get("lab-grade-1-trip")).toBe("가상 1학년 체험학습");
    const trip=analyzeDailyCase(c,{kind:"event",from:"2027-03-04",to:"2027-03-04",eventId:"lab-grade-1-trip"});
    expect(trip.affected).toHaveLength(2);
    expect(trip.affected.every(x=>x.status==="운영 제외"&&x.lesson.period===2)).toBe(true);
    expect(resolve("2027-03-05").filter(l=>l.period===1).every(l=>l.start==="10:00"&&!l.blockedBy.length)).toBe(true);
    expect(resolve("2027-03-05").find(l=>l.period===3)?.blockedBy).toContain("해당 교시의 수업 시각을 확인할 수 없습니다.");
    const group=resolve("2027-03-03").find(l=>l.id==="synthetic-group-lesson")!;
    expect(group.classIds).toHaveLength(2);
    expect(group.blockedBy).toHaveLength(0);
    const grid=dailyOperationsGrid(c,"2027-03-03","class");
    expect(grid.rows.filter(row=>row.slots.some(slot=>slot.lessons.some(l=>l.activity==="가상 합반 활동")))).toHaveLength(2);
  });

  it("views an already covered lesson as an existing change and does not overwrite it",()=>{
    const c=operationsPreviewContext(true), doc=c.operations!.publication!.document as TimetableDocument;
    const slot=doc.weekly.find(item=>item.weekday===2&&item.period===2)!;
    const substitute=doc.teachers.find(t=>!doc.weekly.some(row=>row.teacherId===t.id))!;
    doc.overrides.push({id:"existing-lab-cover",date,period:slot.period,scope:slot.scope,scopeId:slot.scopeId,subjectId:slot.subjectId,teacherId:substitute.id,room:"",action:"replace"});
    const absent=abroad([slot.teacherId],[2]);
    expect(analyzeDailyCase(c,absent).affected.map(x=>x.status)).toEqual(["기존 변경"]);
    expect(planDailyBatch(c,absent,[],clock).draft).toBeNull();
    expect(doc.overrides).toHaveLength(1);
  });
});
