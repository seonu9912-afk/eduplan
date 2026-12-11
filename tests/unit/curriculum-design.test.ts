import { describe, expect, it } from "vitest";
import { recoveryPreviewContext } from "../../src/app/recovery-preview/fixture";
import {
  initializeDesign, evaluateCell, withWeeklyHours, withFinalHours, withWeeks,
  getCell, nationalGroupTotals, matchGroup, validateDocument, curriculumVersion,
  withSubjectExcluded, canExcludeSubject, initializeCohortSelection, withTermWeeks, withCell, designEntries, cohortChoiceHours, sportsHoursByGrade, creativeActivityGroupName, withCreativeActivityGroup, withSportsClubActivity,
} from "../../src/lib/curriculum-design";

describe("curriculum 3-year/operating shared source calculation",()=>{
  const context=recoveryPreviewContext();
  const plan=context.plans[0]??{
    id:"65b86866-942d-4f78-bf10-f7a6d975be11",
    cohort_year:2027,version:1,workspace_id:context.workspace.id,unit:"hours",
    source:"",school_id:null,updated_at:"",
  };
  it("initializes every term independently without overwriting existing historical totals",()=>{
    const doc=initializeDesign(context,plan);
    expect(doc.cohortYear).toBe(plan.cohort_year);
    expect(doc.cells).toHaveLength(context.subjects.length*context.grades.length*2);
    expect(doc.weeks[String(plan.cohort_year)].count).toBe(16);
    expect(doc.weeks[String(plan.cohort_year+2)].status).toBe("provisional");
    const original=context.hours.filter((row)=>row.plan_id===plan.id);
    for(const item of original){
      const cell=getCell(doc,item.subject_id,item.grade,item.semester);
      expect(cell).not.toBeNull();
      expect(evaluateCell(doc,cell!).total).toBe(item.hours);
    }
  });
  it("separates offered choice hours and one student's hours without guessing unequal or invalid paths",()=>{
    const choice={id:"choice",name:"가상 선택",grade:1,semester:1,subjectIds:["a","b","c"],requiredCount:2};
    const doc=choice.subjectIds.reduce((current,id)=>withFinalHours(current,id,1,1,16),initializeDesign(context,plan));
    expect(cohortChoiceHours(doc,choice)).toEqual({offered:48,student:32});
    expect(cohortChoiceHours(withFinalHours(doc,"b",1,1,24),choice)).toEqual({offered:56,student:null});
    expect(cohortChoiceHours(doc,{...choice,requiredCount:1.5})).toEqual({offered:48,student:null});
    expect(cohortChoiceHours(doc,{...choice,subjectIds:["a","a"]})).toEqual({offered:null,student:null});
    expect(cohortChoiceHours(doc,{...choice,semester:2})).toEqual({offered:null,student:null});
  });
  it("reports each semester of sports-club plans without including other clubs",()=>{
    const sports={...context.subjects[0],id:"school-sports",name:"학교스포츠클럽"};
    const club={...context.subjects[0],id:"school-club",name:"일반 동아리"};
    const c={...context,subjects:[...context.subjects,sports,club]};
    const initial=initializeDesign(c,plan);
    const first=withFinalHours(initial,sports.id,1,1,16);
    const second=withFinalHours(first,sports.id,1,2,17);
    const added=withFinalHours(second,club.id,1,1,35);
    expect(sportsHoursByGrade(c,added)[0]).toEqual({grade:1,hours:33,semesters:[16,17]});
    expect(sportsHoursByGrade(c,added)[1]).toEqual({grade:2,hours:0,semesters:[0,0]});
    // An excluded catalog row is never counted even if stale hours remain.
    expect(sportsHoursByGrade(c,{...added,excludedSubjectIds:[sports.id]})[0]).toEqual({grade:1,hours:0,semesters:[0,0]});
  });
  it("uses explicit area and separate audit designation, not activity names",()=>{
    const group={...context.groups[0],id:"creative-alias",name:"창의적 체험활동"};
    const sport={...context.subjects[0],id:"sports-alias",group_id:group.id,name:"스포츠동아리"};
    const unrelated={...sport,id:"unrelated-sport",group_id:context.groups[0].id};
    const c={...context,groups:[...context.groups,group],subjects:[...context.subjects,sport,unrelated]};
    const doc=withFinalHours(withFinalHours(initializeDesign(c,plan),sport.id,1,1,17),unrelated.id,1,1,9);
    expect(creativeActivityGroupName(sport.name,group.name)).toBe("소속 미지정");
    const assigned=withCreativeActivityGroup(doc,sport.id,"동아리활동");
    expect(creativeActivityGroupName(sport.name,group.name,assigned.creativeActivityGroups?.[sport.id])).toBe("동아리활동");
    expect(assigned.cells).toEqual(doc.cells);
    expect(sportsHoursByGrade(c,assigned)[0].hours).toBe(0);
    const flagged=withSportsClubActivity(assigned,sport.id,true);
    expect(sportsHoursByGrade(c,flagged)[0]).toEqual({grade:1,hours:17,semesters:[17,0]});
    expect(sportsHoursByGrade(c,withCreativeActivityGroup(flagged,sport.id,"진로활동"))[0].hours).toBe(0);
  });
  it("starts a fresh cohort with an unselected catalog while preserving imported hours",()=>{
    const fresh=initializeCohortSelection({...context,hours:[]},plan);
    expect(new Set(fresh.excludedSubjectIds)).toEqual(new Set(context.subjects.map(subject=>subject.id)));
    const imported=initializeCohortSelection(context,plan);
    expect(imported.excludedSubjectIds).toEqual([]);
    expect(imported.cells).toEqual(initializeDesign(context,plan).cells);
  });
  it("does not auto-select a newly registered subject in an existing cohort",()=>{
    const source=initializeDesign(context,plan);
    const added={...context.subjects[0],id:"d1500000-0000-4000-8000-000000009998",name:"새 학교 과목"};
    const expanded={...context,subjects:[...context.subjects,added]};
    const loaded=initializeCohortSelection(expanded,plan,source);
    expect(loaded.excludedSubjectIds).toEqual([added.id]);
    for(const cell of source.cells)expect(loaded.cells).toContainEqual(cell);
    expect(source.excludedSubjectIds).toBeUndefined();
    expect(validateDocument(expanded,loaded)).toEqual([]);
  });
  it("keeps selections local to each cohort and retains nonzero imported new rows",()=>{
    const c={...context,hours:[]};
    const one=withSubjectExcluded(initializeCohortSelection(c,plan),c.subjects[0].id,false);
    const other=initializeCohortSelection(c,{...plan,id:"another",cohort_year:2028});
    expect(one.excludedSubjectIds).not.toContain(c.subjects[0].id);
    expect(other.excludedSubjectIds).toContain(c.subjects[0].id);
    const partial={...initializeDesign(context,plan),cells:[]};
    const imported=initializeCohortSelection(context,plan,partial);
    expect(imported.excludedSubjectIds).not.toContain(context.subjects[0].id);
    expect(evaluateCell(imported,getCell(imported,context.subjects[0].id,1,1)!).total).toBe(520);
  });
  it("drops stale zero-valued deleted subject cells without mutating the saved source",()=>{
    const original=initializeDesign(context,plan);
    const removedId="d1500000-0000-4000-8000-000000009999";
    const stale={subjectId:removedId,grade:1,semester:1,weekly:0,manual:0,adjustments:[]};
    const saved={...original,cells:[...original.cells,stale]};
    const reopened=initializeDesign(context,plan,saved);
    expect(saved.cells).toHaveLength(original.cells.length+1);
    expect(reopened.cells).toHaveLength(original.cells.length);
    expect(reopened.cells.some(cell=>cell.subjectId===removedId)).toBe(false);
    expect(validateDocument(context,reopened)).toEqual([]);
  });
  it("excludes an unused subject only in its cohort without deleting the shared source",()=>{
    const source=initializeDesign(context,plan);
    const empty=context.subjects[1];
    const cleared={...source,cells:source.cells.map(cell=>
      cell.subjectId===empty.id?{...cell,weekly:0,manual:0,adjustments:[]}:cell)};
    const changed=withSubjectExcluded(cleared,empty.id,true);
    expect(changed.excludedSubjectIds).toContain(empty.id);
    expect(source.excludedSubjectIds).toBeUndefined();
    expect(changed.cells).toHaveLength(source.cells.length);
    expect(context.subjects.some(subject=>subject.id===empty.id)).toBe(true);
    expect(validateDocument(context,changed)).toEqual([]);
    expect(initializeDesign(context,plan,changed).excludedSubjectIds).toContain(empty.id);
    expect(withSubjectExcluded(changed,empty.id,false).excludedSubjectIds).toEqual([]);
  });
  it("preserves nonempty orphaned rows and refuses to silently save them away",()=>{
    const source=initializeDesign(context,plan);
    const orphan={subjectId:"d1500000-0000-4000-8000-000000009999",grade:1,semester:1,
      weekly:3,manual:0,adjustments:[]};
    const reopened=initializeDesign(context,plan,{...source,cells:[...source.cells,orphan]});
    expect(reopened.cells).toContainEqual(orphan);
    expect(validateDocument(context,reopened)).toContain("등록되지 않은 과목: "+orphan.subjectId);
  });
  it("rejects duplicate student choices so a course cannot be deducted twice",()=>{
    const source=initializeDesign(context,plan);
    const choice={id:"one",name:"선택",grade:1,semester:1,
      subjectIds:context.subjects.map(s=>s.id),requiredCount:1};
    const doc={...source,choiceSets:[choice,{...choice,id:"two"}]};
    expect(validateDocument(context,doc)).toContain("같은 학기 과목을 여러 선택과목군에 중복 배정할 수 없습니다.");
  });
  it("refuses to exclude a subject with any instructional hours or linked choices",()=>{
    const subject=context.subjects[0];
    const source=initializeDesign(context,plan);
    const used=withWeeklyHours(source,subject.id,1,1,3);
    expect(canExcludeSubject(used,subject.id)).toBe(false);
    expect(()=>withSubjectExcluded(used,subject.id,true)).toThrow();
    const illegal={...used,excludedSubjectIds:[subject.id]};
    expect(validateDocument(context,illegal).length).toBeGreaterThan(0);
  });
  it("recalculates weekly 3 as 48 or 51 when weeks changes from 16 to 17",()=>{
    const id=context.subjects[0].id;
    const doc=withWeeklyHours(initializeDesign(context,plan),id,1,1,3);
    expect(evaluateCell(doc,getCell(doc,id,1,1)!).total).toBe(48);
    const next=withWeeks(doc,plan.cohort_year,{count:17,status:"confirmed"});
    expect(evaluateCell(next,getCell(next,id,1,1)!).total).toBe(51);
    expect(getCell(next,id,1,2)!.weekly).toBe(getCell(doc,id,1,2)!.weekly);
  });
  it("direct final-total edit creates adjustment and preserves it when weekly changes",()=>{
    const id=context.subjects[0].id;
    const doc=withWeeklyHours(initializeDesign(context,plan),id,1,1,3);
    const adjusted=withFinalHours(doc,id,1,1,50);
    expect(getCell(adjusted,id,1,1)?.weekly).toBe(3);
    expect(getCell(adjusted,id,1,1)?.manual).toBe(2);
    const edited=withWeeklyHours(adjusted,id,1,1,4);
    expect(getCell(edited,id,1,1)?.manual).toBe(2);
    expect(evaluateCell(edited,getCell(edited,id,1,1)!).total).toBe(66);
  });
  it("does not allow an invalid non-integer total to silently round",()=>{
    const id=context.subjects[0].id;
    const doc=withWeeklyHours(initializeDesign(context,plan),id,1,1,1.3);
    const cell=getCell(doc,id,1,1)!;
    expect(evaluateCell(doc,cell).total).toBeCloseTo(20.8);
    expect(evaluateCell(doc,cell).valid).toBe(false);
    expect(validateDocument(context,doc).length).toBeGreaterThan(0);
  });
  it("preserves existing adjustment categories across edits and two view projections",()=>{
    const id=context.subjects[0].id;
    const start=withWeeklyHours(initializeDesign(context,plan),id,1,1,3);
    const changed={...start,cells:start.cells.map((cell)=>
      cell.subjectId===id&&cell.grade===1&&cell.semester===1
        ? {...cell,adjustments:[{id:"free-semester",kind:"자유학기제 시수 조정",hours:-16}]}
        : cell)};
    expect(evaluateCell(changed,getCell(changed,id,1,1)!).total).toBe(32);
    const updated=withWeeklyHours(changed,id,1,1,4);
    expect(evaluateCell(updated,getCell(updated,id,1,1)!).total).toBe(48);
    expect(getCell(updated,id,1,1)!.adjustments[0].hours).toBe(-16);
  });
  it("uses the 2015 and 2022 national middle-school reference tables for their cohorts",()=>{
    expect(curriculumVersion(2024).verified).toBe(true);
    expect(curriculumVersion(2025).verified).toBe(true);
    expect(matchGroup("사회/역사/도덕")).toBe("사회");
    expect(matchGroup("동아리 활동")).toBe("창체");
    expect(matchGroup("학교자율시간")).toBeNull();
    const totals=nationalGroupTotals(context,initializeDesign(context,plan));
    expect(totals.find((x)=>x.key==="국어")?.hours).toBe(442);
    expect(totals.find((x)=>x.key==="창체")?.hours).toBe(306);
  });
});

