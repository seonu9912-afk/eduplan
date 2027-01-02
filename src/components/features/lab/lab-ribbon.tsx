"use client";

import {RibbonTabs} from "./ribbon-parts";
import { useState } from "react";
import type { IStyleData } from "@univerjs/core";
import {
  AlignCenter, AlignLeft, AlignRight, Bold, Italic, Underline,
  Undo2, Redo2, UserRoundPlus, Save, Download, Printer, ArrowDownAZ, ArrowUpZA, Rows3,
  Archive, ListPlus, Trash2, Lock, LockOpen, Mail, Link2, Users, History, Maximize, Minimize, Eraser,
  PaintBucket, Baseline, Grid2X2, WrapText, Scaling,
} from "lucide-react";
import { Popover } from "radix-ui";
import {dept} from "@/lib/lab/changes";
import { ReaderViewSegment } from "../reader-controls";
import { Button } from "@/components/ui/button";
import { Drawer } from "@/components/ui/drawer";
import { ToolbarIconButton, ToolbarGroup } from "@/components/ui/page-toolbar";
import type { WorkbookControls } from "@/components/ui/record-workbook";
import type { DynamicTable } from "@/lib/dynamic-table";
import { applyCellStyle, presentationIndex, stylePalette, type CellStyle } from "@/lib/dynamic-table-presentation";
import { toast } from "@/lib/toast-store";

import { directory, sortRows, type LabTable, type LabBook, type Tab } from "@/lib/lab/staff";
import type { Output } from "./lab-output";
const menus = ["홈","서식","보기","파일","교직원 관리"].map(value=>({value,label:value}));
type TextStyle = Pick<IStyleData,"ff"|"fs"|"it"|"bg"|"bd"|"tb">;
// Lab-only typography travels with stable row/column IDs in the device draft.
type BookTable = LabTable & { labStyles?: Record<string,TextStyle> };
const key = (row:string,col:string) => JSON.stringify([row,col]);
export function extraStyle(table:BookTable,row:string,col:string){
  return table.labStyles?.[key(row,col)];
}

