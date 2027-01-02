"use client";
import {useEffect,useLayoutEffect,useMemo,useRef,useState,type ReactNode} from "react";
import {flushSync} from "react-dom";
import {Modal} from "@/components/common";
import {Button} from "./button";
import {confirmDialog} from "./feedback-dialog";
import {setColumnGroup} from "@/lib/dynamic-column-appearance";
import {WorkbookFrame} from "./workbook-frame";
import {addColumn,addRow,archiveColumn,archiveRow,calculateColumns,defaultColumnRegistry,isReference,restoreColumn,restoreRow,updateColumn,writeCell,type CellValue,type ColumnType,type DynamicTable,type ReferenceOption,type TableColumn,type TableRow} from "@/lib/dynamic-table";
import {toast} from "@/lib/toast-store";
import {MergeModeModal} from "./merge-mode-modal";
import {getMergePreference} from "@/lib/merge-preference";
import {inspectTableMerge,mergeTableCells,normalizePresentation,unmergeCells} from "@/lib/dynamic-table-presentation";
import {applyWrites,display,locked,type Records} from "@/lib/sheet-engine/records-model";
import type {Source,startRecords} from "@/lib/sheet-engine/records";

type Cell={column:TableColumn;row:TableRow;value:CellValue;change:(v:CellValue)=>void;references:readonly ReferenceOption[];type:ColumnType};
export type WorkbookControls = {
  headings?:boolean;toggleHeadings?:()=>void;
  actions:Source["actions"];
  pos:{row:number;end:number;col:number;right:number;address:string};
  change:(next:DynamicTable)=>void;
  history:(undo:boolean)=>void;
};
type Props=Records&Pick<Source,"viewport"|"moveCells"|"clipboardKey"|"grid"|"tableLabel"|"preparePaste"|"extraStyle"|"resolveInput"|"initialCell">&{
  userId?:string|null;extraToolbar?:ReactNode;
  onChange:(table:DynamicTable)=>void;
  fileActions?:Source["actions"];editActions?:Source["actions"];
  onHistory?:(undo:boolean)=>void;
  historyKey?:string|number;externalEdit?:{before:DynamicTable}|null;
  protectedColumns?:readonly string[];allowColumnSettings?:boolean;allowArchive?:boolean;
  onDeleteRows?:(rows:TableRow[],remove:()=>void)=>void;
  renderDisplay?:(cell:Cell)=>ReactNode;renderCell?:(cell:Cell)=>ReactNode;
  renderReference?:(column:TableColumn,id:string,label:string)=>ReactNode;
  rowDecorations?:Record<string,readonly string[]>;rowAnchorPrefix?:string;
  active?:boolean;
  renderRibbon?:(controls:WorkbookControls)=>ReactNode;
  onSelection?:(pos:WorkbookControls["pos"])=>void;
  finishRef?:{current:(()=>Promise<void>)|null};
  zoomPercent?:number;
};
function makeHistory(scope:Props["historyKey"]){
  const past:DynamicTable[]=[],future:DynamicTable[]=[];
  return {
    scope,
    remember(before:DynamicTable){
      if(past.length===50)past.shift();
      past.push(before);future.length=0;
    },
    move(undo:boolean,current:DynamicTable,apply:(next:DynamicTable)=>void){
      const from=undo?past:future,to=undo?future:past;
      const next=from.at(-1);
      if(!next)return;
      apply(next);from.pop();to.push(current);
    },
  };
}
export function RecordWorkbook(p:Props){

  const {table,mode="design",allowColumnSettings=mode==="design",registry=defaultColumnRegistry}=p;
  const host=useRef<HTMLDivElement>(null),controller=useRef<ReturnType<typeof startRecords>|null>(null);
  const [error,setFrameError]=useState(""),[revision,reload]=useState(0);
  function setError(message:string){
    if(p.renderRibbon&&message)toast.error(message);
    else setFrameError(message);
  }
  const [pos,setPos]=useState({row:0,end:0,col:0,right:0,address:"A2"});
  const [merge,chooseMerge]=useState<{normal:string|number|null;sum:number;apply:(mode:"normal"|"sum")=>void}|null>(null);
  const [dialog,open]=useState<"goto"|"cell"|"new"|"rename"|"archive"|"group"|null>(null);
  const [destination,go]=useState<{row:number;col:number;stay?:boolean}|null>(null);
  const [headings,setHeadings]=useState(true);
  const [print,setPrint]=useState(false);
  const onSelection=p.onSelection;
  useEffect(()=>{if(!p.viewport||controller.current)onSelection?.(pos);},[pos,onSelection,p.viewport]);
  const {remember,move}=useMemo(()=>makeHistory(p.historyKey),[p.historyKey]);
  const external=useRef(p.externalEdit);
  const row=table.rows[pos.row],column=table.columns[pos.col],type=column&&registry.get(column.type);
  const writable=mode!=="read";
  const editable=writable&&row&&column&&!locked(p,row,column);
  function report(e:unknown){setError(e instanceof Error?e.message:"변경 내용을 확인하세요.");}
  function change(next:DynamicTable){
    if(!writable||next===table)return;
    p.onChange(normalizePresentation(calculateColumns(next,p.calculated)));
    if(!p.onHistory)remember(table);
    setError("");
  }
  function history(undo:boolean){
    if(!writable)return;
    if(p.onHistory)return p.onHistory(undo);
    try{move(undo,table,next=>{

      p.onChange(next);
    });setError("");}catch(e){report(e);}
  }
  const references=p.references?.[column?.type]??[];
  const cell:Cell|undefined=row&&type?{row,column,type,references,value:row.cells[column.id]??type.empty(),
    change:value=>{if(editable)change(writeCell(table,row.id,column.id,value,registry));}}:undefined;
  const actions:Source["actions"]=[];
  function add(label:string,run:()=>void){
    actions.push({label,run:()=>{try{run();}catch(e){report(e);}}});
  }
  if(!p.renderRibbon)add("셀 이동",()=>open("goto"));
  if(!p.renderRibbon)add("셀 상세",()=>{
    if(!cell)throw Error("먼저 입력 행을 선택하세요.");
    open("cell");
  });
  if(writable&&p.allowRows){
    if(!p.renderRibbon)add("행 추가",()=>{
      if(table.rows.length>=(p.maxRows??500))throw Error("추가 가능한 행 수를 초과했습니다.");
      change(addRow(table,crypto.randomUUID()));
      go({row:table.rows.length,col:0});
    });
    if(!p.renderRibbon)add("행 삭제",()=>{
      if(!row)throw Error("삭제할 행을 선택하세요.");
      const rows=table.rows.slice(pos.row,pos.end+1);
      const remove=()=>change(rows.reduce((t,r)=>p.allowArchive===false?{...t,rows:t.rows.filter(x=>x.id!==r.id)}:archiveRow(t,r.id),table));
      if(p.onDeleteRows)p.onDeleteRows(rows,remove);
      else void confirmDialog("선택한 "+rows.length+"행을 삭제할까요?").then(ok=>{if(ok)remove();});
    });
    if(p.allowArchive!==false||allowColumnSettings)add("셀 병합·해제",()=>{
      if(pos.row<0||pos.end>=(p.maxRows??500)||(!p.renderRibbon&&(!row||pos.end>=table.rows.length)))throw Error("자료 행만 선택하세요.");
      let target=table;
      while(target.rows.length<=pos.end)target=addRow(target,crypto.randomUUID());
      const area={top:pos.row,bottom:pos.end,left:pos.col,right:pos.right};
      const inspection=inspectTableMerge(target,area,{
        lockedColumns:new Set([...p.derivedIds??[],...Object.keys(p.calculated??{})]),
        allowHorizontal:ids=>!!p.grid||!ids.some(id=>p.protectedColumns?.includes(id)),
      });
      if(!inspection.allowed)throw Error(inspection.reason);
      if(inspection.isUnmerge){change(unmergeCells(target,area));go({row:pos.row,col:pos.col,stay:true});return;}
      const apply=(mode:"normal"|"sum")=>{change(mergeTableCells(target,area,mode));go({row:pos.row,col:pos.col,stay:true});};
      const pref=getMergePreference(p.userId);
      if(!inspection.canSum)return apply("normal");
      if(pref!=="ask")return apply(pref);
      chooseMerge({normal:inspection.normalPreview,sum:inspection.sumPreview??0,apply});
    });
  }
  if(writable&&allowColumnSettings){
    add("상위 헤더",()=>open("group"));
    add("열 추가",()=>open("new"));
    function checkColumn(){
      if(!column||p.protectedColumns?.includes(column.id))throw Error("필수 열은 변경할 수 없습니다.");
    }
    add("열 설정",()=>{checkColumn();open("rename");});
    add("열 삭제",()=>{
      checkColumn();
      if(table.columns.length===1)throw Error("최소 한 열이 필요합니다.");
      void confirmDialog(column.name+" 열을 삭제할까요?").then(ok=>{if(ok)change(archiveColumn(table,column.id));});
    });
  }
  if(writable&&(allowColumnSettings||p.allowArchive!==false))add("보관함",()=>open("archive"));
  actions.push(...p.fileActions??[],...writable?p.editActions??[]:[]);
  const source:Source={...p,headings,customRibbon:!!p.renderRibbon,actions,change,history,error:setError,select:(row,end,col,right,address)=>setPos({row,end,col,right,address})};
  const latest=useRef(source);
  const signature=JSON.stringify([headings,mode,table.columns,actions.map(a=>a.label),p.allowRows?Math.max(p.renderRibbon?3:0,Math.floor(table.rows.length/32)):table.rows.length,p.maxRows]);
  useLayoutEffect(()=>{
    if(p.externalEdit!==external.current){
      external.current=p.externalEdit;
      if(p.externalEdit)remember(p.externalEdit.before);
    }
    latest.current=source;
    if(controller.current&&host.current?.childElementCount)controller.current.sync(source);
  });
  useLayoutEffect(()=>{
    const ref=p.finishRef;
    if(!ref)return;
    ref.current=async()=>{await controller.current?.finish();};
    return ()=>{ref.current=null;};
  },[p.finishRef]);
  useEffect(()=>{
    if(!destination)return;
    let frame=0;
    const moveToDestination=()=>{
      if(!controller.current){frame=requestAnimationFrame(moveToDestination);return;}
      controller.current.focus(destination.row,destination.col,!destination.stay);
      go(null);
    };
    if(controller.current)moveToDestination();
    else frame=requestAnimationFrame(moveToDestination);
    return ()=>cancelAnimationFrame(frame);
  },[destination]);
  const [readyKey,setReadyKey]=useState("");
  const sessionKey=revision+":"+signature;
  useEffect(()=>{
    let active=true;
    if(host.current)void import("@/lib/sheet-engine/records").then(({startRecords})=>{
      if(active&&host.current){
        controller.current=startRecords(host.current,latest.current);
        setReadyKey(sessionKey);
      }
    }).catch(()=>{if(active){go(null);setReadyKey(sessionKey);setFrameError("엑셀 편집기를 열지 못했습니다. 입력한 내용은 유지됩니다.");}});
    return ()=>{active=false;controller.current?.dispose();controller.current=null;};
  },[revision,signature,sessionKey]);
  useEffect(()=>{
    const before=()=>flushSync(()=>setPrint(true)),after=()=>setPrint(false);
    window.addEventListener("beforeprint",before);window.addEventListener("afterprint",after);
    return ()=>{window.removeEventListener("beforeprint",before);window.removeEventListener("afterprint",after);};
  },[]);
  if(p.active===false&&dialog)open(null);
  useEffect(()=>{
    if(p.zoomPercent && readyKey===sessionKey) void controller.current?.zoom(p.zoomPercent);
  },[p.zoomPercent,readyKey,sessionKey]);
  const preview=dialog==="cell"&&cell?p.renderDisplay?.(cell):undefined;
  const custom=dialog==="cell"&&cell&&editable?p.renderCell?.(cell):undefined;
  return <>
    {merge&&<MergeModeModal open userId={p.userId} normalPreview={merge.normal} sumPreview={merge.sum}
      onSelect={mode=>{chooseMerge(null);merge.apply(mode);}} onCancel={()=>chooseMerge(null)}/>}
    {p.renderRibbon?.({headings,toggleHeadings:()=>setHeadings(v=>!v),actions,pos,change:next=>{change(next);if(writable&&Reflect.get(next,"sizes")!==Reflect.get(table,"sizes")){go({row:pos.row,col:pos.col,stay:true});reload(n=>n+1);}},history})}
    {p.extraToolbar&&<div role="toolbar" aria-label="시트 작업" className="workbook-actions no-print">{p.extraToolbar}</div>}
    {table.columns.length?<WorkbookFrame key={signature} host={host} label={p.tableLabel??"엑셀 편집기"}
      error={error} address={pos.address} clear={()=>setError("")} revision={revision} ready={readyKey===sessionKey}
      retry={()=>{setError("");reload(n=>n+1);}}/>:writable&&allowColumnSettings&&<Button onClick={()=>open("new")}>열 추가</Button>}
    <span className="sr-only" aria-live="polite" aria-label="선택한 셀 내용">
      {column&&[column.options.appearance?.group,column.name,row?display(p,row,column):""].filter(v=>v!=null&&v!=="").join(" · ")}
    </span>
    {p.active!==false&&dialog&&<Modal open trackFormChanges={dialog!=="cell"||!custom} title={dialog==="goto"?"셀 이동":dialog==="group"?"상위 헤더":dialog==="cell"?column.name+" · "+pos.address:dialog==="new"?"열 추가":dialog==="archive"?"보관함":"열 설정"} onOpenChange={v=>{if(!v)open(null);}}>
      {error&&<p role="alert">{error}</p>}
      {dialog==="goto"&&<form className="workbook-cell" onSubmit={e=>{
        e.preventDefault();
        const data=new FormData(e.currentTarget);
        const i=Number(data.get("row"))-1,j=Number(data.get("column"));
        open(null);
        go({row:i,col:j});
      }}>
        <label>자료 행 번호<input name="row" type="number" min={1} required
          max={Math.max(1,table.rows.length+(writable&&p.allowRows&&table.rows.length<(p.maxRows??500)?1:0))}
          defaultValue={row?pos.row+1:1}/></label>
        <label>이동할 열<select name="column" defaultValue={pos.col}>
          {table.columns.map((c,j)=><option key={c.id} value={j}>{c.name}</option>)}
        </select></label>
        <Button type="submit">이동</Button>
      </form>}
      {dialog==="cell"&&cell&&<>
        {preview}
        {custom??(editable?<form className="workbook-cell" onSubmit={e=>{
          e.preventDefault();
          try{change(applyWrites(p,[{row:pos.row,column:pos.col,text:String(new FormData(e.currentTarget).get("value"))}]));open(null);}catch(e){report(e);}
        }}>
          <textarea name="value" aria-label={column.name} defaultValue={display(p,row,column)}/>
          <Button type="submit">적용</Button>
        </form>:preview==null?<p>{display(p,row,column)}</p>:null)}
        {isReference(cell.value)&&cell.value.ids.map(id=><div key={id}>{p.renderReference?.(column,id,references.find(r=>r.id===id)?.label??id)}</div>)}
        {p.rowDecorations?.[row.id]?.join(" · ")}
      </>}
      {dialog==="group"&&<form className="workbook-cell" onSubmit={event=>{
        event.preventDefault();
        const data=new FormData(event.currentTarget);
        try{
          change({...table,columns:setColumnGroup(table.columns,Number(data.get("start")),Number(data.get("end")),String(data.get("label")))});
          open(null);
        }catch(e){report(e);}
      }}>
        {["start","end"].map((key,i)=><label key={key}>{i?"끝 열":"시작 열"}<select name={key} defaultValue={pos.col}>
          {table.columns.map((c,j)=><option key={c.id} value={j}>{c.name}</option>)}
        </select></label>)}
        <label>상위 헤더 이름<input name="label" maxLength={80} defaultValue={column?.options.appearance?.group??""}/></label>
        <p>이름을 비우고 적용하면 지정한 범위의 상위 헤더가 해제됩니다.</p>
        <Button type="submit">적용</Button>
      </form>}
      {(dialog==="new"||dialog==="rename")&&<form className="workbook-cell" onSubmit={e=>{
        e.preventDefault();
        const form=new FormData(e.currentTarget),name=String(form.get("name")).trim();
        const kind=registry.get(String(form.get("type")));
        if(!name||!kind)return;
        const options={...dialog==="rename"?column.options:{},...kind.editor==="select"?{choices:String(form.get("choices")).split(",").map(v=>v.trim()).filter(Boolean)}:{}};
        try{
          change(dialog==="rename"?updateColumn(table,column.id,{name,options}):addColumn(table,{id:crypto.randomUUID(),name,type:kind.id,typeVersion:kind.version,width:150,options}));
          open(null);
        }catch(e){report(e);}
      }}>
        <label>열 이름<input name="name" required defaultValue={dialog==="rename"?column.name:""}/></label>
        <label>입력 유형<select name="type" defaultValue={dialog==="rename"?column.type:"text"}>
          {[...registry.values()].filter(t=>dialog==="new"||t.id===column.type).map(t=><option key={t.id} value={t.id}>{t.label}</option>)}
        </select></label>
        <label>선택형 항목 (쉼표로 구분)<input name="choices" defaultValue={dialog==="rename"?column.options.choices?.join(", "):""}/></label>
        <Button type="submit">적용</Button>
      </form>}
      {dialog==="archive"&&<>
        {!table.retiredRows.length&&!table.retiredColumns.length&&<p>보관된 항목이 없습니다.</p>}
        {table.retiredRows.map((r,i)=><Button key={r.id} onClick={()=>change(restoreRow(table,r.id))}>{i+1}행 복원</Button>)}
        {allowColumnSettings&&table.retiredColumns.map(c=><Button key={c.id} onClick={()=>change(restoreColumn(table,c.id))}>{c.name} 열 복원</Button>)}
      </>}
    </Modal>}
    {print&&<table className="workbook-print"><thead><tr>{table.columns.map(c=><th key={c.id}>{c.name}</th>)}</tr></thead>
      <tbody>{[...table.rows,...p.summaryRows??[]].map(r=><tr key={r.id}>{table.columns.map(c=><td key={c.id}>{display(p,r,c)}</td>)}</tr>)}</tbody>
    </table>}
  </>;
}