describe("creative term totals remain independent of the week basis",()=>{
  const fixture=recoveryPreviewContext();
  const plan=fixture.plans[0];
  const regular=fixture.subjects[0];
  const creativeGroup={...fixture.groups[0],id:"creative-group",name:"창의적 체험활동"};
  const creative={...regular,id:"creative-activity",group_id:creativeGroup.id,name:"동아리 활동"};
  const context={...fixture,groups:[...fixture.groups,creativeGroup],subjects:[regular,creative],hours:[]};
  it("preserves legacy weekly values, named adjustments and other terms while course hours change",()=>{
    let doc=initializeDesign(context,plan);
    doc=withWeeklyHours(doc,regular.id,1,1,4);
    doc=withCell(doc,creative.id,1,1,cell=>({...cell,weekly:1,manual:2,adjustments:[{id:"a",kind:"학교 자체 조정",hours:2}]}));
    doc=withFinalHours(doc,creative.id,1,2,18);
    const original=JSON.stringify(doc);
    const changed=withTermWeeks(doc,plan.cohort_year,1,{count:17,status:"confirmed"},context);
    expect(evaluateCell(changed,getCell(changed,regular.id,1,1)!).total).toBe(68);
    expect(evaluateCell(changed,getCell(changed,creative.id,1,1)!).total).toBe(20);
    expect(getCell(changed,creative.id,1,1)!.weekly).toBe(1);
    expect(getCell(changed,creative.id,1,1)!.adjustments).toEqual(getCell(doc,creative.id,1,1)!.adjustments);
    expect(getCell(changed,creative.id,1,2)).toEqual(getCell(doc,creative.id,1,2));
    expect(designEntries(changed).find(x=>x.subject_id===creative.id&&x.grade===1&&x.semester===1)?.hours).toBe(20);
    expect(validateDocument(context,changed)).toEqual([]);
    expect(JSON.stringify(doc)).toBe(original);
    const restored=withTermWeeks(changed,plan.cohort_year,1,{count:16,status:"confirmed"},context);
    expect(restored.cells).toEqual(doc.cells);
  });
  it("keeps term overrides when the annual basis changes and leaves fixed inputs unchanged",()=>{
    let doc=initializeDesign(context,plan);
    doc=withWeeklyHours(doc,creative.id,1,1,1);
    doc=withWeeklyHours(doc,creative.id,1,2,2);
    doc=withFinalHours(doc,creative.id,1,2,35);
    doc=withTermWeeks(doc,plan.cohort_year,1,{count:16,status:"confirmed"},context);
    const changed=withWeeks(doc,plan.cohort_year,{count:17,status:"confirmed"},context);
    expect(getCell(changed,creative.id,1,1)).toEqual(getCell(doc,creative.id,1,1));
    expect(evaluateCell(changed,getCell(changed,creative.id,1,2)!).total).toBe(35);
    expect(evaluateCell(changed,getCell(changed,creative.id,1,1)!).total).toBe(16);
  });
});

it("reports the subject and term for a cell that cannot be saved",()=>{
  const context=recoveryPreviewContext();
  const plan={id:"validation-plan",cohort_year:2027,version:1,workspace_id:context.workspace.id,
    unit:"hours" as const,source:"",school_id:null,updated_at:""};
  const subject=context.subjects[0];
  const doc=withCell(initializeDesign(context,plan),subject.id,1,2,cell=>({...cell,weekly:101}));
  expect(validateDocument(context,doc)).toContain(`주당 시수 범위 오류: ${subject.name} · 1학년 2학기`);
  const badTotal=withCell(doc,subject.id,1,2,cell=>({...cell,weekly:0,manual:-1,adjustments:[]}));
  expect(validateDocument(context,badTotal)).toContain(`학기 합계는 0~2000 사이 정수여야 합니다: ${subject.name} · 1학년 2학기`);
});
