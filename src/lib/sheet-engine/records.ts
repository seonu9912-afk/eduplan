import {DataValidationRenderMode,UndoCommand,RedoCommand,type IWorksheetData} from "@univerjs/core";
import {SetRangeValuesMutation,type ISetRangeValuesMutationParams} from "@univerjs/sheets";
import {presentationIndex} from "../dynamic-table-presentation";
import {headerRuns} from "../dynamic-column-appearance";
import {mountWorkbook} from "./workbook";
import {applyWrites,display,locked,type Records,type Write} from "./records-model";
import {parseTSV} from "../dynamic-table-clipboard";
import type {DynamicTable} from "../dynamic-table";

type Action={label:string;run:()=>void;disabled?:boolean};
export type Source=Records&{
  tableLabel?:string;
  preparePaste?:(matrix:string[][],left:number)=>string[][];
  actions:Action[];
  change:(table:DynamicTable)=>void;
  history:(undo:boolean)=>void;
  error:(message:string)=>void;
  select:(row:number,end:number,col:number,right:number,address:string)=>void;
};
const forbidden=/^sheet\.(command|mutation)\.(insert-|remove-(rows?|col|sheet)|move-(range|rows|columns)|reorder-|set-worksheet-(column|row)-count|add-worksheet-merge|copy-sheet|delete-|shift-)/;
export function capacity(p:Records){
  return Math.max(1,p.table.rows.length,p.allowRows?Math.min(p.maxRows??500,Math.ceil((p.table.rows.length+1)/32)*32):0);
}
function values(p:Source){
  const {columns,rows}=p.table;
  const layout=presentationIndex(p.table);
  const body=Array.from({length:capacity(p)},(_,i)=>rows[i]);
  const header=[columns.map(col=>col.name)];
  if(headerRuns(columns).length)header.unshift(columns.map(col=>col.options.appearance?.group||col.name));
  return [...header,...[...body,...p.summaryRows??[]].map(row=>
    columns.map(col=>row?layout.sumValue(row.id,col.id)??display(p,row,col):""))];
}

