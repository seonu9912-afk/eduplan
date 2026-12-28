import { describe,expect,it } from "vitest";
import { curriculumPreviewContext, readCurriculumPreview } from "../../src/app/recovery-preview/curriculum-fixture";
import { changeCurriculumSheet, curriculumSheet, draftSubject, removeSubjects, termId } from "../../src/lib/curriculum-sheet";
import { buildCurriculumTableModel } from "../../src/lib/curriculum-engine";
import { evaluateCell, getCell } from "../../src/lib/curriculum-design";
import { pasteRectangle } from "../../src/lib/dynamic-table-clipboard";

const context=curriculumPreviewContext("중학교");
const plan=context.plans[0];
const doc=readCurriculumPreview(context,null).document;
const model=buildCurriculumTableModel({context,view:"cohort",cohort:plan.cohort_year,currentYear:plan.cohort_year,
  displayGrades:context.grades,plans:[plan],documents:{[plan.id]:doc},credits:false,paired:true,viewMode:"weekly"});
const table=curriculumSheet(model,doc,false,new Set());
const id=table.rows[0].id;
const column=table.columns.findIndex(c=>c.id===termId(model.columns[0]));
const edit=(values:string[])=>changeCurriculumSheet(doc,table,pasteRectangle(table,{row:0,column},[values]),model.columns,plan.id,"scenario");

describe("curriculum spreadsheet",()=>{
  it("matches each school area and preserves new group names",()=>{
    expect(draftSubject({id:"new",cells:{area:["교과"],group:"연구",subject:" 탐구 "}})).toEqual({name:"탐구",group:"연구"});
    expect(draftSubject({id:"new",cells:{area:["창의적 체험활동"],subject:"동아리활동"}}).group).toBe("창의적 체험활동");
    expect(()=>draftSubject({id:"new",cells:{area:["교과"],group:"자유학기 활동",subject:"탐구"}})).toThrow();
  });
  it("keeps semester IDs and preserves the precise total across formatting changes",()=>{
    const changed=edit(["50"]);
    const cell=getCell(changed,id,1,1)!;
    expect(evaluateCell(changed,cell).total).toBe(50);
    expect(edit(["64","4"]).inputBasis?.[id+"|1|1"]).toBe("weekly");
    expect(()=>edit(["55","101"])).toThrow();
  });
  it("retains totals despite rounded weekly hours and rejects conflicting pairs atomically",()=>{
    const range={top:0,bottom:0,left:column,right:column+1};
    const pastePair=(values:string[])=>changeCurriculumSheet(doc,table,pasteRectangle(table,{row:0,column},[values]),model.columns,plan.id,"scenario",range);
    const next=pastePair(["20","1.3"]);
    expect(evaluateCell(next,getCell(next,id,1,1)!).total).toBe(20);
    expect(()=>pastePair(["20","4"])).toThrow("16주");
  });
  it("does not overwrite an existing reference when pasting a different subject",()=>{
    const next=pasteRectangle(table,{row:0,column:2},[["신규"]]);
    expect(()=>changeCurriculumSheet(doc,table,next,model.columns,plan.id,"scenario")).toThrow();
  });
  it("removes only the cohort allocation and preserves previous versions",()=>{
    const before=edit(["50"]);
    const after=removeSubjects(before,[table.rows[0]]);
    expect(evaluateCell(before,getCell(before,id,1,1)!).total).toBe(50);
    expect(after.excludedSubjectIds).toContain(id);
    expect(evaluateCell(after,getCell(after,id,1,1)!).total).toBe(0);
    expect(after.cells.filter(c=>c.subjectId!==id)).toEqual(before.cells.filter(c=>c.subjectId!==id));
    expect(()=>removeSubjects({...before,choiceSets:[{id:"choice",name:"선택",grade:1,semester:1,subjectIds:[id,table.rows[1].id],requiredCount:1}]},[table.rows[0]])).toThrow();
  });
});
