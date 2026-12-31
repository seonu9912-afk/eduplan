"use client";

import { useState } from "react";
import type { IStyleData } from "@univerjs/core";
import {
  AlignCenter, AlignLeft, AlignRight, Bold, Italic, Underline, Merge,
  Undo2, Redo2, UserRoundPlus, ListChecks, Save, Rows3, Settings2, Download, Printer, ShieldCheck,
} from "lucide-react";
import { ReaderViewSegment } from "../reader-controls";
import { Button } from "@/components/ui/button";
import { Drawer } from "@/components/ui/drawer";
import { ToolbarIconButton, ToolbarGroup } from "@/components/ui/page-toolbar";
import type { WorkbookControls } from "@/components/ui/record-workbook";
import type { DynamicTable } from "@/lib/dynamic-table";
import { applyCellStyle, presentationIndex, stylePalette, type CellStyle } from "@/lib/dynamic-table-presentation";
import { toast } from "@/lib/toast-store";

import { directory, sortRows, rights, type LabBook, type Tab } from "@/lib/lab/staff";
import type { Output } from "./lab-output";
const menus = ["홈","삽입","서식","데이터","보기","파일","교직원 관리"].map(value=>({value,label:value}));
type TextStyle = Pick<IStyleData,"ff"|"fs"|"it"|"bg">;
// Lab-only typography travels with stable row/column IDs in the device draft.
type BookTable = DynamicTable & { labStyles?: Record<string,TextStyle> };
const key = (row:string,col:string) => JSON.stringify([row,col]);
export function extraStyle(table:BookTable,row:string,col:string){
  return table.labStyles?.[key(row,col)];
}

