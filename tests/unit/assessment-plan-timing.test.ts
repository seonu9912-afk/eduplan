import { describe, expect, it } from "vitest";
import { emptyAssessment, emptyTeachingDocument, emptyUnit } from "../../src/lib/teaching";
import { assessmentMonthRangeText, exactAssessmentMonthRange, assessmentPlanTimingIssues, assessmentPlannedMonths, lessonPlannedMonths, parsePlannedMonths, comparePlannedMonths } from "../../src/lib/assessment-plan-timing";

function plan(period = "9~10월", lessonPeriod = "9월") {
  const doc = emptyTeachingDocument(2);
  const item = {...emptyAssessment(), name:"독서 수행평가", period};
  doc.evaluations[0].items=[item];
  doc.units=[{...emptyUnit(),period:lessonPeriod,assessment_links:[{assessment_id:item.id,phase:"실시"}]}];
  return doc;
}
describe("monthly plan-to-plan consistency",()=>{
  it("recognises month, ranges, weeks, month lists, and year rollover",()=>{
    expect(parsePlannedMonths("9월")).toEqual([9]);
    expect(parsePlannedMonths("9~10월")).toEqual([9,10]);
    expect(parsePlannedMonths("9월~10월 중")).toEqual([9,10]);
    expect(parsePlannedMonths("10월 2주")).toEqual([10]);
    expect(parsePlannedMonths("12~2월")).toEqual([12,1,2]);
    expect(parsePlannedMonths("9월, 11월")).toEqual([9,11]);
    for(const value of ["수시","학기 중","미정","13월","9월 또는 상황에 따라 11월"])expect(parsePlannedMonths(value)).toBeNull();
  });
  it("accepts implementation in either scheduled month and flags 11월 only as a check",()=>{
    expect(assessmentPlanTimingIssues(plan())).toEqual([]);
    expect(assessmentPlanTimingIssues(plan("9~10월","10월"))).toEqual([]);
    expect(assessmentPlanTimingIssues(plan("9~10월","11월"))).toEqual([expect.objectContaining({level:"확인 필요",message:expect.stringContaining("일치하지 않습니다")})]);
  });
  it("does not compare preparation and feedback, but requires an implementation link",()=>{
    const doc=plan(),id=doc.evaluations[0].items[0].id;
    doc.units.push({...emptyUnit(),period:"8월",assessment_links:[{assessment_id:id,phase:"준비"}]},{...emptyUnit(),period:"11월",assessment_links:[{assessment_id:id,phase:"피드백"}]});
    expect(assessmentPlanTimingIssues(doc)).toEqual([]);
    doc.units.shift();
    expect(assessmentPlanTimingIssues(doc)).toEqual([expect.objectContaining({level:"확인 필요",message:expect.stringContaining("실시가 연결되지")})]);
    doc.units=[];
    expect(assessmentPlanTimingIssues(doc)).toEqual([expect.objectContaining({level:"확인 필요",message:expect.stringContaining("연결된 수업이 없습니다")})]);
  });
  it("does not infer a definite mismatch from broad or flexible periods",()=>{
    expect(assessmentPlanTimingIssues(plan("9~10월","10~11월"))).toEqual([]);
    expect(assessmentPlanTimingIssues(plan("수시","11월"))).toEqual([]);
    expect(assessmentPlanTimingIssues(plan("9월","학기 중"))).toEqual([]);
    expect(comparePlannedMonths([9,10],[10,11])).toBe("overlap");
  });
  it("uses written month before optional dates and preserves cross-month weeks",()=>{
    const doc=plan("9월","9월");
    const item=doc.evaluations[0].items[0];
    item.start="2026-11-01";item.end="2026-11-10";
    expect(assessmentPlannedMonths(item)).toEqual([9]);
    expect(assessmentPlannedMonths({...item,period:""})).toEqual([11]);
    expect(assessmentPlannedMonths({...item,period:"수시"})).toBeNull();
    expect(lessonPlannedMonths({...emptyUnit(),period:"9월 5주",start:"2026-09-28",end:"2026-10-02"})).toEqual([9,10]);
  });
  it("preserves source documents, reports each out-of-range implementation and ignores other assessment types",()=>{
    const doc=plan("9월","11월"),id=doc.evaluations[0].items[0].id;
    doc.units.push({...emptyUnit(),period:"9월",assessment_links:[{assessment_id:id,phase:"실시"}]});
    const original=structuredClone(doc);
    expect(assessmentPlanTimingIssues(doc)).toHaveLength(1);
    expect(doc).toEqual(original);
    doc.evaluations[0].items[0].type="정기시험";
    expect(assessmentPlanTimingIssues(doc)).toEqual([]);
  });
});


it("formats optional month ranges including the year boundary and never normalizes free-form prose",()=>{
  expect(assessmentMonthRangeText({first:9,last:null})).toBe("9월");
  expect(assessmentMonthRangeText({first:12,last:2})).toBe("12~2월");
  expect(assessmentMonthRangeText({first:0,last:9})).toBeNull();
  expect(assessmentMonthRangeText({first:4,last:13})).toBeNull();
  expect(exactAssessmentMonthRange("９월~１０월")).toEqual({first:9,last:10});
  expect(exactAssessmentMonthRange("9월 말 교과 협의")).toBeNull();
  expect(exactAssessmentMonthRange("수시")).toBeNull();
});
