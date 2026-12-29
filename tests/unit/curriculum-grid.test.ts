import { describe,it,expect } from "vitest";
import { curriculumPreviewContext, readCurriculumPreview } from "../../src/app/recovery-preview/curriculum-fixture";
import { buildCurriculumTableModel } from "../../src/lib/curriculum-engine";
import { curriculumSheet, removeSubjects } from "../../src/lib/curriculum-sheet";
import { evaluateCell, getCell, withFreeSemesters, withTermWeeks, weekRule, type CurriculumDocument } from "../../src/lib/curriculum-design";
import { bodyMerges, mergeLayout, changeGridColumns, curriculumGrid, editGrid, orderGridRows, sortGrid, withLayout, workbookData } from "../../src/lib/curriculum-grid";
import { curriculumLayoutSchema, remapLayout, restoreColumns } from "../../src/lib/curriculum-layout";
import { staffingReport } from "../../src/lib/staffing";

const context=curriculumPreviewContext("중학교");
const plan=context.plans[0];
const initial=readCurriculumPreview(context,null).document;
const modelFor=(doc:CurriculumDocument)=>buildCurriculumTableModel({context,view:"cohort",cohort:plan.cohort_year,
  currentYear:plan.cohort_year,displayGrades:context.grades,plans:[plan],documents:{[plan.id]:doc},credits:false,paired:true,viewMode:"weekly"});
function open(doc=initial){
  const model=modelFor(doc);
  return curriculumGrid({doc,model,table:curriculumSheet(model,doc,false,new Set()),planId:plan.id,mode:"scenario"},[]);
}
const first=open();
const ids=first.columns.map(c=>c.id);
const rows=first.rows.map(r=>r.id);
const total=ids.indexOf("1:1:total"),weekly=ids.indexOf("1:1:weekly");
const input=(col:number,v:string|number,row=1)=>({col,row,write:true,value:{v}});
const hours=(doc:CurriculumDocument)=>evaluateCell(doc,getCell(doc,rows[0],1,1)!).total;
const weeks17=(doc:CurriculumDocument)=>withTermWeeks(doc,plan.cohort_year,1,{...weekRule(doc,1,1),count:17},context);

