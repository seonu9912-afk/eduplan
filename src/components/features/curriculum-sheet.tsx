"use client";

import { useMemo, useState } from "react";
import { ReaderViewSegment } from "./reader-controls";
import { CurriculumExcel } from "./curriculum-excel";
import { Combine, Split } from "lucide-react";
import type { Rectangle } from "@/lib/dynamic-table-clipboard";
import { DynamicTableEditor } from "@/components/ui/dynamic-table";
import { Button } from "@/components/ui/button";
import { confirmDialog } from "@/components/ui/feedback-dialog";
import type { Context, Row } from "@/lib/models";
import { type DynamicTable, type TableRow } from "@/lib/dynamic-table";
import { remapLayout } from "@/lib/curriculum-layout";
import { weekRule, withTermWeeks, initializeCohortSelection, withSubjectExcluded, displayCurriculumHours as fmt, type CurriculumDocument } from "@/lib/curriculum-design";
import { buildWorksheetColumns, type CurriculumTableModel } from "@/lib/curriculum-engine";
import { changeCurriculumSheet, curriculumSheet, draftSubject, hourEdits, identities, isFilled, removeSubjects, summaryIds, termId } from "@/lib/curriculum-sheet";
import { applyWorksheetEdits } from "@/lib/curriculum-worksheet-input";
import { WeekCountInput } from "./curriculum-enhanced-controls";
import type { CurriculumCatalogActions } from "./curriculum-simple-v5";

type Props={
  editor:{view:"classic"|"excel";setView:(view:"classic"|"excel")=>void;
    ribbon:(action:import("@/lib/sheet-engine/curriculum").RibbonAction)=>void;canClose:boolean};
  context:Context;model:CurriculumTableModel;plan:Row<"curriculum_plans">;doc:CurriculumDocument;
  mode:"scenario"|"paired"|"direct";credits:boolean;editable:boolean;
  onChange:(update:(doc:CurriculumDocument)=>CurriculumDocument,continuing?:boolean)=>void;
  history:{undo:boolean;redo:boolean;move:(undo:boolean)=>void};
  onCreated:(items:Pick<Context,"groups"|"subjects">)=>void;
  catalog:CurriculumCatalogActions;refresh:()=>void;
  focusTarget?:{subjectId:string;colId?:string;seq:number}|null;
  onAdjust:(target:{trigger:HTMLButtonElement;planId:string;subjectId:string;grade:number;semester:number})=>void;
  onError:(message:string)=>void;
};

const label = {total:"최종 시수",weekly:"주당 시수",freeTotal:"자유학기 총시수",freeWeekly:"자유학기 주당 시수",freeAdjustment:"자유학기 조정 시수",year:"연간 시수"};
const stop=(e:React.SyntheticEvent)=>e.stopPropagation();