export function startRecords(host:HTMLElement,initial:Source){
  let p=initial,shown=values(p);
  const count=capacity(p),cols=p.table.columns;
  const groups=headerRuns(cols),offset=groups.length?2:1;
  const headerMerges=groups.flatMap(g=>g.label?
    (g.span>1?[{startRow:0,endRow:0,startColumn:g.start,endColumn:g.start+g.span-1}]:[]):
    Array.from({length:g.span},(_,j)=>({startRow:0,endRow:1,startColumn:g.start+j,endColumn:g.start+j})));
  const cellData:IWorksheetData["cellData"]={};
  for(const [i,line] of shown.entries()){
    const band=i<offset||i>=count+offset;
    cellData[i]={};
    for(const [j,v] of line.entries()){
      const row=p.table.rows[i-offset],col=cols[j];
      const computed=row?locked(p,row,col):p.derivedIds?.includes(col.id)||p.calculated?.[col.id];
      const auto=row&&row.cells[col.id]==null&&v!=="";
      const bg=band?(i>=offset?"#DFE7EF":!i&&groups.length?"#D7DBE0":"#E5E7EB"):computed&&p.mode!=="read"?"#EFF4F8":"";
      cellData[i][j]={v:v===""?null:v,s:{ff:"Pretendard",bl:band?1:0,vt:2,ht:band?2:typeof v==="number"?3:1,tb:3,
        ...(bg?{bg:{rgb:bg},cl:{rgb:"#263445"}}:auto?{cl:{rgb:"#697A8E"}}:{})}};
    }
  }
  const name=p.tableLabel??"학교 업무";
  const previous=document.activeElement;
  const session=mountWorkbook(host,{id:crypto.randomUUID(),name,sheetOrder:["records"],sheets:{records:{
    id:"records",name,rowCount:shown.length,columnCount:cols.length,cellData,
    mergeData:[...headerMerges,...(p.table.presentation?.merges??[]).flatMap(m=>{
      const col=cols.findIndex(c=>c.id===m.columnId);
      const start=p.table.rows.findIndex(r=>r.id===m.rowIds[0]);
      if(start<0||col<0||!m.rowIds.every((id,i)=>p.table.rows[start+i]?.id===id))return [];
      const span=m.columnIds??[m.columnId];
      if(!span.every((id,i)=>cols[col+i]?.id===id))return [];
      return [{startColumn:col,endColumn:col+span.length-1,startRow:start+offset,endRow:start+offset+m.rowIds.length-1}];
    })],
    columnData:cols.map(c=>({w:c.width,custom:{key:c.id}})),defaultRowHeight:35,defaultColumnWidth:140,
    freeze:{startRow:offset,startColumn:-1,xSplit:0,ySplit:offset},
  }}},true);
  const {book,api,handles}=session;
  const sheet=book.getActiveSheet();
  let disposed=false,internal=false,timer:ReturnType<typeof setTimeout>|undefined;
  const dirty=new Map<string,{row:number;column:number}>();
  function sync(next:Source,force=false){
    const unchanged=next.table===p.table&&next.references===p.references&&next.summaryRows===p.summaryRows;
    p=next;
    if(disposed||timer||(!force&&unchanged&&!dirty.size))return;
    const matrix=values(p),cells:IWorksheetData["cellData"]={};
    for(const [i,line] of matrix.entries())for(const [j,v] of line.entries()){
      if(!force&&v===shown[i]?.[j])continue;
      (cells[i]??={})[j]={v:v===""?null:v,f:null,p:null};
    }
    if(Object.keys(cells).length){
      internal=true;
      try{api.syncExecuteCommand(SetRangeValuesMutation.id,{unitId:book.getId(),subUnitId:sheet.getSheetId(),cellValue:cells});}
      finally{internal=false;}
    }
    shown=matrix;
  }
  function fail(error:unknown){
    p.error(error instanceof Error?error.message:"입력값을 확인하세요.");
    sync(p,true);
  }
  function commit(writes:Write[]){
    const table=applyWrites(p,writes);
    if(table!==p.table){p.change(table);sync({...p,table});}
    p.error("");
  }
  function flush(){
    clearTimeout(timer);timer=undefined;
    if(!dirty.size||disposed)return;
    try{
      const data=book.save().sheets.records?.cellData;
      const writes=[...dirty.values()].map(({row,column})=>{
        const cell=data?.[row]?.[column];
        if(cell?.f||cell?.si)throw Error("값만 입력할 수 있습니다.");
        if(row<offset||row>=count+offset)throw Error("머리글과 합계는 편집할 수 없습니다.");
        const text=cell?.p?.body?.dataStream?.replace(/\r?\n$/,"").replace(/\r/g,"\n")??String(cell?.v??"");
        shown[row][column]=text;
        return {row:row-offset,column,text};
      });
      commit(writes);
      sync(p);
    }catch(error){fail(error);}
    finally{dirty.clear();}
  }
  function paste(event:ClipboardEvent){
    if(disposed||book.isCellEditing()||event.defaultPrevented||p.mode==="read")return;
    const text=event.clipboardData?.getData("text/plain"),a=sheet.getActiveRange()?.getRange();
    if(!a||!text||!(event.target instanceof Node)||!host.contains(event.target))return;
    event.preventDefault();event.stopImmediatePropagation();
    flush();
    try{
      const lines=parseTSV(text);
      const matrix=p.preparePaste?.(lines,a.startColumn)??lines;
      if(a.startRow<offset||a.startRow>=count+offset)throw Error("입력할 행을 선택하세요.");
      commit(matrix.flatMap((line,i)=>line.map((text,j)=>({row:a.startRow-offset+i,column:a.startColumn+j,text}))));
    }catch(e){fail(e);}
  }
  function shortcuts(e:KeyboardEvent){
    if(disposed||book.isCellEditing()||e.isComposing||e.altKey||!(e.ctrlKey||e.metaKey))return;
    if(!(e.target instanceof Element)||!host.contains(e.target)||e.target.closest("input,textarea"))return;
    const key=e.key.toLowerCase();
    if(key!=="z"&&key!=="y")return;
    e.preventDefault();e.stopImmediatePropagation();
    flush();p.history(key==="z"&&!e.shiftKey);
  }
  function select(){
    const range=sheet.getActiveRange(),a=range?.getRange();
    if(a&&range)p.select(a.startRow-offset,a.endRow-offset,a.startColumn,a.endColumn,range.getA1Notation());
  }
  try{
    if(p.mode==="read")book.setEditable(false);
    else for(const [j,c] of cols.entries()){
      const choices=c.options.choices;
      if(!choices?.length)continue;
      const rule=api.newDataValidation().requireValueInList(choices,!!c.options.multiple,true)
        .setAllowInvalid(true).setOptions({renderMode:DataValidationRenderMode.ARROW}).build();
      sheet.getRange(offset,j,count,1).setDataValidation(rule);
    }
    session.menu.mergeMenu({ribbon:{"ribbon.start":{title:"홈",order:1},
      "ribbon.records":{title:"업무",order:2,"ep.records":{}}}});
    p.actions.forEach(({label},index)=>api.createMenu({id:"eduplan.record"+index,title:label,tooltip:label,action:()=>{
      if(disposed)return;
      flush();
      const action=p.actions[index];
      if(action&&!action.disabled)action.run();
    }}).appendTo("ep.records"));
    session.clearHistory();
    handles.push(book.onSelectionChange(select),api.addEvent(api.Event.BeforeCommandExecute,e=>{
      if(internal||disposed)return;
      if((e.id===UndoCommand.id||e.id===RedoCommand.id)&&!book.isCellEditing()){
        e.cancel=true;flush();p.history(e.id===UndoCommand.id);
      }else if(forbidden.test(e.id)){
        e.cancel=true;p.error("행과 열 변경은 업무 탭에서 선택하세요.");
      }
    }),api.onCommandExecuted(cmd=>{
      if(disposed||internal||cmd.id!==SetRangeValuesMutation.id)return;
      const cells=(cmd.params as ISetRangeValuesMutationParams).cellValue;
      for(const [i,row] of Object.entries(cells??{}))for(const [j,cell] of Object.entries(row??{})){
        if(!cell||typeof cell==="object"&&("v" in cell||"p" in cell||"f" in cell))
          dirty.set(i+":"+j,{row:Number(i),column:Number(j)});
      }
      if(dirty.size)timer??=setTimeout(flush,0);
    }));
    window.addEventListener("paste",paste,true);
    window.addEventListener("keydown",shortcuts,true);
    const restore=()=>{
      if(!disposed&&previous instanceof HTMLElement&&previous!==document.body&&previous.isConnected
        &&!host.contains(previous)&&host.contains(document.activeElement))previous.focus({preventScroll:true});
    };
    const frame=requestAnimationFrame(restore);
    sheet.setActiveRange(sheet.getRange(offset,0,1,1));
    select();restore();
    function focus(row:number,col:number){
      if(disposed||row<0||row>=count||col<0||col>=cols.length)return;
      sheet.setActiveRange(sheet.getRange(row+offset,col,1,1));
      sheet.scrollToCell(row+offset,col);
      select();
    }
    return {sync,focus,dispose(){
      disposed=true;clearTimeout(timer);cancelAnimationFrame(frame);
      window.removeEventListener("keydown",shortcuts,true);
      window.removeEventListener("paste",paste,true);
      session.dispose();
    }};
  }catch(error){session.dispose();throw error;}
}
