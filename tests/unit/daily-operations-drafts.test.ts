import { describe, expect, it } from "vitest";
import { operationsPreviewContext } from "../../src/app/recovery-preview/operations-fixture";
import { appendDraftStep, moveDraftCursor, projectDailyDraft, startDailyDraft } from "../../src/lib/daily-operations-drafts";
import { createLessonResolver, publishedTimetable } from "../../src/lib/school-operations";
import type { TimetableDocument } from "../../src/lib/timetable-bridge";

const date = "2027-03-02";
function fixture() {
  const context = operationsPreviewContext();
  const doc = publishedTimetable(context)!;
  const source = createLessonResolver(context,doc)(date).find(row => row.period === 2)!;
  const [cover,alternative] = doc.teachers.filter(t => !doc.weekly.some(slot => slot.teacherId === t.id));
  const draft = startDailyDraft(context,date,{kind:"absence",teacherIds:[source.teacherId],from:date,to:date,periods:[2],reason:"출장"});
  return {context,doc,source,cover,alternative,draft};
}

describe("daily operations draft projection", () => {
  it("undoes and redoes a cover without changing the official source", () => {
    const {context,source,cover,draft} = fixture();
    const one = appendDraftStep(draft,{kind:"cover",source,teacherId:cover.id});
    const result = projectDailyDraft(context,one);
    expect(result.days).toEqual([{date,overrides:[expect.objectContaining({teacherId:cover.id})]}]);
    expect(publishedTimetable(context)!.overrides).toHaveLength(0);
    const undone = moveDraftCursor(one,-1);
    expect(projectDailyDraft(context,undone).days).toHaveLength(0);
    expect(projectDailyDraft(context,moveDraftCursor(undone,1)).days).toHaveLength(1);
    expect(publishedTimetable(result.context)!.weekly).toEqual(publishedTimetable(context)!.weekly);
  });

  it("drops redo after an alternative edit, rejects duplicate and detects changed official data", () => {
    const {context,source,cover,alternative,draft} = fixture();
    const one = appendDraftStep(draft,{kind:"cover",source,teacherId:cover.id});
    const another = appendDraftStep(moveDraftCursor(one,-1),{kind:"cover",source,teacherId:alternative.id});
    expect(another.steps).toHaveLength(1);
    expect(projectDailyDraft(context,another).days[0].overrides[0].teacherId).toBe(alternative.id);
    expect(() => projectDailyDraft(context,appendDraftStep(one,{kind:"cover",source,teacherId:alternative.id}))).toThrow(/이미 조정/);
    (context.operations!.publication!.document as TimetableDocument).teachers[0].label += "*";
    expect(() => projectDailyDraft(context,one)).toThrow(/공식 자료가 바뀌었어요/);
  });
});

it("replays a verified three-lesson rotation and rejects a new absence at its third destination",async()=>{
  const {context,source,cover,alternative,draft:base}=fixture();
  const doc=context.operations!.publication!.document as TimetableDocument;
  const raw=doc.weekly.find(row=>row.id===source.id)!;
  doc.weekly=[raw,{...raw,id:"third-period",weekday:2,period:3,teacherId:cover.id},
    {...raw,id:"fourth-period",weekday:2,period:4,teacherId:alternative.id}];
  const draft=startDailyDraft(context,date,base.work);
  const {dailyCycleCandidates}=await import("../../src/lib/daily-operations-candidates");
  const entry=dailyCycleCandidates(context,source,[draft.work],new Date("2027-03-01")).candidates[0];
  expect(entry).toBeDefined();
  const plan=appendDraftStep(draft,{kind:"cycle",source,...entry});
  const rows=projectDailyDraft(context,plan).days.flatMap(day=>day.overrides);
  expect(rows).toHaveLength(3);
  expect(new Set(rows.map(row=>row.swapId)).size).toBe(1);
  expect(rows.find(row=>row.date===entry.third.date && row.period===entry.third.period)?.teacherId).toBe(entry.target.teacherId);
  expect(()=>projectDailyDraft(context,plan,[{kind:"absence",teacherIds:[entry.target.teacherId],from:entry.third.date,to:entry.third.date,periods:[entry.third.period],reason:"출장"}])).toThrow(/부재/);
});