export function CurriculumSheet({context:c,model,plan,doc,credits,mode,editable,history,onChange,catalog,refresh,onCreated,focusTarget,onAdjust,onError,editor}:Props){
  const view=editor.view;
  const [collapsed,setCollapsed]=useState(new Set<string>());
  const [pending,setPending]=useState(false);
  const table=useMemo(()=>{
    const built=curriculumSheet(model,doc,credits,view==="classic"?collapsed:new Set());
    const groupChoices=[...new Set(c.groups.map(item=>item.name))];
    const subjectChoices=[...new Set(c.subjects.map(item=>item.name))];
    return {
      ...built,
      columns:built.columns.map(col=>col.id==="group"||col.id==="subject"
        ? {...col,options:{...col.options,allowCustom:true,choices:col.id==="group"?groupChoices:subjectChoices}}
        : col),
    };
  },[model,doc,credits,view,collapsed,c.groups,c.subjects]);
  const terms=new Map(model.columns.map(col=>[termId(col),col]));
  const subjects=new Map(model.allRows.map(row=>[row.subject.id,row]));
  const groups=new Map(model.sections.flatMap(section=>section.groups.map(group=>[group.groupId,group] as const)));
  const drafts=(doc.sheet?.drafts??[]).filter(isFilled);
  const editing=editable&&!pending;
  const initial=identities.length+(model.showReference?summaryIds.length:0);
  const grades=[...new Set(model.columns.map(col=>col.grade))];
  const total=model.grandTotal;
  const printRows=model.sections.flatMap(section=>section.groups.flatMap(g=>g.rows));
  const reordered=!collapsed.size&&table.rows.filter(r=>subjects.has(r.id)).some((r,i)=>r.id!==printRows[i]?.subject.id);
  const prefix=(row:TableRow,id:string)=>{
    const col=terms.get(id);
    return col?[row.cells.subject||"새 과목",col.grade+"학년",col.semester+"학기",credits?"학점":label[col.field]].join(" "):undefined;
  };
  function update(next:DynamicTable,continuing?:boolean,written?:Rectangle){
    if(!editing)return;
    if(collapsed.size)throw Error("교과군 시수 병합을 해제한 뒤 편집하세요.");
    const nextDoc=changeCurriculumSheet(doc,table,next,model.columns,plan.id,mode,written);
    onChange(()=>nextDoc,continuing);
  }
  async function remove(rows:TableRow[]){
    try{
      const filled=rows.filter(isFilled);
      if(filled.length&&!await confirmDialog({
        title:filled.length+"개 과목을 편성에서 삭제할까요?",
        description:filled.map(r=>r.cells.subject||"입력 중인 과목").join(", ")+"의 "+c.grades.length+"개년 시수와 조정 설정이 작성본에서 삭제됩니다. 학교 과목과 공개본은 유지되며 실행 취소로 복원할 수 있습니다.",
        confirmLabel:"행 삭제",tone:"destructive",
      }))return;
      const next=removeSubjects(doc,rows);
      onChange(()=>next);
    }catch(error){onError(error instanceof Error?error.message:"과목 설정을 확인하세요.");}
  }

  // Resolve by (school, group, name). A row is never bound to a subject just
  // because it occupies the same index in a filtered or newly loaded view.
  async function applyRows(){
    if(pending||!editing||!drafts.length)return;
    setPending(true);
    const context={...c,subjects:[...c.subjects],groups:[...c.groups]};
    try{
      const incoming=drafts.map(row=>({...draftSubject(row),row}));
      const keys=new Set<string>();
      const columns=buildWorksheetColumns({grades:c.grades,view:"cohort",cohort:plan.cohort_year,currentYear:plan.cohort_year,plans:[plan],
        documents:{[plan.id]:doc},paired:!credits,middle:mode==="scenario",viewMode:"semester"});
      // Validate every pasted hour before making any school catalog request.
      const preview={...doc,cells:[...doc.cells,...drafts.flatMap(row=>c.grades.flatMap(grade=>[1,2].map(semester=>({
        subjectId:row.id,grade,semester,weekly:0,manual:0,adjustments:[],
      }))))]};
      if(!applyWorksheetEdits(preview,plan.id,mode,drafts.flatMap(row=>hourEdits(row,undefined,columns,row.id,doc))))throw Error("시수 입력값을 확인하세요.");
      for(const {name,group} of incoming){
        const key=JSON.stringify([group,name]);
        if(keys.has(key)||model.allRows.some(r=>r.groupName===group&&r.subject.name===name))
          throw Error(group+" · "+name+" 과목은 이미 편성표에 있습니다.");
        keys.add(key);
      }
      const links=new Map<string,string>();
      for(const {name,group,row} of incoming){
        let groupId=context.groups.find(g=>g.name===group)?.id;
        if(!groupId){
          const res=await catalog.addGroup(c.workspace.id,group);
          if(!res.ok)throw Error(res.error);
          groupId=res.data;
          context.groups.push({id:groupId,name:group,workspace_id:c.workspace.id,school_id:null});
        }
        let subjectId=context.subjects.find(s=>s.group_id===groupId&&s.name===name)?.id;
        if(!subjectId){
          const res=await catalog.addSubject({workspace_id:c.workspace.id,group_id:groupId,name});
          if(!res.ok)throw Error(res.error);
          subjectId=res.data;
          context.subjects.push({id:subjectId,group_id:groupId,name,workspace_id:c.workspace.id,school_id:null});
        }
        links.set(row.id,subjectId);
      }
      let next=initializeCohortSelection(context,plan,doc);
      for(const id of links.values())next=withSubjectExcluded(next,id,false);
      const edits=drafts.flatMap(row=>hourEdits(row,undefined,columns,links.get(row.id),doc));
      const applied=applyWorksheetEdits(next,plan.id,mode,edits);
      if(!applied)throw Error("시수 입력값을 확인하세요. 입력 행은 유지됩니다.");
      const idFor=(id:string)=>links.get(id)??id;
      const sheet=doc.sheet!;
      const presentation=sheet.presentation;
      onChange(()=>({...applied,sheet:{
        layout:remapLayout(sheet.layout,idFor),order:sheet.order.map(idFor),drafts:sheet.drafts.filter(r=>!links.has(r.id)),
        presentation:presentation&&{
          styles:presentation.styles.map(s=>({...s,rowId:idFor(s.rowId)})),
          merges:presentation.merges.map(m=>({...m,rowIds:m.rowIds.map(idFor)})),
        },
      }}));
    }catch(error){onError(error instanceof Error?error.message:"과목을 반영하지 못했습니다. 입력을 유지합니다.");}
    finally{
      const subjects=context.subjects.slice(c.subjects.length), groups=context.groups.slice(c.groups.length);
      if(subjects.length||groups.length){
        onCreated({subjects,groups});
        refresh();
      }
      setPending(false);
    }
  }

  function sumRow(title:string,summary:typeof total|NonNullable<typeof model.studentTotal>){
    return <tr key={title}><th scope="row" colSpan={3+(editing?1:0)}>{title}</th>
      {model.showReference&&[("standardHours" in summary?summary.standardHours:null),summary.normalTotal,summary.normalDiff,summary.freeTotal,summary.freeDiff]
        .map((n,i)=><td key={i}>{n==null?"—":fmt(n)}</td>)}
      {summary.columnTotals.map((n,i)=><td key={i}>{n==null?"—":fmt(n)}</td>)}</tr>;
  }

  return <section className="curriculum-sheet" aria-label="교육과정 통합 시수 편성표">
    {view==="classic"&&<ReaderViewSegment variant="page" label="편성표 편집 방식" value={view} disabled={pending}
      options={[{value:"excel",label:"엑셀"},{value:"classic",label:"기본 표"}] as const}
      onChange={next=>{
        editor.setView(next);setCollapsed(new Set());
      }}/>}
    {drafts.length>0&&editable&&<div className="heading-actions">
      <span className="muted-small">새 행은 반영 후 합계와 교육과정표에 포함됩니다.</span>
      <Button size="sm" disabled={pending} onClick={applyRows}>{pending?"반영 중…":"입력 행 반영 ("+drafts.length+")"}</Button>
    </div>}
    {view==="classic"&&reordered&&<details><summary>편집 순서와 다른 출력 순서 확인</summary>
      <p className="muted-small">인쇄와 엑셀 파일에서는 교과군별로 정리됩니다.</p>
      {printRows.map(r=>r.subject.name).join(" · ")}</details>}
    {view==="excel"?<CurriculumExcel editable={editing} canClose={editor.canClose}
      ribbon={action=>{
        if(action==="classic")editor.setView("classic");
        else if(action==="groups"){
          setCollapsed(new Set([...groups.values()].filter(g=>g.rows.length>1).map(g=>g.groupId)));
          editor.setView("classic");
        }else editor.ribbon(action);
      }} source={{doc,table,model,mode,planId:plan.id}} history={history} remove={remove}
      change={next=>onChange(()=>next)} focusTarget={focusTarget}
      adjust={(trigger,subjectId,grade,semester)=>onAdjust({trigger,subjectId,grade,semester,planId:plan.id})}
    />:<DynamicTableEditor derivedIds={summaryIds} table={table} mode={editing?"write":"read"} frameless allowRows
      allowArchive={false} historyKey={plan.id} rowAnchorPrefix="curriculum-" historyControl={history}
      onChange={update} onDeleteRows={collapsed.size?undefined:remove}
      cellLocked={(row,col)=>collapsed.size>0||summaryIds.includes(col.id)||identities.includes(col.id)&&subjects.has(row.id)}
      cellLabel={(row,col)=>prefix(row,col.id)}
      headerRows={<>
        <tr className="dt-header-bands">
          {editing&&<th rowSpan={2} aria-hidden/>}
          <th className="dt-group-label" colSpan={initial}>기준 및 편성 결과</th>
          {grades.map(grade=><th key={grade} className="dt-group-label" scope="colgroup" colSpan={model.columns.filter(col=>col.grade===grade).length}>{grade}학년 · {plan.cohort_year+grade-1}학년도</th>)}
        </tr>
        <tr>
          <th colSpan={3}>과목 및 활동</th>
          {model.showReference&&<><th>기준</th><th colSpan={2}>학기제</th><th colSpan={2}>자유학기제</th></>}
          {model.columns.map(col=>{
            const rule=weekRule(doc,col.grade,col.semester);
            return <th key={termId(col)}>{col.field==="weekly"?
              <WeekCountInput ariaLabel={col.grade+"학년 "+col.semester+"학기 편성 주수"} disabled={!editing}
                title={rule.status==="confirmed"?"확정 주수":"잠정 주수"} value={rule.count}
                onChange={count=>onChange(current=>withTermWeeks(current,doc.cohortYear+col.grade-1,col.semester as 1|2,{...rule,count},c))}/>
              :col.isFreeColumn?"자유학기":col.semester+"학기"}</th>;
          })}
        </tr>
      </>}
      summaryRows={<>
        {model.sections.map(s=>sumRow(s.subtotal.label,s.subtotal))}
        {sumRow("전체 합계",total)}
        {model.studentTotal&&sumRow("학생 이수 합계",model.studentTotal)}
        <tr><th colSpan={initial+(editing?1:0)} scope="row">학기당 과목 수</th>
          {model.subjectCounts.columns.map((n,i)=><td key={i}>{n?.student??n?.offered??"—"}</td>)}</tr>
      </>}
      renderCell={({row,column,value,change})=>{
        if(terms.has(column.id))return <input type="number" step="any" aria-label={prefix(row,column.id)} value={value==null?"":Number(value)}
          onChange={e=>{
            if(e.target.value===""){change(null);return;}
            const next=e.target.valueAsNumber;
            if(Number.isFinite(next))change(next);
          }}/>;
      }}
      renderDisplay={({row,column,value})=>{
        const item=subjects.get(row.id);
        const group=item&&groups.get(item.groupId);
        if(column.id==="group"&&group&&group.rows.length>1&&group.rows[0].subject.id===row.id){
          const folded=collapsed.has(group.groupId);
          return <>{group.groupName} <button type="button" className="op-linked" aria-pressed={folded}
            aria-label={group.groupName+(folded?" 시수 병합 해제":" 시수 병합")} onPointerDown={stop}
            onClick={()=>setCollapsed(prev=>{const next=new Set(prev);if(folded)next.delete(group.groupId);else next.add(group.groupId);return next;})}>
            {folded?<Split size={14}/>:<Combine size={14}/>}</button></>;
        }
        const col=terms.get(column.id);
        if(!col||typeof value!=="number")return;
        return <><span className="dt-display-value">{fmt(value)}</span>
          {item&&editing&&!collapsed.size&&!credits&&col.field==="total"&&<button type="button" className="curriculum-adjust"
            aria-label={item.subject.name+" "+col.grade+"학년 "+col.semester+"학기 조정 시수 설정"}
            onKeyDown={stop} onPointerDown={stop} onMouseDown={stop} onPointerUp={stop} onClick={e=>{
              e.stopPropagation();onAdjust({trigger:e.currentTarget,planId:plan.id,subjectId:row.id,grade:col.grade,semester:col.semester});
            }}>◥</button>}
        </>;
      }}/>}
  </section>;
}
