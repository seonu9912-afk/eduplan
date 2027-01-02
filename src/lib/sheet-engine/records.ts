import {colors} from "../lab/marks";
import {LifecycleStages,DataValidationRenderMode,UndoCommand,RedoCommand,type IStyleData,type IWorksheetData} from "@univerjs/core";
import {serializeListOptions,deserializeListOptions,AddWorksheetMergeMutation,RemoveWorksheetMergeMutation,SetRangeValuesMutation,type ISetRangeValuesMutationParams} from "@univerjs/sheets";
import {presentationIndex,stylePalette,type CellStyle,tablePresentationSchema} from "../dynamic-table-presentation";
import {headerRuns} from "../dynamic-column-appearance";
import {mountWorkbook} from "./workbook";
import {applyWrites,display,locked,type Records,type Write} from "./records-model";
import {parseTSV} from "../dynamic-table-clipboard";
import type {DynamicTable} from "../dynamic-table";

type Action={label:string;run:(count?:number)=>void;disabled?:boolean};
export type Source=Records&{
  viewport?:{current:{sheetViewStartRow:number;sheetViewStartColumn:number;offsetX:number;offsetY:number}|null};
  moveCells?:(a:{row:number;col:number},b:{row:number;col:number})=>void;
  clipboardKey?:(key:string)=>boolean;
  resolveInput?:(write:Write)=>boolean;
  initialCell?:{row:number;col:number};
  grid?:import("../lab/layout").GridLayout;
  headings?:boolean;customRibbon?:boolean; zoomPercent?:number;
  extraStyle?:(table:DynamicTable,row:string,col:string)=>IStyleData|undefined;
  tableLabel?:string;allowArchive?:boolean;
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
type Sized=DynamicTable & {sizes?:{rows:Record<number,number>;cols:Record<number,number>}};
function extent(p:Source){return p.moveCells?capacity(p):p.customRibbon?Math.max(128,capacity(p),...Object.keys((p.table as Sized).sizes?.rows??{}).map(Number)):capacity(p);}
function values(p:Source){
  const {columns,rows}=p.table;
  const layout=presentationIndex(p.table);
  const body=Array.from({length:extent(p)},(_,i)=>rows[i]);
  const header=[columns.map(col=>col.name)];
  if(headerRuns(columns).length)header.unshift(columns.map(col=>col.options.appearance?.group||col.name));
  return [...p.grid?.heads??header,...[...body,...p.summaryRows??[]].map(row=>
    columns.map(col=>{
      if(!row)return "";
      const value=row.cells[col.id];
      if(col.type==="select"&&col.options.multiple&&Array.isArray(value))
        return value.length?serializeListOptions(value):"";
      return layout.sumValue(row.id,col.id)??display(p,row,col);
    }))];
}

function styleData(style:CellStyle,numeric:boolean):IStyleData{
  return {
    bl:style.bold?1:0,ul:{s:style.underline?1:0},
    ht:style.h==="center"?2:style.h==="right"?3:style.h==="left"?1:numeric?3:1,
    vt:style.v==="top"?1:style.v==="bottom"?3:2,
    cl:style.color?{rgb:stylePalette[style.color]}:null,
  };
}
function applyFormats(table:DynamicTable,changes:Map<string,CellStyle>){
  if(!changes.size)return table;
  const prior=table.presentation??{merges:[],styles:[]};
  const styles=prior.styles.filter(s=>!changes.has(JSON.stringify([s.rowId,s.columnId])));
  for(const [key,style] of changes){
    const [rowId,columnId]=JSON.parse(key);
    styles.push({rowId,columnId,style});
  }
  const parsed=tablePresentationSchema.safeParse({...prior,styles});
  if(!parsed.success)throw Error("셀 서식은 최대 2,000개까지 저장할 수 있습니다.");
  return {...table,presentation:parsed.data};
}
export function startRecords(host:HTMLElement,initial:Source){
  let p=initial,shown=values(p);
  const count=extent(p),cols=p.table.columns;
  const groups=headerRuns(cols),offset=p.grid?.heads.length??(groups.length?2:1);
  const headerMerges=p.grid?.spans??groups.flatMap(g=>g.label?
    (g.span>1?[{startRow:0,endRow:0,startColumn:g.start,endColumn:g.start+g.span-1}]:[]):
    Array.from({length:g.span},(_,j)=>({startRow:0,endRow:1,startColumn:g.start+j,endColumn:g.start+j})));
  let layout=presentationIndex(p.table);
  function theme(i:number,j:number){
    const base=p.grid?.style(i,j);
    if(!base)return {};
    const r=p.table.rows[i-offset],c=cols[j];
    const manual=r&&layout.style(r.id,c.id);
    if(manual?.h)delete base.ht;
    if(manual?.v)delete base.vt;
    if(manual?.color)delete base.cl;
    if(manual?.bold!=null)delete base.bl;
    return base;
  }
  const cellData:IWorksheetData["cellData"]={};
  for(const [i,line] of shown.entries()){
    const band=i<offset||i>=count+offset;
    cellData[i]={};
    for(const [j,v] of line.entries()){
      const row=p.table.rows[i-offset],col=cols[j];
      if(p.customRibbon&&!row&&!col.name)continue;
      const computed=row?locked(p,row,col):p.derivedIds?.includes(col.id)||p.calculated?.[col.id];
      const auto=row&&row.cells[col.id]==null&&v!=="";
      const bg=p.customRibbon&&!col.name&&i<offset?"":band?(i>=offset?"#DFE7EF":!i&&groups.length?"#D7DBE0":"#E5E7EB"):computed&&p.mode!=="read"?"#EFF4F8":"";
      cellData[i][j]={v:v===""?null:v,s:{ff:"Pretendard",...(p.customRibbon?{fs:12}:{}),bl:band?1:0,vt:2,ht:band?2:typeof v==="number"?3:1,tb:3,
        ...(row?styleData({...col.options.appearance?.style,...layout.style(row.id,col.id)},typeof v==="number"):{}),

        ...(bg?{bg:{rgb:bg},cl:{rgb:"#263445"}}:auto?{cl:{rgb:"#697A8E"}}:{}),
        ...theme(i,j),...(row && p.extraStyle?.(p.table,row.id,col.id))}};
    }
  }
  function bodyMerges(table:DynamicTable){
    return (table.presentation?.merges??[]).flatMap(m=>{
      const col=cols.findIndex(c=>c.id===m.columnId);
      const start=table.rows.findIndex(r=>r.id===m.rowIds[0]);
      if(start<0||col<0||!m.rowIds.every((id,i)=>table.rows[start+i]?.id===id))return [];
      const span=m.columnIds??[m.columnId];
      if(!span.every((id,i)=>cols[col+i]?.id===id))return [];
      return [{startColumn:col,endColumn:col+span.length-1,startRow:start+offset,endRow:start+offset+m.rowIds.length-1}];
    });
  }
  let merges=bodyMerges(p.table);
  const name=p.tableLabel??"학교 업무";
  const previous=document.activeElement;
  const sizes=(p.table as Sized).sizes;
  const rowData:IWorksheetData["rowData"]={};
  p.grid?.heights.forEach((h,i)=>{rowData[i]={h,ia:0};});
  if(p.customRibbon)for(const [index,h] of Object.entries(sizes?.rows??{}))rowData[Number(index)]={h,ia:0};
  const session=mountWorkbook(host,{id:crypto.randomUUID(),name,sheetOrder:["records"],sheets:{records:{
    ...(initial.zoomPercent ? {zoomRatio:initial.zoomPercent/100} : {}),
    id:"records",name,rowCount:shown.length,columnCount:cols.length,cellData,
    mergeData:[...headerMerges,...merges],
    ...(p.customRibbon ? {rowHeader:{width:36,hidden:p.headings===false?1:0},columnHeader:{height:22,hidden:p.headings===false?1:0}} : {}),
    rowData,columnData:cols.map((c,i)=>({w:p.customRibbon?(sizes?.cols[i]??Math.round(c.width*0.8)):c.width,custom:{key:c.id}})),
    defaultRowHeight:p.grid?.rowHeight??(p.grid?27:p.customRibbon?40:35),defaultColumnWidth:140,
    freeze:{startRow:offset,startColumn:p.grid?.freeze||-1,xSplit:p.grid?.freeze??0,ySplit:offset},
  }}},true,p.customRibbon);
  const {book,api,handles}=session;
  const sheet=book.getActiveSheet();
  // Paint at the sheet's own coordinates so scrolling, frozen panes and zoom stay aligned.
  if(p.grid?.markers)handles.push(api.getSheetHooks().onCellRender([{
    drawWith(ctx,{row,col,primaryWithCoord:cell}){
      const data=p.grid?.markers?.(row-offset,col);
      if(!data||!cell||(!data.locked&&!data.marks.length))return;
      const {startX,startY,endX}=cell;
      ctx.save();
      const size=Math.min(12,Math.floor((endX-startX-3)/(data.marks.length+Number(data.locked)||1))-1);
      if(size<4){ctx.restore();return;}
      ctx.font="bold "+Math.min(9,size-1)+"px sans-serif";
      ctx.textAlign="center";ctx.textBaseline="middle";
      data.marks.forEach((mark,index)=>{
        const x=startX+2+index*(size+1);
        ctx.fillStyle=colors[mark];ctx.fillRect(x,startY+2,size,size);
        ctx.fillStyle="#fff";ctx.fillText(mark,x+size/2,startY+2+size/2);
      });
      if(data.locked){
        const x=endX-size-2,y=startY+2;
        ctx.strokeStyle="#64748b";ctx.lineWidth=1.2;
        ctx.strokeRect(x+1,y+size*.42,size-2,size*.52);
        ctx.beginPath();ctx.arc(x+size/2,y+size*.42,size*.26,Math.PI,0);ctx.stroke();
      }
      ctx.restore();
    }
  }]));

  let disposed=false,internal=false,timer:ReturnType<typeof setTimeout>|undefined;
  const dirty=new Map<string,{row:number;column:number;value:boolean;format:boolean}>();
  function sync(next:Source,force=false){
    const previousExtra=p.extraStyle;
    const unchanged=next.extraStyle===previousExtra&&next.table===p.table&&next.references===p.references&&next.summaryRows===p.summaryRows;
    const before=p.table;
    p=next;
    if(disposed||timer||(!force&&unchanged&&!dirty.size))return;
    const previousLayout=layout;
    layout=presentationIndex(p.table);
    const matrix=values(p),cells:IWorksheetData["cellData"]={};
    for(const [i,line] of matrix.entries())for(const [j,v] of line.entries()){
      const row=p.table.rows[i-offset],old=before.rows[i-offset],col=cols[j];
      const style=row&&layout.style(row.id,col.id);
      const prior=old&&previousLayout.style(old.id,col.id);
      const extra=row&&p.extraStyle?.(p.table,row.id,col.id);
      const oldExtra=old&&previousExtra?.(before,old.id,col.id);
      const format=(!!p.grid&&before!==p.table||style!==prior||JSON.stringify(extra)!==JSON.stringify(oldExtra)||force)&&(row||old);
      if(!format&&!force&&v===shown[i]?.[j])continue;
      (cells[i]??={})[j]={v:v===""?null:v,f:null,p:null,
        ...(format?{s:{...(p.customRibbon?{ff:"Pretendard",fs:12,it:0,bg:null,bd:{},tb:3}:{}),...styleData({...col.options.appearance?.style,...style},typeof v==="number"),...(p.grid?{n:null}:{}),...theme(i,j),...extra}}:{})};
    }
    const updated=bodyMerges(p.table);
    const changed=JSON.stringify(merges)!==JSON.stringify(updated);
    if(changed||Object.keys(cells).length){
      internal=true;
      const ids={unitId:book.getId(),subUnitId:sheet.getSheetId()};
      try{
        if(changed&&merges.length)api.syncExecuteCommand(RemoveWorksheetMergeMutation.id,{...ids,ranges:merges});
        if(Object.keys(cells).length)api.syncExecuteCommand(SetRangeValuesMutation.id,{...ids,cellValue:cells});
        if(changed&&updated.length)api.syncExecuteCommand(AddWorksheetMergeMutation.id,{...ids,ranges:updated});
        merges=updated;
      }finally{internal=false;}
    }
    shown=matrix;
  }
  // Some resize paths finish without the usual mutation event. Reconcile before save or navigation.
  function syncSizes(){
    if(disposed||!p.customRibbon||p.mode==="read")return;
    const snapshot=book.save().sheets.records;
    if(!snapshot)return;
    const rows:Record<number,number>={},widths:Record<number,number>={};
    for(const [i,r] of Object.entries(snapshot.rowData??{})){
      if(r?.h===p.grid?.heights[Number(i)]&&r?.h)continue;
      if(r?.ia===1&&r.ah)rows[Number(i)]=r.ah;
      else if(r?.h)rows[Number(i)]=r.h;
    }
    cols.forEach((c,i)=>{
      const width=snapshot.columnData?.[i]?.w;
      if(width&&width!==Math.round(c.width*0.8))widths[i]=width;
    });
    const sizes={rows,cols:widths};
    if(JSON.stringify(sizes)!==JSON.stringify((p.table as Sized).sizes??{rows:{},cols:{}})){
      const next:Sized={...p.table,sizes};
      p.change(next);
      p={...p,table:next};
    }
  }
  function fail(error:unknown){
    p.error(error instanceof Error?error.message:"입력값을 확인하세요.");
    sync(p,true);
  }
  function commit(writes:Write[],formats=new Map<string,CellStyle>()){
    if(writes.length===1&&p.resolveInput?.(writes[0])){
      sync(p,true);p.error("");return;
    }
    const table=applyFormats(applyWrites(p,writes),formats);
    if(table!==p.table){p.change(table);sync({...p,table});}
    p.error("");
  }
  function flush(){
    clearTimeout(timer);timer=undefined;
    if(!dirty.size||disposed)return;
    try{
      const snapshot=book.save();
      const data=snapshot.sheets.records?.cellData;
      const formats=new Map<string,CellStyle>();
      const writes:Write[]=[];
      for(const {row,column,value,format} of dirty.values()){
        const cell=data?.[row]?.[column];
        const record=p.table.rows[row-offset],col=cols[column];
        if(format&&record&&col&&p.allowArchive!==false&&!locked(p,record,col)){
          const raw=cell?.s;
          const s=typeof raw==="string"?snapshot.styles[raw]:raw;
          const color=(Object.keys(stylePalette) as (keyof typeof stylePalette)[]).find(k=>stylePalette[k]===s?.cl?.rgb?.toLowerCase());
          const next:CellStyle={...layout.style(record.id,col.id),bold:s?.bl===1,underline:s?.ul?.s===1,
            h:s?.ht===2?"center":s?.ht===3?"right":"left",v:s?.vt===1?"top":s?.vt===3?"bottom":"middle",color};
          formats.set(JSON.stringify([record.id,col.id]),next);
        }
        if(!value)continue;
        if(cell?.f||cell?.si)throw Error("값만 입력할 수 있습니다.");
        if(row<offset||row>=count+offset)throw Error("머리글과 합계는 편집할 수 없습니다.");
        const text=cell?.p?.body?.dataStream?.replace(/\r?\n$/,"").replace(/\r/g,"\n")??String(cell?.v??"");
        shown[row][column]=text;
        // Native list edits use a JSON array. Plain Excel clipboard data
        // continues through the text converter; labels may contain commas.
        const choices=col?.type==="select"&&col.options.multiple&&text.startsWith("[")
          ?deserializeListOptions(text):undefined;
        writes.push({row:row-offset,column,text,choices});
      }
      commit(writes,formats);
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
  function focus(row:number,col:number,scroll=true){
    if(disposed||row<0||row>=count||col<0||col>=cols.length)return;
    const area=merges.find(m=>row+offset>=m.startRow&&row+offset<=m.endRow&&col>=m.startColumn&&col<=m.endColumn);
    sheet.setActiveRange(area?sheet.getRange(area.startRow,area.startColumn,
      area.endRow-area.startRow+1,area.endColumn-area.startColumn+1):sheet.getRange(row+offset,col,1,1));
    if(scroll)sheet.scrollToCell(row+offset,col);
    select();
  }
  function shortcuts(e:KeyboardEvent){
    if(disposed||book.isCellEditing()||e.isComposing||e.altKey||!(e.ctrlKey||e.metaKey))return;
    if(!(e.target instanceof Element)||e.target.closest("input,textarea"))return;
    const inside=host.contains(e.target);
    if(!inside){
      if(!p.customRibbon||e.target.closest("select,[contenteditable=true],[role=dialog]")||document.querySelector('[role="dialog"]'))return;
      if(e.target!==document.body&&!host.closest(".lab-sheet")?.contains(e.target))return;
    }
    const key=e.key.toLowerCase();
    if(p.clipboardKey?.(key)){e.preventDefault();e.stopImmediatePropagation();return;}
    if(inside&&key==="home"&&!e.shiftKey){
      e.preventDefault();e.stopImmediatePropagation();
      focus(0,0);return;
    }
    if(key!=="z"&&key!=="y")return;
    e.preventDefault();e.stopImmediatePropagation();
    flush();p.history(key==="z"&&!e.shiftKey);
  }
  function select(){
    const range=sheet.getActiveRange(),a=range?.getRange();
    if(a&&range)p.select(a.startRow-offset,a.endRow-offset,a.startColumn,a.endColumn,range.getA1Notation());
  }
  try{
    if(p.mode!=="read"||p.customRibbon)for(const [j,c] of cols.entries()){
      if(p.customRibbon&&c.type==="checkbox"){
        const rule=api.newDataValidation().requireCheckbox("예","아니오").build();
        sheet.getRange(offset,j,count,1).setDataValidation(rule);
        continue;
      }
      const choices=c.options.choices;
      if(!choices?.length)continue;
      const rule=api.newDataValidation().requireValueInList(choices,!!c.options.multiple,true)
        .setAllowInvalid(true).setOptions({renderMode:DataValidationRenderMode.ARROW}).build();
      sheet.getRange(offset,j,count,1).setDataValidation(rule);
    }
    for(const list of p.grid?.lists??[]){
      if(!list.choices.length)continue;
      const rule=api.newDataValidation().requireValueInList(list.choices,false,true)
        .setAllowInvalid(true).setOptions({renderMode:DataValidationRenderMode.ARROW}).build();
      sheet.getRange(offset+list.row,list.col,list.length,1).setDataValidation(rule);
    }
    if(p.mode==="read")book.setEditable(false);
    if(!p.customRibbon)session.menu.mergeMenu({ribbon:{"ribbon.start":{title:"홈",order:1},
      "ribbon.records":{title:"업무",order:2,"ep.records":{}}}});
    if(!p.customRibbon)p.actions.forEach(({label},index)=>api.createMenu({id:"eduplan.record"+index,title:label,tooltip:label,action:()=>{
      if(disposed)return;
      flush();
      const action=p.actions[index];
      if(action&&!action.disabled)action.run();
    }}).appendTo("ep.records"));
    if(p.moveCells){
      let origin:{row:number;col:number}|undefined;
      handles.push(api.addEvent(api.Event.CellPointerDown,e=>{
        origin=book.isCellEditing()?undefined:{row:e.row-offset,col:e.column};
      }),api.addEvent(api.Event.CellPointerUp,e=>{
        const start=origin;origin=undefined;
        const dest={row:e.row-offset,col:e.column};
        if(!start||start.row<0||start.col<1||dest.row<0||dest.col<1||start.row===dest.row&&start.col===dest.col)return;
        flush();p.moveCells?.(start,dest);
        requestAnimationFrame(()=>focus(dest.row,dest.col,false));
      }));
    }
    session.clearHistory();
    handles.push(book.onSelectionChange(select),api.addEvent(api.Event.BeforeCommandExecute,e=>{
      if(internal||disposed)return;
      if((e.id===UndoCommand.id||e.id===RedoCommand.id)&&!book.isCellEditing()){
        e.cancel=true;flush();p.history(e.id===UndoCommand.id);
      }else if(forbidden.test(e.id)){
        e.cancel=true;
        if(p.customRibbon&&p.mode!=="read"&&e.id.startsWith("sheet.command.")){
          const multi=e.id.includes("insert-multi-");
          const id=e.id.replace("insert-multi-","insert-").replace("-right","-after");
          const label=id.includes("insert-row")?(id.includes("after")?"아래에 행 삽입":"위에 행 삽입"):
            e.id.includes("remove-row")?"행 삭제":id.includes("insert-col")?(id.includes("after")?"오른쪽에 열 삽입":"왼쪽에 열 삽입"):
            e.id.includes("remove-col")?"열 삭제":"";
          const action=p.actions.find(a=>a.label===label);
          if(action){
            const count=multi?Number((e.params as {value?:number})?.value):1;
            if(!Number.isInteger(count)||count<1||count>500)return;
            flush();action.run(count);return;
          }
        }
        p.error(p.customRibbon?"홈에서 행과 열을 변경하세요.":"행과 열 변경은 업무 탭에서 선택하세요.");
      }
    }),api.onCommandExecuted(cmd=>{
      if(disposed||internal)return;
      if(p.customRibbon&&/sheet\.mutation\..*(row-height|row-is-auto-height|col-width|column-width)/.test(cmd.id)){
        syncSizes();
        return;
      }
      if(cmd.id!==SetRangeValuesMutation.id)return;
      const cells=(cmd.params as ISetRangeValuesMutationParams).cellValue;
      for(const [i,row] of Object.entries(cells??{}))for(const [j,cell] of Object.entries(row??{})){
        if(cell!=null&&typeof cell!=="object")continue;
        const key=i+":"+j,prior=dirty.get(key);
        const value=!!prior?.value||!cell||"v" in cell||"p" in cell||"f" in cell;
        const format=!!prior?.format||!!cell&&"s" in cell;
        if(value||format)dirty.set(key,{row:Number(i),column:Number(j),value,format});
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
    const prior=initial.viewport?.current;
    const start=initial.initialCell;
    if(start&&start.row>=0&&start.row<count&&start.col>=0&&start.col<cols.length)focus(start.row,start.col,!initial.viewport);
    else sheet.setActiveRange(sheet.getRange(offset,0,1,1));
    if(prior){
      const restoreViewport=()=>requestAnimationFrame(()=>{
        if(!disposed)api.syncExecuteCommand("sheet.command.scroll-view",prior);
      });
      if(api.getCurrentLifecycleStage()>=LifecycleStages.Rendered)restoreViewport();
      else handles.push(api.addEvent(api.Event.LifeCycleChanged,event=>{
        if(event.stage===LifecycleStages.Rendered)restoreViewport();
      }));
    }
    select();restore();
    let appliedZoom=initial.zoomPercent??100;
    return {sync,focus,async finish(){
      if(book.isCellEditing())await book.endEditingAsync(true);
      flush();
      syncSizes();
    },async zoom(percent:number){
      if(disposed||percent===appliedZoom)return;
      try{
      const changed=await api.executeCommand("sheet.command.set-zoom-ratio",{
        unitId:book.getId(),subUnitId:sheet.getSheetId(),zoomRatio:percent/100,
      });
      if(changed)appliedZoom=percent;
      else if(!disposed)p.error("확대 배율을 적용하지 못했어요.");
      }catch{if(!disposed)p.error("시트가 열린 뒤 다시 확대해 주세요.");}
    },dispose(){
      if(p.viewport&&api.getCurrentLifecycleStage()>=LifecycleStages.Rendered)p.viewport.current=sheet.getScrollState();
      disposed=true;clearTimeout(timer);cancelAnimationFrame(frame);
      window.removeEventListener("keydown",shortcuts,true);
      window.removeEventListener("paste",paste,true);
      session.dispose();
    }};
  }catch(error){session.dispose();throw error;}
}
