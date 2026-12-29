"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { layoutOf, visibleColumns } from "@/lib/curriculum-layout";
import type { GridSource } from "@/lib/curriculum-grid";
import type { RibbonAction, startCurriculum } from "@/lib/sheet-engine/curriculum";
import { termId } from "@/lib/curriculum-sheet";
import type { TableRow } from "@/lib/dynamic-table";
import "./curriculum-excel.css";

type Controller=ReturnType<typeof startCurriculum>;
type Props={
  source:GridSource;
  change:(doc:GridSource["doc"])=>void;
  history:{undo:boolean;redo:boolean;move:(undo:boolean)=>void};
  remove:(rows:TableRow[])=>Promise<void>;
  ribbon:(action:RibbonAction)=>void;
  editable:boolean;
  canClose:boolean;
  focusTarget?:{subjectId:string;colId?:string;seq:number}|null;
  adjust:(trigger:HTMLButtonElement,subjectId:string,grade:number,semester:number)=>void;
};

export function CurriculumExcel(props:Props){
  const host=useRef<HTMLDivElement>(null);
  const latest=useRef(props);
  const controller=useRef<Controller|null>(null);
  const [error,setError]=useState("");
  const [revision,reload]=useState(0);
  const [selection,select]=useState({row:2,col:0,height:1,width:1,address:"A3"});
  const position=useRef(selection);
  const {editable,canClose,source,focusTarget}=props;
  const closed=!!source.doc.closed;
  const signature=source.model.columns.map(termId).join("|");
  useLayoutEffect(()=>{
    latest.current=props;
    controller.current?.sync(props.source);
  });
  useEffect(()=>{
    if(!focusTarget)return;
    controller.current?.focusCell(focusTarget.subjectId,focusTarget.colId);
  },[focusTarget]);
  useEffect(()=>{
    let active=true;
    void import("@/lib/sheet-engine/curriculum").then(({startCurriculum})=>{
      if(!active||!host.current)return;
      controller.current=startCurriculum(host.current,latest.current.source,{
        editable, canClose,
        ribbon:action=>{
          const current=latest.current;
          if(action!=="adjust"){current.ribbon(action);return;}
          const {doc,table,model}=current.source;
          const id=visibleColumns(table,layoutOf(doc.sheet?.layout))[position.current.col]?.id;
          const term=model.columns.find(c=>termId(c)===id);
          const row=table.rows[position.current.row-2];
          const trigger=host.current?.querySelector<HTMLButtonElement>('[data-u-command="eduplan.adjust"]');
          if(!term||!model.allRows.some(r=>r.subject.id===row?.id)||!trigger){
            setError("등록된 과목의 시수 셀을 선택한 다음 시수 조정을 누르세요.");return;
          }
          current.adjust(trigger,row.id,term.grade,term.semester);
        },
        change:next=>{setError("");latest.current.change(next);},
        remove:rows=>latest.current.remove(rows),
        select:next=>{
          position.current=next;
          select(position.current);
        },
        reset:message=>{
          if(message)setError(message);
          reload(n=>n+1);
        },
        history:undo=>latest.current.history.move(undo),
      },position.current);
    }).catch(()=>{if(active)setError("엑셀 편집기를 열지 못했습니다. 기본 표에서 계속 편집할 수 있습니다.");});
    return ()=>{active=false;controller.current?.dispose();controller.current=null;};
  },[revision,editable,closed,canClose,signature]);

  return <div className="curriculum-excel">
    {error&&<div className="curriculum-excel-error" role="alert">
      {error} <Button size="sm" variant="ghost" onClick={()=>setError("")}>닫기</Button>
      <Button size="sm" variant="ghost" onClick={()=>props.ribbon("classic")}>기본 표</Button>
    </div>}
    <div className="curriculum-excel-stage" aria-label="교육과정 엑셀 편집기" role="region">
      <div key={revision} ref={host} className="curriculum-excel-host"/>
    </div>
    <output aria-label="선택 범위" className="curriculum-excel-address">{selection.address}</output>
  </div>;
}
