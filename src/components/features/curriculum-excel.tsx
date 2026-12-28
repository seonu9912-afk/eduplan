"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ArrowDown, ArrowUp, ArrowDownAZ, ArrowUpZA, Redo2, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ToolbarGroup } from "@/components/ui/page-toolbar";
import { layoutOf, restoreColumns, visibleColumns } from "@/lib/curriculum-layout";
import { withLayout, type GridSource } from "@/lib/curriculum-grid";
import type { startCurriculum } from "@/lib/sheet-engine/curriculum";
import { termId } from "@/lib/curriculum-sheet";
import { weekRule } from "@/lib/curriculum-design";
import type { TableRow } from "@/lib/dynamic-table";
import { WeekCountInput } from "./curriculum-enhanced-controls";
import "./curriculum-excel.css";

type Controller=ReturnType<typeof startCurriculum>;
type Props={
  source:GridSource;
  change:(doc:GridSource["doc"])=>void;
  history:{undo:boolean;redo:boolean;move:(undo:boolean)=>void};
  remove:(rows:TableRow[])=>Promise<void>;
  weeks:(grade:number,semester:number,count:number)=>void;
  adjust:(trigger:HTMLButtonElement,subjectId:string,grade:number,semester:number)=>void;
};

export function CurriculumExcel(props:Props){
  const host=useRef<HTMLDivElement>(null);
  const latest=useRef(props);
  const controller=useRef<Controller|null>(null);
  const [error,setError]=useState("");
  const [revision,reload]=useState(0);
  const [selection,select]=useState({row:1,col:0,height:1,width:1,address:"A2"});
  const position=useRef(selection);
  const {source,history}=props;
  const {doc,table,model}=source;
  const layout=layoutOf(doc.sheet?.layout);
  const columns=visibleColumns(table,layout);
  const column=columns[selection.col];
  const term=model.columns.find(c=>termId(c)===column?.id);
  const row=table.rows[selection.row-1];
  const subject=model.allRows.find(r=>r.subject.id===row?.id)?.subject;
  useLayoutEffect(()=>{
    latest.current=props;
    controller.current?.sync(props.source);
  });
  useEffect(()=>{
    let active=true;
    void import("@/lib/sheet-engine/curriculum").then(({startCurriculum})=>{
      if(!active||!host.current)return;
      controller.current=startCurriculum(host.current,latest.current.source,{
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
  },[revision]);

  const run=(name:Parameters<Controller["run"]>[0])=>controller.current?.run(name);
  return <div className="curriculum-excel">
    <div className="curriculum-excel-tools">
      <output aria-label="선택 범위">{selection.address}</output>
      <ToolbarGroup>
        <Button variant="ghost" size="icon-sm" aria-label="실행 취소" title="실행 취소 (Ctrl+Z)" disabled={!history.undo} onClick={()=>history.move(true)}><Undo2/></Button>
        <Button variant="ghost" size="icon-sm" aria-label="다시 실행" title="다시 실행 (Ctrl+Y)" disabled={!history.redo} onClick={()=>history.move(false)}><Redo2/></Button>
        <Button variant="ghost" size="icon-sm" title="행 위로 (Alt+↑)" aria-label="행 위로" onClick={()=>run("up")}><ArrowUp/></Button>
        <Button variant="ghost" size="icon-sm" title="행 아래로 (Alt+↓)" aria-label="행 아래로" onClick={()=>run("down")}><ArrowDown/></Button>
        <Button variant="ghost" size="icon-sm" title="선택 열 기준으로 전체 행 오름차순" aria-label="전체 행 오름차순" onClick={()=>run("asc")}><ArrowDownAZ/></Button>
        <Button variant="ghost" size="icon-sm" title="선택 열 기준으로 전체 행 내림차순" aria-label="전체 행 내림차순" onClick={()=>run("desc")}><ArrowUpZA/></Button>
      </ToolbarGroup>
      <ToolbarGroup>
        <Button size="sm" variant="outline" onClick={()=>run("insert")}>행 삽입</Button>
        <Button size="sm" variant="outline" onClick={()=>run("delete")}>행 삭제</Button>
        <Button size="sm" variant="outline" onClick={()=>run("column")}>열 추가</Button>
        <Button size="sm" variant="outline" onClick={()=>run("drop")}>열 삭제</Button>
        {!!layout.removed.length&&<Button size="sm" variant="outline" onClick={()=>{setError("");props.change(withLayout(doc,restoreColumns(layout,columns.map(c=>c.id))));}}>시수 열 복원</Button>}
      </ToolbarGroup>
      {term&&source.mode!=="direct"&&<ToolbarGroup>
        <span>{term.grade}학년 {term.semester}학기</span>
        <span><WeekCountInput value={weekRule(doc,term.grade,term.semester).count} disabled={false}
          ariaLabel={term.grade+"학년 "+term.semester+"학기 편성 주수"}
          onChange={count=>props.weeks(term.grade,term.semester,count)}/></span>
        {subject&&<Button size="sm" variant="outline" onClick={e=>props.adjust(e.currentTarget,subject.id,term.grade,term.semester)}>시수 조정</Button>}
      </ToolbarGroup>}
    </div>
    {error&&<div className="curriculum-excel-error" role="alert">{error}</div>}
    <div className="curriculum-excel-stage" aria-label="교육과정 엑셀 편집기" role="region">
      <div key={revision} ref={host} className="curriculum-excel-host"/>
    </div>
    <div className="curriculum-excel-hint">새 과목은 빈 행에 입력 후 반영하세요. 추가한 열은 첫 행에서 이름을 바꿀 수 있으며 공식 출력에는 포함되지 않습니다. {source.mode!=="direct"&&"시수 열을 선택하면 주수와 조정을 설정할 수 있습니다."}</div>
  </div>;
}