it("projects a cancellation and additional lesson across dates, retaining the original lesson identity",async()=>{
  const {context,source}=fixture(),future="2027-03-04";
  const base=startDailyDraft(context,date,{kind:"schedule",from:date,to:future});
  const step={id:crypto.randomUUID(),kind:"edit" as const,type:"move" as const,reason:"학교 행사",
    cells:[{scope:"class" as const,scopeId:source.scopeId!,date,period:source.period,beforeId:source.id,replacement:null},
      {scope:"class" as const,scopeId:source.scopeId!,date:future,period:5,beforeId:null,inheritFrom:0,replacement:{teacherId:source.teacherId,subjectId:source.subjectId,room:""}}]};
  const plan=appendDraftStep(base,step), result=projectDailyDraft(context,plan);
  expect(result.days).toHaveLength(2);
  expect(result.days[1].overrides[0]).toMatchObject({unitId:source.id,dailyChangeId:step.id,id:step.id+":1"});
  expect(projectDailyDraft(context,plan).days).toEqual(result.days);
  expect(()=>projectDailyDraft(context,plan,[{kind:"absence",from:future,to:future,periods:[5],teacherIds:[source.teacherId],reason:"출장"}])).toThrow(/부재/);
  const {dailyPublicationReview}=await import("../../src/lib/daily-operations-publication");
  expect(dailyPublicationReview(context,plan,new Date("2027-03-01")).changes).toBe(2);
});

it("joins two class lessons and splits them into three activity groups without changing class totals",async()=>{
  const {context,source,cover,alternative}=fixture();
  const doc=context.operations!.publication!.document as TimetableDocument;
  const classes=doc.classes.slice(0,2).map(c=>c.id);
  const raw=doc.weekly.find(slot=>slot.id===source.id)!;
  doc.weekly=classes.map((scopeId,i)=>({...raw,scopeId,id:"origin"+i,teacherId:i?cover.id:source.teacherId}));
  const members=["sports1","sports2","sports3"];
  doc.groups=["combined",...members].map(id=>({id,label:id,classIds:classes}));
  doc.groupSplits=Object.fromEntries(members.map(id=>[id,{bundleId:"sports",exclusive:true,coverage:"full"}]));
  const {applyDailyEdit}=await import("../../src/lib/daily-lesson-changes");
  const {periodHourMeasures}=await import("../../src/lib/timetable-hours");
  const removed=doc.weekly.map(slot=>({date,scope:slot.scope,scopeId:slot.scopeId,period:slot.period,beforeId:slot.id,replacement:null}));
  const former=structuredClone(doc);
  for(const ids of [["combined"],members]){
    const placed=ids.map((scopeId,i)=>({date,scope:"group" as const,scopeId,period:raw.period,beforeId:null,
      replacement:{subjectId:raw.subjectId,teacherId:[source.teacherId,cover.id,alternative.id][i],room:""}}));
    const changed=applyDailyEdit(context,doc,{kind:"edit",type:"group",id:crypto.randomUUID(),reason:"운영 대상 조정",cells:[...removed,...placed]},[]);
    const rows=createLessonResolver(context,changed)(date).filter(r=>r.period===raw.period);
    expect([...periodHourMeasures(changed,rows,"class").counts.values()]).toEqual([1,1]);
    expect([...periodHourMeasures(changed,rows,"teacher").counts.values()]).toEqual(ids.map(()=>1));
    expect([...periodHourMeasures(changed,rows,"group").counts.keys()].sort()).toEqual([...ids].sort());
  }
  const additionalTeachers=[{teacherId:alternative.id,role:"support" as const,occupies:false,credit:.5,absence:"continue" as const}];
  const staff=applyDailyEdit(context,doc,{kind:"edit",type:"participants",id:crypto.randomUUID(),reason:"협력 수업",cells:[{
    ...removed[0],replacement:{subjectId:raw.subjectId,teacherId:source.teacherId,room:"",additionalTeachers}}]},[]);
  const hours=periodHourMeasures(staff,createLessonResolver(context,staff)(date),"teacher");
  expect(hours.credit.get(alternative.id)).toBe(.5);
  expect(hours.counts.has(alternative.id)).toBe(false);
  expect(doc).toEqual(former);
});
