"use client";

import { useState } from "react";
import type { IStyleData } from "@univerjs/core";
import {
  AlignCenter, AlignLeft, AlignRight, Bold, Italic, Underline, Merge,
  Undo2, Redo2, UserRoundPlus, ListChecks, Save, Rows3, Settings2,
} from "lucide-react";
import { ReaderViewSegment } from "../reader-controls";
import { Button } from "@/components/ui/button";
import { Drawer } from "@/components/ui/drawer";
import { ToolbarIconButton, ToolbarGroup } from "@/components/ui/page-toolbar";
import type { WorkbookControls } from "@/components/ui/record-workbook";
import type { DynamicTable } from "@/lib/dynamic-table";
import { applyCellStyle, presentationIndex, stylePalette, type CellStyle } from "@/lib/dynamic-table-presentation";
import { toast } from "@/lib/toast-store";

const menus = ["홈","삽입","서식","데이터","보기","파일"].map(value=>({value,label:value}));
type TextStyle = Pick<IStyleData,"ff"|"fs"|"it"|"bg">;
// Lab-only typography travels with stable row/column IDs in the device draft.
type BookTable = DynamicTable & { labStyles?: Record<string,TextStyle> };
const key = (row:string,col:string) => JSON.stringify([row,col]);
export function extraStyle(table:BookTable,row:string,col:string){
  return table.labStyles?.[key(row,col)];
}