describe("managed curriculum workbook",()=>{
  it("round trips grouped colors and aliases without changing the subject or academic term",()=>{
    const recolor=editGrid(first,[{...input(total,"배정 시수",0),style:{bg:{rgb:"#BEE5D2"},bl:1}},
      {row:-1,col:total,write:false,style:{bg:{rgb:"#F8C063"}}}]);
    const reopened=open(JSON.parse(JSON.stringify(recolor)));
    const sheet=workbookData(reopened).sheets!.plan!;
    expect(sheet.cellData![0][total].s).toMatchObject({bg:{rgb:"#F8C063"}});
    expect(sheet.cellData![1][total]).toMatchObject({v:"배정 시수",s:{bg:{rgb:"#BEE5D2"}}});
    expect(sheet.cellData![1][weekly].s).toMatchObject({bg:{rgb:"#E5E7EB"}});
    expect(recolor.cells).toEqual(initial.cells);
  });
  it("sums merged hours only for display and restores the two individual records",()=>{
    const doc=editGrid(first,[input(total,48),input(total,16,2)]);
    const range={startRow:2,endRow:3,startColumn:total,endColumn:total};
    const merged=open(mergeLayout(open(doc),[range]));
    expect(bodyMerges(merged)).toEqual([range]);
    expect(merged.values[1][total]).toBe(64);
    expect(()=>editGrid(merged,[input(total,20)])).toThrow("병합을 해제");
    const restored=open(mergeLayout(merged,[]));
    expect(restored.source.doc.cells).toEqual(doc.cells);
    expect(restored.values[1][total]).toBe(48);
    expect(restored.values[2][total]).toBe(16);
    expect(()=>mergeLayout(merged,[{...range,startRow:0}])).toThrow("머리글");
  });
  it("protects each term pair, allows deleting either column and restores it after a round trip",()=>{
    for(const id of [total,weekly]){
      const d=changeGridColumns(first,ids.filter((_,i)=>i!==id));
      const grid=open(JSON.parse(JSON.stringify(d)));
      expect(grid.columns.some(c=>c.id===ids[id])).toBe(false);
      expect(grid.source.doc.cells).toEqual(initial.cells);
      const restored=withLayout(d,restoreColumns(grid.layout,[]));
      expect(open(restored).columns.map(c=>c.id)).toEqual(ids);
      expect(()=>changeGridColumns(grid,ids.filter((_,i)=>i!==total&&i!==weekly))).toThrow("한 열");
    }
    expect(()=>changeGridColumns(first,ids.filter(id=>id!=="subject"))).toThrow("기본 열");
    expect(()=>changeGridColumns(first,ids.filter((_,i)=>i!==total&&i!==weekly))).toThrow("한 열");
    expect(curriculumLayoutSchema.safeParse({...first.layout,removed:["1:1:total","1:1:weekly"]}).success).toBe(false);
  });
  it("keeps the explicit input basis even when the displayed value is unchanged",()=>{
    const fixed=editGrid(first,[input(total,48)]);
    expect(hours(weeks17(fixed))).toBe(48);
    const changed=editGrid(open(fixed),[input(weekly,3)]);
    expect(hours(weeks17(changed))).toBe(51);
    expect(hours(weeks17(editGrid(open(changed),[input(total,48)])))).toBe(48);
    const c={...context,year:{...context.year!,year:plan.cohort_year},operations:{...context.operations!,staff:[],designs:{[plan.id]:fixed}}};
    const details=staffingReport(c,1).details;
    expect(details.some(d=>d.source.includes("미정"))).toBe(true);
    c.operations.designs[plan.id]=changed;
    expect(staffingReport(c,1).details.some(d=>d.source==="교육과정 주당 입력"&&d.weekly===3)).toBe(true);
  });
  it("preserves conflicting paste inputs as editable pending cells without committing partial valid edits",()=>{
    const old=JSON.stringify(initial);
    // Conflicting pair on row 2 (50 vs 4 at 16w) must NOT commit row 1 (50, 3.1) either!
    const conflicted=editGrid(first,[input(total,50),input(weekly,3.1),input(total,50,2),input(weekly,4,2)]);
    expect(conflicted.cells).toEqual(initial.cells);
    expect(conflicted.sheet?.draftIssues?.some((i)=>i.message.includes("16주"))).toBe(true);
    expect(conflicted.sheet?.pendingCells?.[rows[1]]).toBeTruthy();
    // Editing subject name on a registered row updates subjectMeta while preserving subjectId
    const renamed=editGrid(first,[input(2,"화법과 작문")]);
    expect(renamed.subjectMeta?.[rows[0]]?.name).toBe("화법과 작문");
    expect(renamed.cells.some((c)=>c.subjectId===rows[0])).toBe(true);
    // Formula strings are still refused
    expect(()=>editGrid(first,[{col:total,row:1,write:true,value:{f:"=10+2"}}])).toThrow("수식");
    expect(JSON.stringify(initial)).toEqual(old);
    const next=editGrid(first,[input(total,50),input(weekly,3.1)]);
    expect(hours(next)).toBe(50);
    expect(hours(weeks17(next))).toBe(50);
    expect(open(next).values[1][weekly]).toBe(3.1);
  });
  it("supports normal vs sum merge modes, B:C horizontal merge, and edit locking only on summed cells",()=>{
    const doc=editGrid(first,[input(total,34,1),input(total,68,2),input(total,34,3)]);
    const range={startRow:2,endRow:4,startColumn:total,endColumn:total};
    const normalMerged=open(mergeLayout(open(doc),[{...range,mode:"normal"}]));
    expect(normalMerged.values[1][total]).toBe(34);
    const sumMerged=open(mergeLayout(open(doc),[{...range,mode:"sum"}]));
    expect(sumMerged.values[1][total]).toBe(136);
    expect(()=>editGrid(sumMerged,[input(total,20,1)])).toThrow("병합을 해제");
    const restored=open(mergeLayout(sumMerged,[]));
    expect(restored.values[1][total]).toBe(34);
    expect(restored.values[2][total]).toBe(68);
    expect(restored.values[3][total]).toBe(34);
    // B:C horizontal merge on same row is allowed
    const bcRange={startRow:2,endRow:2,startColumn:1,endColumn:2};
    const bcMerged=open(mergeLayout(open(doc),[{...bcRange,mode:"normal"}]));
    expect(bodyMerges(bcMerged)).toEqual([bcRange]);
  });
  it("maps custom data and formatting by ID through column reorder, sort, removal and restore",()=>{
    const doc=changeGridColumns(first,[...ids.slice(0,3),null,...ids.slice(3)]);
    const edited=editGrid(open(doc),[input(3,"학교 메모",0),{...input(3,"자료"),style:{bl:1,bg:{rgb:"#FFDD22"}}},input(weekly+1,4)]);
    const sorted=sortGrid(open(edited),{1:3,2:1,3:2});
    const grid=open(JSON.parse(JSON.stringify(sorted)));
    expect(grid.values[2][3]).toBe("자료");
    expect(grid.values[2][total+1]).toBe(64);
    expect(grid.values[0][3]).toBe("학교 메모");
    const moved=changeGridColumns(grid,[grid.columns[3].id,...ids]);
    expect(open(moved).values[2][0]).toBe("자료");
    expect(workbookData(open(moved)).sheets?.plan.cellData?.[3][0].s).toMatchObject({bl:1,bg:{rgb:"#FFDD22"}});
    expect(remapLayout(grid.layout,id=>id===rows[0]?rows[2]:id)?.extras[0].cells[rows[2]]).toBe("자료");
    const removed=removeSubjects(moved,[first.rows[0]]);
    expect(removed.sheet?.layout?.extras[0].cells).toEqual({});
    expect(edited.sheet?.layout?.extras[0].cells[rows[0]]).toBe("자료");
  });
  it("protects the free-semester pair independently and keeps the normal total",()=>{
    const free=open(withFreeSemesters(initial,["1:1"]));
    const keys=free.columns.map(c=>c.id);
    const hidden=changeGridColumns(free,keys.filter(id=>id!=="1:1:freeTotal"&&id!=="1:1:weekly"));
    const view=open(hidden);
    expect(view.layout.removed).toHaveLength(2);
    const visible=view.columns.map(c=>c.id);
    const next=editGrid(view,[input(visible.indexOf("1:1:total"),48),input(visible.indexOf("1:1:freeWeekly"),2)]);
    expect(hours(next)).toBe(32);
    expect(open(next).values[1][visible.indexOf("1:1:total")]).toBe(48);
    expect(()=>changeGridColumns(view,visible.filter(id=>id!=="1:1:freeWeekly"))).toThrow("한 열");
    expect(()=>changeGridColumns(view,visible.filter(id=>id!=="1:1:freeAdjustment"))).toThrow("기본 열");
  });
  it("inserts new identities, supports pasting new row values and flags conflicts without losing draft text",()=>{
    const inserted=orderGridRows(first,[null,...rows]);
    const next=open(inserted);
    expect(next.rows[1].id).toBe(rows[0]);
    const data=editGrid(next,[input(0,"교과"),input(1,"국어"),input(2,"독서"),input(weekly,3)]);
    expect(data.sheet?.drafts[0].cells).toMatchObject({subject:"독서","1:1:weekly":3});
    expect(open(data).values[1][total]).toBe(48);
    const fixed=editGrid(open(data),[input(total,50)]);
    expect(open(fixed).values[1][weekly]).toBe(3.1);
    expect(fixed.sheet?.drafts[0].cells[ids[weekly]]).toBeUndefined();
    const badDraft=editGrid(open(fixed),[input(total,50),input(weekly,4)]);
    expect(badDraft.sheet?.draftIssues?.some((i)=>i.message.includes("16주"))).toBe(true);
    expect(badDraft.sheet?.drafts[0].cells[ids[total]]).toBe(50);
    expect(badDraft.sheet?.drafts[0].cells[ids[weekly]]).toBe(4);
    expect(()=>orderGridRows(first,[rows[0],...rows])).toThrow();
  });
  it("never duplicates consumed spare row IDs or drops their cell formats on subsequent edits",()=>{
    const spare=["11111111-1111-4111-8111-111111111111","22222222-2222-4222-8222-222222222222"];
    const openWithSpare=(doc:CurriculumDocument)=>{
      const m=modelFor(doc);
      return curriculumGrid({doc,model:m,table:curriculumSheet(m,doc,false,new Set()),planId:plan.id,mode:"scenario"},spare);
    };
    const emptyDoc:CurriculumDocument={...initial,cells:[],excludedSubjectIds:context.subjects.map(s=>s.id)};
    const g0=openWithSpare(emptyDoc);
    const d1=editGrid(g0,[{...input(total,80,1),style:{bl:1}},{...input(weekly,5,1),style:{bl:1}}]);
    expect(d1.sheet?.layout?.formats).toHaveLength(2);
    const g1=openWithSpare(d1);
    // Consumed spare[0] must appear only once in g1.rows
    expect(g1.rows.filter(r=>r.id===spare[0])).toHaveLength(1);
    const d2=editGrid(g1,[input(total,64,1),input(weekly,4,1)]);
    expect(d2.sheet?.layout?.formats).toHaveLength(2);
  });
});