export function LabRibbon({controls,table,book,tab,accounts,add,review,save,saving,zoom,resize}:{
  book:LabBook;tab:Tab;accounts:(mode:string,row:number)=>void;
  controls:WorkbookControls;table:BookTable;add:()=>void;review:()=>void;
  save:()=>void;saving:boolean;zoom:number;resize:(size:number)=>void;
}){
  const [dialog,show]=useState("");
  const [menu,setMenu]=useState("홈");
  const [settings,setSettings]=useState(false);
  const {pos,change,actions,history}=controls;
  const row=table.rows[pos.row], col=table.columns[pos.col];
  const current=row&&col?presentationIndex(table).style(row.id,col.id):undefined;
  const text=row&&col?extraStyle(table,row.id,col.id):undefined;
  function format(style:CellStyle,extra?:TextStyle,clear=false){
    if(!col||pos.end<0||pos.row>=table.rows.length)return toast.info("자료가 있는 행을 선택하세요.");
    const area={top:Math.max(0,pos.row),bottom:Math.min(table.rows.length-1,pos.end),left:pos.col,right:pos.right};
    try{
      const next:BookTable=applyCellStyle(table,area,clear?null:style);
      if(extra||clear){
        const styles={...table.labStyles};
        for(const r of table.rows.slice(area.top,area.bottom+1)){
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
  const store=<ToolbarGroup>
    <ToolbarIconButton aria-label="저장" title="저장 (Ctrl+S)" disabled={saving} onClick={save}><Save/></ToolbarIconButton>
    <ToolbarIconButton aria-label="다운로드" title="다운로드" onClick={()=>show("다운로드")}><Download/></ToolbarIconButton>
    <ToolbarIconButton aria-label="인쇄" title="인쇄" onClick={()=>show("인쇄")}><Printer/></ToolbarIconButton>
  </ToolbarGroup>;
  function sort(direction:number){
    try{change(sortRows(table,directory(book.staff),pos,direction));}
    catch(e){toast.error(e instanceof Error?e.message:"정렬할 범위를 확인하세요.");}
  }
  const permissions=<Button variant="ghost" size="sm" disabled={!row} onClick={()=>show("업무 권한 설정")}><ShieldCheck/>권한 설정</Button>;
  const address=pos.address.split("!").pop();
  return <div className="lab-ribbon no-print">
    <ReaderViewSegment variant="page" options={menus} value={menu} onChange={setMenu} label="편집 메뉴"/>
    <div className="lab-strip"><span className="lab-address" title={address}>{address}</span>
    <div className="lab-tools" role="group" aria-label="리본 도구" key={menu}>
      {menu==="홈"&&<>{store}
        <ToolbarGroup>
          <ToolbarIconButton aria-label="실행 취소" onClick={()=>history(true)}><Undo2/></ToolbarIconButton>
          <ToolbarIconButton aria-label="다시 실행" onClick={()=>history(false)}><Redo2/></ToolbarIconButton>
        </ToolbarGroup>
        {fonts}{styleTools}{alignment}
      </>}
      {menu==="삽입"&&<>{action("행 추가")}{action("행 삭제")}{action("보관함")}</>}
      {menu==="서식"&&<>{fonts}{styleTools}{alignment}<Button size="sm" variant="ghost" onClick={()=>format({},undefined,true)}>서식 지우기</Button></>}
      {menu==="데이터"&&<><Button variant="ghost" size="sm" onClick={()=>sort(1)}>오름차순</Button><Button variant="ghost" size="sm" onClick={()=>sort(-1)}>내림차순</Button>{action("셀 이동")}{action("셀 상세")}{action("보관함")}</>}
      {menu==="보기"&&<><Rows3 size={16}/>{[80,100,120,150].map(n=><Button key={n} size="sm" variant="ghost" aria-pressed={zoom===n} onClick={()=>resize(n)}>{n}%</Button>)}{action("셀 이동")}</>}
      {menu==="파일"&&<>{store}{action("임시 저장")}{action("예시 복원")}</>}
      {menu==="교직원 관리"&&<>
        {tab==="staff"&&<>{insert}{["가입 초대","계정 연결","가입 현황"].map(mode=>
          <Button key={mode} size="sm" variant="ghost" onClick={()=>accounts(mode,pos.row)}>{mode}</Button>)}</>}
        {tab==="work"&&permissions}{check}
      </>}
    </div></div>
    <Drawer open={dialog==="업무 권한 설정"} title="업무 권한 설정" onOpenChange={v=>{if(!v)show("");}}>
      {row&&<form className="workbook-cell" onSubmit={e=>{
        e.preventDefault();
        const values=new FormData(e.currentTarget).getAll("right").map(String);
        change({...table,rows:table.rows.map(r=>r===row?{...r,cells:{...r.cells,rights:values}}:r)});
        show("");
      }}>
        <p>{String(row.cells.dept??"")} · {String(row.cells.task??"")} · 실험실 모의 권한</p>
        {rights.map(r=><label key={r}><input type="checkbox" name="right" value={r}
          defaultChecked={Array.isArray(row.cells.rights)&&row.cells.rights.includes(r)}/>{r}</label>)}
        <Button type="submit">적용</Button>
      </form>}
    </Drawer>
    <Drawer open={dialog==="인쇄"||dialog==="다운로드"} title={dialog||"파일"} onOpenChange={v=>{if(!v)show("");}}>
      <form className="workbook-cell" onSubmit={async e=>{
        e.preventDefault();
        const f=new FormData(e.currentTarget);
        const cfg:Output={scope:f.get("scope") as Output["scope"],privateFields:f.has("private"),
          fit:f.has("fit"),landscape:f.has("landscape"),repeat:f.has("repeat"),paper:f.get("paper")==="A3"?"A3":"A4",margin:Number(f.get("margin"))};
        try{
          const {output}=await import("./lab-output");
          await output(book,tab,pos,cfg,dialog==="인쇄"?"print":f.get("type")==="pdf"?"pdf":"xlsx");
          show("");
        }catch(e){toast.error(e instanceof Error?e.message:"파일을 만들 수 없어요.");}
      }}>
        {dialog==="다운로드"&&<label>파일 형식<select name="type"><option value="xlsx">Excel (.xlsx)</option><option value="pdf">PDF · 인쇄 창에서 PDF로 저장</option></select></label>}
        <label>범위<select name="scope"><option value="sheet">현재 시트</option><option value="all">전체 시트</option><option value="range">선택 영역 {address}</option></select></label>
        <label><input type="checkbox" name="private"/>이메일·권한 열 포함</label>
        <details open={dialog==="인쇄"}><summary>PDF 및 인쇄 설정</summary>
          <label>용지<select name="paper"><option>A4</option><option>A3</option></select></label>
          <label>여백(mm)<input name="margin" type="number" min="0" max="40" defaultValue="10"/></label>
          <label><input type="checkbox" name="landscape" defaultChecked/>가로 방향</label>
          <label><input type="checkbox" name="fit" defaultChecked/>시트별 한 페이지 맞춤</label>
          <label><input type="checkbox" name="repeat" defaultChecked/>머리글 반복</label>
        </details>
        <Button type="submit">{dialog==="인쇄"?"인쇄 미리보기":"파일 받기"}</Button>
      </form>
    </Drawer>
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