export function LabRibbon({controls,table,add,review,save,saving,zoom,resize}:{
  controls:WorkbookControls;table:BookTable;add:()=>void;review:()=>void;
  save:()=>void;saving:boolean;zoom:number;resize:(size:number)=>void;
}){
  const [menu,setMenu]=useState("홈");
  const [settings,setSettings]=useState(false);
  const {pos,change,actions,history}=controls;
  const row=table.rows[pos.row], col=table.columns[pos.col];
  const current=row&&col?presentationIndex(table).style(row.id,col.id):undefined;
  const text=row&&col?extraStyle(table,row.id,col.id):undefined;
  function format(style:CellStyle,extra?:TextStyle,clear=false){
    if(!row||!col||pos.end>=table.rows.length)return toast.info("자료가 있는 행을 선택하세요.");
    const area={top:pos.row,bottom:pos.end,left:pos.col,right:pos.right};
    try{
      const next:BookTable=applyCellStyle(table,area,clear?null:style);
      if(extra||clear){
        const styles={...table.labStyles};
        for(const r of table.rows.slice(pos.row,pos.end+1)){
          for(const c of table.columns.slice(pos.col,pos.right+1)){
            const id=key(r.id,c.id);
            if(clear)delete styles[id];
            else styles[id]={...styles[id],...extra};
          }
        }
        next.labStyles=styles;
      }
      change(next);
    }catch(error){toast.error(error instanceof Error?error.message:"셀 서식을 확인하세요.");}
  }
  function action(label:string){
    const item=actions.find(a=>a.label===label);
    return item&&<Button key={label} variant="ghost" size="sm" disabled={item.disabled} onClick={item.run}>{label}</Button>;
  }
  const fonts=<ToolbarGroup>
    <select aria-label="글꼴" value={text?.ff??"Pretendard"} onChange={e=>format({},{ff:e.target.value})}>
      {["Pretendard","맑은 고딕","바탕","Arial","serif"].map(f=><option key={f}>{f}</option>)}
    </select>
    <select aria-label="글자 크기" value={text?.fs??10} onChange={e=>format({},{fs:Number(e.target.value)})}>
      {[8,9,10,11,12,13,14,16,18,20,24].map(n=><option key={n}>{n}</option>)}
    </select>
  </ToolbarGroup>;
  const styleTools=<ToolbarGroup>
    <ToolbarIconButton aria-label="굵게" aria-pressed={!!current?.bold} onClick={()=>format({bold:!current?.bold})}><Bold/></ToolbarIconButton>
    <ToolbarIconButton aria-label="기울임" aria-pressed={text?.it===1} onClick={()=>format({},{it:text?.it===1?0:1})}><Italic/></ToolbarIconButton>
    <ToolbarIconButton aria-label="밑줄" aria-pressed={!!current?.underline} onClick={()=>format({underline:!current?.underline})}><Underline/></ToolbarIconButton>
  </ToolbarGroup>;
  const alignment=<ToolbarGroup>
    <ToolbarIconButton aria-label="왼쪽 정렬" onClick={()=>format({h:"left"})}><AlignLeft/></ToolbarIconButton>
    <ToolbarIconButton aria-label="가운데 정렬" onClick={()=>format({h:"center"})}><AlignCenter/></ToolbarIconButton>
    <ToolbarIconButton aria-label="오른쪽 정렬" onClick={()=>format({h:"right"})}><AlignRight/></ToolbarIconButton>
    <ToolbarIconButton aria-label="셀 병합·해제" onClick={()=>actions.find(a=>a.label==="셀 병합·해제")?.run()}><Merge/></ToolbarIconButton>
    <ToolbarIconButton aria-label="셀 서식" onClick={()=>setSettings(true)}><Settings2/></ToolbarIconButton>
  </ToolbarGroup>;
  const insert=<Button data-lab-action="add" variant="ghost" size="sm" onClick={add}><UserRoundPlus/>교직원 추가</Button>;
  const check=<Button variant="ghost" size="sm" onClick={review}><ListChecks/>배정 검토</Button>;
  const store=<Button variant="ghost" className="lab-save" size="sm" disabled={saving} onClick={save}><Save/>{saving?"저장 중":"임시 저장"}</Button>;
  return <div className="lab-ribbon no-print">
    <ReaderViewSegment variant="page" options={menus} value={menu} onChange={setMenu} label="편집 메뉴"/>
    <div className="lab-tools" role="group" aria-label="리본 도구" key={menu}>
      {menu==="홈"&&<>
        <ToolbarGroup>
          <ToolbarIconButton aria-label="실행 취소" onClick={()=>history(true)}><Undo2/></ToolbarIconButton>
          <ToolbarIconButton aria-label="다시 실행" onClick={()=>history(false)}><Redo2/></ToolbarIconButton>
        </ToolbarGroup>
        {fonts}{styleTools}{alignment}<ToolbarGroup className="lab-actions">{insert}{check}{store}</ToolbarGroup>
      </>}
      {menu==="삽입"&&<>{insert}{action("행 추가")}{action("행 삭제")}{action("보관함")}</>}
      {menu==="서식"&&<>{fonts}{styleTools}{alignment}<Button size="sm" variant="ghost" onClick={()=>format({},undefined,true)}>서식 지우기</Button></>}
      {menu==="데이터"&&<>{check}{action("셀 이동")}{action("셀 상세")}{action("보관함")}</>}
      {menu==="보기"&&<><Rows3 size={16}/>{[80,100,120,150].map(n=><Button key={n} size="sm" variant="ghost" aria-pressed={zoom===n} onClick={()=>resize(n)}>{n}%</Button>)}{action("셀 이동")}</>}
      {menu==="파일"&&<>{store}{action("예시 복원")}<Button size="sm" variant="ghost" onClick={()=>window.print()}>현재 시트 인쇄</Button></>}
    </div>
    <Drawer title="셀 서식" description={"선택 범위 "+pos.address} open={settings} onOpenChange={setSettings}>
      <div className="workbook-cell">
        {fonts}{styleTools}
        <strong>글자 색</strong>
        <ToolbarGroup>{(Object.keys(stylePalette) as (keyof typeof stylePalette)[]).map((color,i)=>
          <Button size="sm" variant="outline" key={color} onClick={()=>format({color})}>
            <span style={{color:stylePalette[color]}}>{["검정","빨강","파랑","초록","보라"][i]}</span>
          </Button>)}</ToolbarGroup>
        <label>채우기 색 <input type="color" defaultValue="#e2e8f0" onChange={e=>format({},{bg:{rgb:e.target.value}})}/></label>
        <Button variant="outline" onClick={()=>format({},undefined,true)}>서식 지우기</Button>
      </div>
    </Drawer>
  </div>;
}