export function displayStyle(bands:boolean){
  return (table:DynamicTable,row:string,col:string):IStyleData|undefined=>{
    const custom=extraStyle(table,row,col);
    if(!table.columns.some(c=>c.id==="head")||col.startsWith("extra")||col.startsWith("custom-"))return custom;
    const manual=table.presentation?.styles.find(s=>s.columnId===col&&s.rowId===row)?.style;
    const defaults:IStyleData={...(!manual?.h?{ht:col==="detail"?1:2}:{}),...(col==="detail"?{tb:3}:{})};
    if(!bands)return {...defaults,...custom};
    const i=table.rows.findIndex(r=>r.id===row),r=table.rows[i];
    if(!r)return custom;
    const name=dept(table,r);
    const divider=i>0&&name&&name!==dept(table,table.rows[i-1]);
    return {
      ...defaults,
      ...(divider?{bd:{t:{s:2,cl:{rgb:"#91a9cb"}}}}:{}),
      ...(col==="dept"?{bl:1}:r.cells.head===true?{bg:{rgb:"#eaf3ff"},...(["task","person"].includes(col)?{bl:1}:{})}:{}),
      ...custom
    };
  };
}
const icons={"보관함":Archive,"가입 초대":Mail,"계정 연결":Link2,"가입 현황":Users};
export function LabRibbon({controls,table,book,plan,tab,accounts,add,locked,toggleClose,wide,expand,bands,highlight,historyView,save,saving,zoom,resize}:{
  book?:LabBook;plan?:{selectedMenu?:string;selectMenu?:(v:string)=>void;viewTools?:React.ReactNode;hideMenu?:boolean;menu?:string;grid:import("@/lib/lab/layout").GridLayout;classes?:number[];title:string;tools:React.ReactNode};tab?:Tab;accounts?:(mode:string,row:number)=>void;
  controls:WorkbookControls;table:BookTable;add?:()=>void;locked:boolean;toggleClose:()=>void;wide:boolean;expand:()=>void;
  bands?:boolean;highlight?:()=>void;historyView?:()=>void;
  save:()=>void;saving:boolean;zoom:number;resize:(size:number)=>void;
}){
  const [dialog,show]=useState("");
  const [folded,fold]=useState(false);
  const [localMenu,selectLocal]=useState("홈");
  const menu=plan?.selectedMenu??localMenu,setMenu=plan?.selectMenu??selectLocal;

  const {pos,change,actions,history}=controls;
  const row=table.rows[pos.row], col=table.columns[pos.col];
  const current=row&&col?presentationIndex(table).style(row.id,col.id):undefined;
  const text=row&&col?extraStyle(table,row.id,col.id):undefined;
  function format(style:CellStyle,extra?:TextStyle,clear=false){
    const target={...table,rows:table.rows.slice()};
    if(plan&&!plan.classes&&pos.end<500){
      while(target.rows.length<=pos.end)target.rows.push({id:crypto.randomUUID(),cells:{}});
    }
    if(!col||pos.end<0||pos.row>=target.rows.length)return toast.info("자료가 있는 행을 선택하세요.");
    const area={top:Math.max(0,pos.row),bottom:Math.min(target.rows.length-1,pos.end),left:pos.col,right:pos.right};
    try{
      const next:BookTable=applyCellStyle(target,area,clear?null:style);
      if(extra||clear){
        const styles={...table.labStyles};
        for(const r of target.rows.slice(area.top,area.bottom+1)){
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
  function action(label:keyof typeof icons){
    const Icon=icons[label];
    const item=actions.find(a=>a.label===label);
    return item&&<ToolbarIconButton key={label} aria-label={label} title={label} disabled={item.disabled} onClick={()=>item.run()}><Icon/></ToolbarIconButton>;
  }
  const fonts=<ToolbarGroup>
    <select aria-label="글꼴" value={text?.ff??"Pretendard"} onChange={e=>format({},{ff:e.target.value})}>
      {["Pretendard","맑은 고딕","바탕","Arial","serif"].map(f=><option key={f}>{f}</option>)}
    </select>
    <select aria-label="글자 크기" value={text?.fs??12} onChange={e=>format({},{fs:Number(e.target.value)})}>
      {[8,9,10,11,12,13,14,16,18,20,24].map(n=><option key={n}>{n}</option>)}
    </select>
  </ToolbarGroup>;
  const styleTools=<ToolbarGroup>
    <ToolbarIconButton aria-label="굵게" aria-pressed={!!current?.bold} onClick={()=>format({bold:!current?.bold})}><Bold/></ToolbarIconButton>
    <ToolbarIconButton aria-label="기울임" aria-pressed={text?.it===1} onClick={()=>format({},{it:text?.it===1?0:1})}><Italic/></ToolbarIconButton>
    <ToolbarIconButton aria-label="밑줄" aria-pressed={!!current?.underline} onClick={()=>format({underline:!current?.underline})}><Underline/></ToolbarIconButton>
  </ToolbarGroup>;
  const alignment=<ToolbarGroup className="align-six">
    {(["top","middle","bottom"] as const).map((v,i)=><ToolbarIconButton key={v} aria-label={["위쪽","세로 가운데","아래쪽"][i]+" 정렬"} onClick={()=>format({v})}>
     <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8"><path d={"M2 "+(3+i*7)+"h16"}/><path strokeWidth="1.3" d={["M5 7h10M5 10h7","M5 6h10M5 14h10","M5 10h7M5 13h10"][i]}/></svg>
    </ToolbarIconButton>)}
    <ToolbarIconButton aria-label="왼쪽 정렬" onClick={()=>format({h:"left"})}><AlignLeft/></ToolbarIconButton>
    <ToolbarIconButton aria-label="가운데 정렬" onClick={()=>format({h:"center"})}><AlignCenter/></ToolbarIconButton>
    <ToolbarIconButton aria-label="오른쪽 정렬" onClick={()=>format({h:"right"})}><AlignRight/></ToolbarIconButton>
  </ToolbarGroup>;
  const merge=actions.find(a=>a.label==="셀 병합·해제");
  const mergeTool=<ToolbarIconButton aria-label="셀 병합·해제" disabled={!!plan?.classes||!merge||merge.disabled} onClick={()=>merge?.run()}>
   <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6"><path d="M2 3H22V21H2Z M2 8H22 M2 16H22 M12 3V8 M12 16V21 M4 12H10L8 10 M10 12L8 14 M20 12H14L16 10 M14 12L16 14"/></svg>
  </ToolbarIconButton>;
  function popup(label:string,Icon:typeof PaintBucket,content:React.ReactNode){
    const color=label==="글자 색"?stylePalette[current?.color??"ink"]:label==="채우기 색"?text?.bg?.rgb??"#fef08a":undefined;
    return <Popover.Root><Popover.Trigger asChild><ToolbarIconButton aria-label={label}>
      {color?<svg viewBox="0 0 24 24" aria-hidden="true">
       {label==="글자 색"?<path d="M3 21L10 4L17 21M6 15H14" stroke="currentColor" fill="none" strokeWidth="2"/>:<Icon width="20" height="20" y="3"/>}
       <circle cx="19" cy="5" r="4" fill={color} stroke="var(--background)" strokeWidth="1"/>
      </svg>:<Icon/>}
    </ToolbarIconButton></Popover.Trigger>
      <Popover.Portal><Popover.Content className="lab-popup" aria-label={label} sideOffset={5} collisionPadding={8}>{content}</Popover.Content></Popover.Portal>
    </Popover.Root>;
  }
  const edge={s:1,cl:{rgb:"#61758c"}} as const;
  const more=<ToolbarGroup>
    {popup("글자 색",Baseline,(Object.keys(stylePalette) as (keyof typeof stylePalette)[]).map((color,i)=>
      <Popover.Close key={color} aria-label={["검정","빨강","파랑","초록","보라"][i]} style={{background:stylePalette[color]}} onClick={()=>format({color})}/>))}
    {popup("채우기 색",PaintBucket,<>{["#ffffff","#fee2e2","#fef3c7","#dcfce7","#dbeafe","#ede9fe"].map(rgb=>
      <Popover.Close key={rgb} aria-label={rgb} style={{background:rgb}} onClick={()=>format({},{bg:{rgb}})}/>)}
      <input aria-label="직접 선택" type="color" onChange={e=>format({},{bg:{rgb:e.target.value}})}/></>)}
    {popup("테두리",Grid2X2,<><Popover.Close onClick={()=>format({},{bd:{t:edge,b:edge,l:edge,r:edge}})}>전체</Popover.Close>
      <Popover.Close onClick={()=>format({},{bd:{b:edge}})}>아래쪽</Popover.Close><Popover.Close onClick={()=>format({},{bd:{}})}>없음</Popover.Close></>)}
    <ToolbarIconButton aria-label="자동 줄 바꿈" onClick={()=>format({},{tb:text?.tb===2?3:2})}><WrapText/></ToolbarIconButton>
    {popup("행 높이·열 너비",Scaling,<form key={pos.address} onSubmit={e=>{
      e.preventDefault();
      const form=new FormData(e.currentTarget),rows={...table.sizes?.rows},cols={...table.sizes?.cols};
      if(form.get("height"))for(let i=Math.max(-1,pos.row);i<=Math.min(499,pos.end);i++)rows[i+(plan?.grid.heads.length??1)]=Number(form.get("height"));
      if(form.get("width"))for(let i=pos.col;i<=Math.min(table.columns.length-1,pos.right);i++)cols[i]=Number(form.get("width"));
      change({...table,sizes:{rows,cols}} as LabTable);
    }}>
      <label>행 높이 <input type="number" name="height" min="15" max="500" placeholder={String(table.sizes?.rows[pos.row+(plan?.grid.heads.length??1)]??(plan?27:40))}/></label>
      <label>열 너비 <input type="number" name="width" min="30" max="1500" placeholder={String(table.sizes?.cols[pos.col]??Math.round((col?.width??140)*.8))}/></label>
      <Button type="submit" size="sm">적용</Button></form>)}
    <ToolbarIconButton aria-label="서식 지우기" onClick={()=>format({},undefined,true)}><Eraser/></ToolbarIconButton>
  </ToolbarGroup>;
  const insert=<ToolbarIconButton aria-label="교직원 추가" onClick={add}><UserRoundPlus/></ToolbarIconButton>;
  const store=<ToolbarGroup>
    <ToolbarIconButton aria-label="저장" title="저장 (Ctrl+S)" disabled={saving||locked} onClick={save}><Save/></ToolbarIconButton>
    <ToolbarIconButton aria-label="다운로드" title="다운로드" onClick={()=>show("다운로드")}><Download/></ToolbarIconButton>
    <ToolbarIconButton aria-label="인쇄" title="인쇄" onClick={()=>show("인쇄")}><Printer/></ToolbarIconButton>
  </ToolbarGroup>;
  function sort(direction:number){
    if(!book)return;
    try{change(sortRows(table,directory(book.staff),pos,direction));}
    catch(e){toast.error(e instanceof Error?e.message:"정렬할 범위를 확인하세요.");}
  }
  function commands(label:string,Icon:typeof ListPlus,names:string[]){
    if(plan?.menu){
      names=names.filter(name=>actions.some(a=>a.label===name));
      if(!names.length)return <ToolbarIconButton aria-label={label} disabled><Icon/></ToolbarIconButton>;
    }
    return popup(label,Icon,<div className="lab-command-list">{names.map(name=>
      <Popover.Close key={name} onClick={()=>actions.find(a=>a.label===name)?.run()}>{name}</Popover.Close>)}</div>);
  }
  const [scope,setScope]=useState<Output["scope"]>("sheet");
  const [pdf,setPdf]=useState(false);
  const include=(id:string)=>scope==="all"&&book?[book.staff,book.work,book.rooms].some(t=>t.columns.some(c=>c.id===id)):
    table.columns.some((c,i)=>c.id===id&&(scope!=="range"||i>=pos.col&&i<=pos.right));
  const address=pos.address.split("!").pop();
  return <div className="lab-ribbon no-print">
    <RibbonTabs folded={folded} toggle={()=>fold(!folded)}><ReaderViewSegment variant="page" options={plan?[...menus.slice(0,-1),{value:plan.menu??"교육과정",label:plan.menu??"교육과정",disabled:plan.hideMenu}]:menus} value={menu} onChange={v=>{setMenu(v);fold(false);}} label="편집 메뉴"/></RibbonTabs>
    {!folded&&<div className="lab-strip"><span className="lab-address" title={plan?"기본 열은 삭제할 수 없어요. 파란색 계산 칸과 합계는 자동으로 채워져요.":address}>{plan&&<Lock className="inline size-3 mr-1" aria-label="열 삭제 보호"/>}{address}</span>
    <div className="lab-tools" role="group" aria-label="리본 도구" key={menu}>
      {menu==="홈"&&<>{store}
        <ToolbarIconButton className="lab-close-button" aria-label={locked?"마감 해제":"마감"} title={locked?"마감됨 · 마감 해제":"편집 가능 · 마감"} disabled={saving||plan?.menu==="시간표 확인"} onClick={toggleClose}>
          {locked?<Lock color="var(--primary)"/>:<LockOpen color="#64748b"/>}
        </ToolbarIconButton>
        <fieldset disabled={locked} className="lab-edit-tools">
          <ToolbarGroup>
            <ToolbarIconButton aria-label="실행 취소" onClick={()=>history(true)}><Undo2/></ToolbarIconButton>
            <ToolbarIconButton aria-label="다시 실행" onClick={()=>history(false)}><Redo2/></ToolbarIconButton>
          </ToolbarGroup>
          <ToolbarGroup>
            {commands("삽입",ListPlus,plan?.classes?["위에 행 삽입","아래에 행 삽입"]:plan?["위에 행 삽입","아래에 행 삽입","왼쪽에 열 삽입","오른쪽에 열 삽입"]:["위에 행 삽입","아래에 행 삽입","왼쪽에 열 삽입","오른쪽에 열 삽입","왼쪽으로 이동","오른쪽으로 이동"])}
            {commands("삭제",Trash2,plan?.classes?["행 삭제"]:["행 삭제","열 삭제"])}
            {<><ToolbarIconButton disabled={!!plan} aria-label="오름차순" onClick={()=>sort(1)}><ArrowDownAZ/></ToolbarIconButton>
            <ToolbarIconButton disabled={!!plan} aria-label="내림차순" onClick={()=>sort(-1)}><ArrowUpZA/></ToolbarIconButton></>}
          </ToolbarGroup>
          {styleTools}{alignment}{mergeTool}
        </fieldset>
      </>}
      {menu==="서식"&&<fieldset disabled={locked} className="lab-edit-tools">{fonts}{styleTools}{alignment}{mergeTool}{more}</fieldset>}
      {menu==="보기"&&<><ToolbarIconButton aria-label="머리글 표시" aria-pressed={controls.headings} onClick={controls.toggleHeadings}><svg viewBox="0 0 24 24" stroke="currentColor" fill="none" strokeWidth="1.6"><path fill="#b4d8ff" d="M2 2H22V8H8V22H2Z"/><path d="M2 2H22V22H2Z M8 2V22 M2 8H22 M15 8V22 M8 15H22"/></svg></ToolbarIconButton><ToolbarIconButton aria-label={wide?"전체화면 종료":"전체화면"} onClick={expand}>{wide?<Minimize/>:<Maximize/>}</ToolbarIconButton>{tab==="work"&&<ToolbarIconButton aria-label="부서 구분 표시" aria-pressed={bands} onClick={highlight}><Rows3/></ToolbarIconButton>}{[80,100,120,150].map(n=><Button key={n} size="sm" variant="ghost" aria-pressed={zoom===n} onClick={()=>resize(n)}>{n}%</Button>)}</>}
      {menu==="파일"&&<>{store}{!plan&&action("보관함")}</>}
      {menu===(plan?.menu??"교육과정")&&<>{plan?.viewTools}{plan?.tools}</>}
      {menu==="교직원 관리"&&<>
        {tab==="staff"&&<>{!locked&&insert}{(["가입 초대","계정 연결","가입 현황"] as const).map(mode=>{
          const Icon=icons[mode];return <ToolbarIconButton key={mode} aria-label={mode} onClick={()=>accounts?.(mode,pos.row)}><Icon/></ToolbarIconButton>;
        })}</>}
        <ToolbarIconButton aria-label="마감 기록" onClick={historyView}><History/></ToolbarIconButton>

      </>}
    </div></div>}
    <Drawer className="lab-drawer" trackFormChanges={false} footer={<Button form="lab-output" type="submit">{dialog==="인쇄"?"인쇄 미리보기":"파일 받기"}</Button>} open={dialog==="인쇄"||dialog==="다운로드"} title={dialog||"파일"} onOpenChange={v=>{if(!v)show("");}}>
      <form id="lab-output" className="lab-options" onSubmit={async e=>{
        e.preventDefault();
        const f=new FormData(e.currentTarget);
        const cfg:Output={scope:f.get("scope") as Output["scope"],includeHead:f.has("head"),email:f.has("email"),rights:f.has("rights"),
          fit:f.get("fit")!=="actual",widthOnly:f.get("fit")==="width",landscape:f.get("direction")==="landscape",repeat:f.has("repeat"),paper:f.get("paper")==="A3"?"A3":f.get("paper")==="B4"?"B4":"A4",margin:Number(f.get("margin"))};
        try{
          const {output}=await import("./lab-output");
          const source=plan?{table,label:plan.title,grid:plan.grid,classes:plan.classes}:book&&tab?{book,tab}:null;
          if(!source)return;
          await output(source,pos,cfg,dialog==="인쇄"?"print":f.get("type")==="pdf"?"pdf":"xlsx");
          show("");
        }catch(e){toast.error(e instanceof Error?e.message:"파일을 만들 수 없어요.");}
      }}>
        {dialog==="다운로드"&&<label>파일 형식<select name="type" value={pdf?"pdf":"xlsx"} onChange={e=>setPdf(e.target.value==="pdf")}><option value="xlsx">Excel (.xlsx)</option><option value="pdf">PDF · 인쇄 창에서 저장</option></select></label>}
        <fieldset><legend>{dialog} 범위</legend>
          {(["sheet","range","all"] as const).filter(v=>!plan||v!=="all").map((v,i)=><label key={v}><input type="radio" name="scope" value={v} checked={scope===v} onChange={()=>setScope(v)}/>{["현재 시트","선택한 셀 "+address,"전체 시트"][i]}</label>)}
        </fieldset>
        {["email","rights","head"].some(include)&&<fieldset><legend>{dialog} 항목</legend>
          {include("email")&&<label><input type="checkbox" name="email"/>이메일 포함</label>}
          {include("rights")&&<label><input type="checkbox" name="rights"/>권한 포함</label>}
          {include("head")&&<label><input type="checkbox" name="head"/>부서장 체크박스 포함</label>}
        </fieldset>}
        {(dialog==="인쇄"||pdf)&&<fieldset><legend>페이지 설정</legend>
          <label>용지 크기<select name="paper"><option>A4</option><option>A3</option><option>B4</option></select></label>
          <div>용지 방향<label><input type="radio" name="direction" value="portrait"/>세로</label><label><input type="radio" name="direction" value="landscape" defaultChecked/>가로</label></div>
          <label>여백(mm)<input name="margin" type="number" min="0" max="40" defaultValue="10"/></label>
          <label>배율<select name="fit"><option value="width">너비에 맞춤</option><option value="page">한 페이지에 맞춤</option><option value="actual">실제 크기</option></select></label>
          <label><input type="checkbox" name="repeat" defaultChecked/>머리글 반복</label>
        </fieldset>}
      </form>
    </Drawer>

  </div>;
}
