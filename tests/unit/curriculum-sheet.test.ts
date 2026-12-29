import { describe,expect,it } from "vitest";
import { curriculumPreviewContext, readCurriculumPreview } from "../../src/app/recovery-preview/curriculum-fixture";
import { createCurriculumPreviewStore } from "../../src/app/recovery-preview/curriculum-store";
import { changeCurriculumSheet, curriculumSheet, draftSubject, extractCompletedDrafts, remapDocumentIds, removeSubjects, termId } from "../../src/lib/curriculum-sheet";
import { analyzeCurriculumValidation, buildCurriculumTableModel } from "../../src/lib/curriculum-engine";
import { evaluateCell, getCell, type CurriculumDocument } from "../../src/lib/curriculum-design";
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
  it("matches each school area and preserves user-typed group names without copying A into B",()=>{
    expect(draftSubject({id:"new",cells:{area:["교과"],group:"연구",subject:" 탐구 "}})).toMatchObject({area:"subject",name:"탐구",group:"연구"});
    expect(draftSubject({id:"new",cells:{area:["창의적 체험활동"],group:"동아리활동",subject:"학교스포츠클럽"}})).toMatchObject({
      area:"creative",group:"동아리활동",name:"학교스포츠클럽",
    });
    // Missing group without B:C merge is incomplete; with B:C merge single label is accepted
    expect(()=>draftSubject({id:"new",cells:{area:["창의적 체험활동"],subject:"동아리활동"}})).toThrow();
    expect(draftSubject({id:"new",cells:{area:["창의적 체험활동"],group:"동아리활동",subject:""}},undefined,{
      order:["new"],drafts:[],presentation:{merges:[{columnId:"group",columnIds:["group","subject"],rowIds:["new"],mode:"normal"}],styles:[]},
    })).toMatchObject({
      area:"creative",group:"동아리활동",name:"동아리활동",singleMergedLabel:true,
    });
    // Explicit area wins even if group text resembles another area
    expect(draftSubject({id:"new",cells:{area:["교과"],group:"자유학기 활동",subject:"탐구"}})).toMatchObject({
      area:"subject",group:"자유학기 활동",name:"탐구",
    });
  });

  it("keeps semester IDs, preserves precise totals, and holds invalid/conflicting edits as editable pending cells",()=>{
    const changed=edit(["50"]);
    const cell=getCell(changed,id,1,1)!;
    expect(evaluateCell(changed,cell).total).toBe(50);
    expect(edit(["64","4"]).inputBasis?.[id+"|1|1"]).toBe("weekly");
    const outOfRange=edit(["55","101"]);
    expect(outOfRange.cells).toEqual(doc.cells);
    expect(outOfRange.sheet?.draftIssues?.length).toBeGreaterThan(0);
    expect(outOfRange.sheet?.pendingCells?.[id]).toBeTruthy();
  });

  it("accepts rounded display pairs (21 / 1.3 at 16w) and holds conflicting pairs (32 / 6) without committing",()=>{
    const range={top:0,bottom:0,left:column,right:column+1};
    const pastePair=(values:string[])=>changeCurriculumSheet(doc,table,pasteRectangle(table,{row:0,column},[values]),model.columns,plan.id,"scenario",range);
    const next=pastePair(["21","1.3"]);
    expect(evaluateCell(next,getCell(next,id,1,1)!).total).toBe(21);
    expect(next.sheet?.draftIssues).toBeUndefined();
    const conflict=pastePair(["32","6"]);
    expect(conflict.cells).toEqual(doc.cells);
    expect(conflict.sheet?.draftIssues?.some(issue=>issue.message.includes("16주"))).toBe(true);
    expect(conflict.sheet?.pendingCells?.[id]).toMatchObject({"1:1:total":32,"1:1:weekly":6});
  });

  it("holds entire multi-row paste in pendingCells on conflict and commits cleanly on corrected paste or single-cell fix",()=>{
    const range={top:0,bottom:1,left:column,right:column+1};
    const row1Id=table.rows[1].id;
    const step1Table=pasteRectangle(table,{row:0,column},[["80","5"],["32","6"]]);
    const step1Doc=changeCurriculumSheet(doc,table,step1Table,model.columns,plan.id,"scenario",range);
    // Valid row 0 (80/5) must NOT silently commit while row 1 (32/6) conflicts
    expect(getCell(step1Doc,id,1,1)?.weekly).toBe(getCell(doc,id,1,1)?.weekly);
    expect(step1Doc.sheet?.pendingCells?.[id]).toMatchObject({"1:1:total":80,"1:1:weekly":5});
    expect(step1Doc.sheet?.pendingCells?.[row1Id]).toMatchObject({"1:1:total":32,"1:1:weekly":6});
    expect(step1Doc.sheet?.draftIssues?.some(i=>i.rowId===row1Id)).toBe(true);

    // Rebuild model/table after step 1 (exactly as UI does)
    const m1=buildCurriculumTableModel({context,view:"cohort",cohort:plan.cohort_year,currentYear:plan.cohort_year,
      displayGrades:context.grades,plans:[plan],documents:{[plan.id]:step1Doc},credits:false,paired:true,viewMode:"weekly"});
    const t1=curriculumSheet(m1,step1Doc,false,new Set());

    // Path A: re-paste corrected 2x2 block ("80\t5\n32\t2")
    const step2AResult=changeCurriculumSheet(
      step1Doc,t1,pasteRectangle(t1,{row:0,column},[["80","5"],["32","2"]]),model.columns,plan.id,"scenario",range,
    );
    expect(getCell(step2AResult,id,1,1)?.weekly).toBe(5);
    expect(getCell(step2AResult,row1Id,1,1)?.weekly).toBe(2);
    expect(step2AResult.sheet?.pendingCells).toBeUndefined();
    expect(step2AResult.sheet?.draftIssues).toBeUndefined();

    // Path B: fix ONLY the conflicting cell (row 1 weekly: 6 -> 2)
    const step2BResult=changeCurriculumSheet(
      step1Doc,t1,pasteRectangle(t1,{row:1,column:column+1},[["2"]]),model.columns,plan.id,"scenario",
      {top:1,bottom:1,left:column+1,right:column+1},
    );
    expect(getCell(step2BResult,id,1,1)?.weekly).toBe(5);
    expect(getCell(step2BResult,row1Id,1,1)?.weekly).toBe(2);
    expect(step2BResult.sheet?.pendingCells).toBeUndefined();
    expect(step2BResult.sheet?.draftIssues).toBeUndefined();
  });

  it("allows editing A/B/C on registered rows via subjectMeta while preserving subjectId",()=>{
    const next=pasteRectangle(table,{row:0,column:2},[["신규 과목명"]]);
    const updated=changeCurriculumSheet(doc,table,next,model.columns,plan.id,"scenario");
    expect(updated.subjectMeta?.[id]?.name).toBe("신규 과목명");
    expect(updated.cells.some(c=>c.subjectId===id)).toBe(true);
  });

  it("reproduces empty middle-school creative paste (동아리활동 + 학교스포츠클럽), counts 306 once, and persists atomically",async()=>{
    const mem=new Map<string,string>();
    const store=createCurriculumPreviewStore("중학교",{
      getItem:k=>mem.get(k)??null,
      setItem:(k,v)=>mem.set(k,v),
    });
    store.refresh();
    const ctx=store.getSnapshot()!;
    const emptyPlan=ctx.plans[0];
    const emptyDoc:CurriculumDocument={
      format:"eduplan-curriculum-v2",
      cohortYear:emptyPlan.cohort_year,
      weeks:{[String(emptyPlan.cohort_year)]:{count:16,status:"confirmed"}},
      cells:[],
      excludedSubjectIds:ctx.subjects.map(s=>s.id),
    };
    const m0=buildCurriculumTableModel({context:ctx,view:"cohort",cohort:emptyPlan.cohort_year,currentYear:emptyPlan.cohort_year,
      displayGrades:ctx.grades,plans:[emptyPlan],documents:{[emptyPlan.id]:emptyDoc},credits:false,paired:true,viewMode:"weekly"});
    const t0=curriculumSheet(m0,emptyDoc,false,new Set());
    const colIdx=t0.columns.findIndex(c=>c.id==="1:1:total");
    const draftRowsTable:import("../../src/lib/dynamic-table").DynamicTable={
      ...t0,
      rows:[
        {id:"draft-club",cells:{area:["창의적 체험활동"],group:"동아리활동",subject:"동아리활동","1:1:total":21,"1:1:weekly":1.3}},
        {id:"draft-sports",cells:{area:["창의적 체험활동"],group:"동아리활동",subject:"학교스포츠클럽","1:1:total":13}},
        {id:"draft-custom",cells:{area:["교과"],group:"인공지능탐구군",subject:"AI 기초","1:1:total":34}},
      ],
    };
    const editedDoc=changeCurriculumSheet(emptyDoc,t0,draftRowsTable,m0.columns,emptyPlan.id,"scenario");
    expect(editedDoc.sheet?.draftIssues).toBeUndefined();
    expect(editedDoc.sheet?.drafts).toHaveLength(3);

    // Completed drafts immediately participate in sections, creative 306 standard (counted ONCE), and custom group "미확인"
    const m1=buildCurriculumTableModel({context:ctx,view:"cohort",cohort:emptyPlan.cohort_year,currentYear:emptyPlan.cohort_year,
      displayGrades:ctx.grades,plans:[emptyPlan],documents:{[emptyPlan.id]:editedDoc},credits:false,paired:true,viewMode:"weekly"});
    const creativeSection=m1.sections.find(s=>s.area==="creative")!;
    const creativeRows=creativeSection.groups.flatMap(g=>g.rows);
    expect(creativeRows.map(r=>r.subject.name)).toEqual(["동아리활동","학교스포츠클럽"]);
    expect(creativeRows.every(r=>r.groupName==="동아리활동")).toBe(true);
    expect(creativeSection.subtotal.standardHours).toBe(306);
    expect(creativeSection.groups.every(g=>g.standardHours===null)).toBe(true);

    const t1=curriculumSheet(m1,editedDoc,false,new Set());
    expect(t1.rows.find(r=>r.id==="draft-custom")?.cells.standard).toBe("미확인");
    expect(t1.rows.find(r=>r.id==="draft-club")?.cells.standard).toBe("306");
    expect(t1.rows.find(r=>r.id==="draft-sports")?.cells.standard).toBe("");
    expect(t1.columns[colIdx].id).toBe("1:1:total");

    // Validation flags custom group as non-blocking review (NOT blocking error)
    const val=analyzeCurriculumValidation(ctx,editedDoc,false);
    expect(val.errors).toHaveLength(0);
    expect(val.reviews.some(r=>r.message.includes("인공지능탐구군"))).toBe(true);

    // Extract drafts and save atomically through preview store, then reload
    const promotions=extractCompletedDrafts(editedDoc,m1,ctx);
    expect(promotions).toHaveLength(3);
    const { applyWorksheetEdits } = await import("../../src/lib/curriculum-worksheet-input");
    const extraCells=promotions.flatMap(p=>
      ctx.grades.flatMap(grade=>
        [1,2].map(semester=>({subjectId:p.tempId,grade,semester,weekly:0,manual:0,adjustments:[]}))
      )
    );
    let docForSave:CurriculumDocument={
      ...editedDoc,
      cells:[...editedDoc.cells,...extraCells],
      subjectMeta:{
        ...(editedDoc.subjectMeta??{}),
        ...Object.fromEntries(promotions.map(p=>[p.tempId,{area:p.area,group:p.group,name:p.name}])),
      },
    };
    const allEdits=promotions.flatMap(p=>p.edits);
    if(allEdits.length>0){
      const applied=applyWorksheetEdits(docForSave,emptyPlan.id,"scenario",allEdits);
      expect(applied).not.toBeNull();
      if(applied)docForSave=applied;
    }
    const loaded=await store.actions.load({planId:emptyPlan.id});
    expect(loaded.ok).toBe(true);
    const saved=await store.actions.save({
      planId:emptyPlan.id,
      expectedPlanVersion:loaded.ok?loaded.data.planVersion:1,
      expectedDocVersion:loaded.ok?loaded.data.documentVersion:0,
      document:docForSave,
      newEntries:promotions.map(p=>({tempId:p.tempId,area:p.area,group:p.group,name:p.name})),
    });
    expect(saved.ok?"":saved.error).toBe("");
    expect(saved.ok).toBe(true);
    if(saved.ok){
      const remapped=remapDocumentIds(docForSave,saved.data.idMap??{});
      expect(remapped.sheet?.drafts).toHaveLength(0);
      const reloaded=await store.actions.load({planId:emptyPlan.id});
      expect(reloaded.ok).toBe(true);
      if(reloaded.ok&&reloaded.data.document){
        const reloadedDoc=reloaded.data.document;
        expect(reloadedDoc.sheet?.drafts??[]).toHaveLength(0);
        const ids=Object.values(saved.data.idMap??{});
        expect(ids).toHaveLength(3);
        const realClubId=saved.data.idMap!["draft-club"];
        const realSportsId=saved.data.idMap!["draft-sports"];
        expect(reloadedDoc.subjectMeta?.[realSportsId]).toMatchObject({
          area:"creative",group:"동아리활동",name:"학교스포츠클럽",
        });
        expect(evaluateCell(reloadedDoc,getCell(reloadedDoc,realClubId,1,1)!).total).toBe(21);
        expect(evaluateCell(reloadedDoc,getCell(reloadedDoc,realSportsId,1,1)!).total).toBe(13);
      }
    }
  });

  it("removes only the cohort allocation and preserves previous versions",()=>{
    const before=edit(["50"]);
    const after=removeSubjects(before,[table.rows[0]]);
    expect(evaluateCell(before,getCell(before,id,1,1)!).total).toBe(50);
    expect(after.excludedSubjectIds).toContain(id);
    expect(evaluateCell(after,getCell(after,id,1,1)!).total).toBe(0);
    expect(after.cells.filter(c=>c.subjectId!==id)).toEqual(before.cells.filter(c=>c.subjectId!==id));
    expect(()=>removeSubjects({...before,choiceSets:[{id:"choice",name:"선택",grade:1,semester:1,subjectIds:[id,table.rows[1].id],requiredCount:1}]},[table.rows[0]])).toThrow();
    const unlinked=removeSubjects({...before,choiceSets:[{id:"choice",name:"선택",grade:1,semester:1,subjectIds:[id,table.rows[1].id],requiredCount:1}]},[table.rows[0]],{unlinkChoiceSets:true});
    expect(unlinked.excludedSubjectIds).toContain(id);
    expect(unlinked.choiceSets).toHaveLength(0);
  });
});
