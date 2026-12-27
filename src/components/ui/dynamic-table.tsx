"use client";
import { confirmDialog } from "@/components/ui/feedback-dialog";
import {useId,useLayoutEffect,useMemo,useRef,useState,type KeyboardEvent,type ClipboardEvent,type ReactNode,type MouseEvent as ReactMouseEvent} from "react";
import {Undo2,Redo2,Rows3,Columns3,Bold,Underline,List,AlignLeft,AlignCenter,AlignRight,Merge,Split,Paintbrush,Eraser,Maximize2,Expand,Shrink,PanelTop,WrapText,AlignVerticalJustifyCenter,ChevronDown} from "lucide-react";
import {educationCellLabels} from "@/lib/education-row-links";
import {calculateColumns,type CalculatedColumns,addColumn,addRow,archiveColumn,archiveRow,restoreColumn,restoreRow,changeColumnType,moveItem,updateColumn,writeCell,cellText,tableIssues,defaultColumnRegistry,isReference,isRange,type CellValue,type ColumnType,type DynamicTable,type ReferenceOption,type TableColumn,type TableRow} from "@/lib/dynamic-table";
import {rectangle,parseTSV,copyRectangle,pasteRectangle,clearRectangle,fillDown,type Position} from "@/lib/dynamic-table-clipboard";
import {stylePalette,applyCellStyle,applyColumnStyle,mergeVerticalCells,normalizePresentation,presentationIndex,unmergeCells,type CellStyle,type TablePresentation} from "@/lib/dynamic-table-presentation";
import {headerRuns,setColumnGroup,type ColumnAppearance} from "@/lib/dynamic-column-appearance";
import {TableMenu} from "./dynamic-table-menu";
import {TableDataPanelHost} from "./dynamic-table-data-panel";
import {Dialog,DialogContent,DialogTitle,DialogDescription} from "@/components/ui/dialog";
import "./dynamic-table.css";

type CellProps={column:TableColumn;row:TableRow;value:CellValue;change:(v:CellValue)=>void;references:readonly ReferenceOption[];type:ColumnType};
function Cell({column:c,value,change,references,type}:CellProps){
  const label=c.name;
  if(type.editor==="reference"){
    const v=isReference(value)?value:{ids:[],note:""};
    return <div className="dt-reference"><select multiple aria-label={label+" 선택"} value={v.ids} disabled={!references.length} onChange={e=>change({...v,ids:Array.from(e.currentTarget.selectedOptions,o=>o.value)})}>
      {v.ids.filter(id=>!references.some(r=>r.id===id)).map(id=><option key={id} value={id}>{id} (원본 확인)</option>)}
      {references.map(r=><option key={r.id} value={r.id}>{r.label}</option>)}</select>
      {!references.length&&<small>연결 데이터 없음</small>}
      <textarea aria-label={label+" 설명"} placeholder="추가 설명" value={v.note} onChange={e=>change({...v,note:e.target.value})}/>
    </div>;
  }
  if(type.editor==="range"){
    const v=isRange(value)?value:{start:"",end:""};
    return <div className="dt-range"><input aria-label={label+" 시작일"} type="date" value={v.start} onChange={e=>change({...v,start:e.target.value})}/><input aria-label={label+" 종료일"} type="date" value={v.end} onChange={e=>change({...v,end:e.target.value})}/></div>;
  }
  if(type.editor==="checkbox")return <input aria-label={label} type="checkbox" checked={value===true} onChange={e=>change(e.target.checked)}/>;
  if(type.editor==="select"){
    const values=Array.isArray(value)?value:[];
    const opts=[...new Set([...(c.options.choices??[]),...values])];
    return <select aria-label={label} multiple={!!c.options.multiple} value={c.options.multiple?values:values[0]??""} onChange={e=>change(c.options.multiple?Array.from(e.currentTarget.selectedOptions,o=>o.value):e.target.value?[e.target.value]:[])}>
      {!c.options.multiple&&<option value="">선택</option>}{opts.map(o=><option key={o}>{o}</option>)}
    </select>;
  }
  if(type.editor==="number")return <input aria-label={label} type="number" value={typeof value==="number"?value:""} min={c.type==="month"||c.type==="week"?1:c.type==="hours"?0:undefined} max={c.type==="month"?12:c.type==="week"?53:undefined} step={c.type==="hours"?"any":1} onChange={e=>change(e.target.value===""?null:e.target.valueAsNumber)}/>;
  if(type.editor==="date")return <input aria-label={label} type="date" value={typeof value==="string"?value:""} onChange={e=>change(e.target.value)}/>;
  return <textarea aria-label={label} rows={2} value={typeof value==="string"?value:""} onChange={e=>change(e.target.value)}/>;
}
type CellAddress={rowId:string;columnId:string};
const arrows:Partial<Record<string,readonly [number,number]>>={
  ArrowUp:[-1,0],ArrowDown:[1,0],ArrowLeft:[0,-1],ArrowRight:[0,1],
};
const sameCell=(a:CellAddress|null,b:CellAddress)=>a!==null&&a.rowId===b.rowId&&a.columnId===b.columnId;
function documentCellText(column:TableColumn,value:CellValue|undefined,refs:readonly ReferenceOption[],registry:ReadonlyMap<string,ColumnType>){
  if(column.type==="range"&&value!==undefined&&isRange(value)&&registry.get(column.type)?.version===column.typeVersion){
    const {start,end}=value;
    const valid=(date:string)=>/^\d{4}-\d{2}-\d{2}$/.test(date);
    const short=(date:string)=>date.slice(5).replace("-","/");
    if(!start||!end){const date=start||end;return valid(date)?short(date):date;}
    if(valid(start)&&valid(end)){
      if(start===end)return short(start);
      if(start.slice(0,4)===end.slice(0,4))return short(start)+"~"+short(end);
      return start.slice(2).replace(/-/g,"/")+"~"+end.slice(2).replace(/-/g,"/");
    }
  }
  return cellText(column,value,refs,registry);
}
const entryControlSelector="button:not(:disabled),input:not(:disabled),select:not(:disabled),textarea:not(:disabled),[contenteditable=true]";

export function DynamicTableEditor({table,onChange,protectedColumns=[],renderDisplay,headerRows,summaryRows,onDeleteRows,historyControl,cellLabel,cellLocked,calculated,allowFormatting=true,allowArchive=true,mode="design",registry=defaultColumnRegistry,references={},renderReference,renderCell,allowRows=false,rowAnchorPrefix,keyboardNavigation=false,frameless=false,shortcutRowAdd=false,documentCells=false,academicYear,semester,historyKey,externalEdit,rowDecorations,columnAppearance=documentCells,allowColumnSettings=mode==="design",inlineReferenceTypes=[]}:{
  table:DynamicTable;
  protectedColumns?:readonly string[];
  renderDisplay?:(props:CellProps)=>ReactNode;
  headerRows?:ReactNode;
  summaryRows?:ReactNode;
  onDeleteRows?:(rows:TableRow[],remove:()=>void)=>void;
  historyControl?:{undo:boolean;redo:boolean;move:(undo:boolean)=>void};
  cellLabel?:(row:TableRow,column:TableColumn)=>string|undefined;
  cellLocked?:(row:TableRow,column:TableColumn)=>boolean;
  calculated?:CalculatedColumns;allowFormatting?:boolean;allowArchive?:boolean;onChange:(table:DynamicTable,continuing?:boolean)=>void;mode?:"design"|"write"|"read";registry?:ReadonlyMap<string,ColumnType>;references?:Record<string,readonly ReferenceOption[]>;renderCell?:(props:CellProps)=>ReactNode;renderReference?:(column:TableColumn,id:string,label:string)=>ReactNode;allowRows?:boolean;rowAnchorPrefix?:string;keyboardNavigation?:boolean;frameless?:boolean;shortcutRowAdd?:boolean;documentCells?:boolean;academicYear?:number;semester?:number;historyKey?:string|number;externalEdit?:{before:DynamicTable}|null;rowDecorations?:Record<string,readonly string[]>;columnAppearance?:boolean;allowColumnSettings?:boolean;inlineReferenceTypes?:readonly string[]}){
  const [expanded,setExpanded]=useState(false);
  const [open,setOpen]=useState<string|null>(null),[error,setError]=useState("");
  const [columnDialog,setColumnDialog]=useState<string|null>(null);
  const [dataPanelHost,setDataPanelHost]=useState<HTMLElement|null>(null);
  const [menu,setMenu]=useState<{kind:"column"|"row"|"cell";id?:string;x:number;y:number;types?:boolean}|null>(null);
  const [renaming,setRenaming]=useState<string|null>(null),[renameText,setRenameText]=useState("");
  const [choiceText,setChoiceText]=useState("");
  const dragColumn=useRef<string|null>(null);
  const [toolMenu,setToolMenu]=useState<{kind:"color"|"h"|"v"|"merge";x:number;y:number}|null>(null);
  const [groupOpen,setGroupOpen]=useState(false),[groupStart,setGroupStart]=useState(0),[groupEnd,setGroupEnd]=useState(0),[groupLabel,setGroupLabel]=useState("");
  const [activeCell,setActiveCell]=useState<CellAddress|null>(null);
  const [editingCell,setEditingCell]=useState<CellAddress|null>(null);
  const [selectionAnchor,setSelectionAnchor]=useState<CellAddress|null>(null);
  const [axis,setAxis]=useState<{kind:"row"|"column"|"all";start:string;end:string}|null>(null);
  const dragging=useRef(false);
  const mouseStart=useRef<{address:CellAddress;id:number;x:number;y:number;extend:boolean;moved:boolean}|null>(null);
  const entryCaret=useRef<number|null>(null);
  // Quick entry (click/type) follows spreadsheet navigation. F2/Enter opts into text-caret editing.
  const caretEditing=useRef(false);
  const touchStart=useRef<{address:CellAddress;id:number;x:number;y:number}|null>(null);
  const [history,setHistory]=useState<{undo:DynamicTable[];redo:DynamicTable[]}>({undo:[],redo:[]});
  const [previousHistoryKey,setPreviousHistoryKey]=useState(historyKey);
  const [previousExternalEdit,setPreviousExternalEdit]=useState(externalEdit);
  if(previousHistoryKey!==historyKey){
    setPreviousHistoryKey(historyKey);setPreviousExternalEdit(externalEdit);setHistory({undo:[],redo:[]});setEditingCell(null);setSelectionAnchor(null);setAxis(null);
  }else if(previousExternalEdit!==externalEdit){
    setPreviousExternalEdit(externalEdit);
    if(documentCells&&externalEdit&&JSON.stringify(externalEdit.before)!==JSON.stringify(table)){
      setHistory(h=>({undo:[...h.undo.slice(-39),externalEdit.before],redo:[]}));
      setEditingCell(null);setSelectionAnchor(null);
    }
  }
  const originalHistory=useRef<typeof history|null>(null);
  const [cellEditRecorded,setCellEditRecorded]=useState(false);
  const [viewWidths,setViewWidths]=useState<Record<string,number>>({});
  const resize=useRef<{columnId:string;startX:number;width:number}|null>(null);
  const [viewportWidth,setViewportWidth]=useState(0);
  const [viewZoom,setViewZoom]=useState<"fit"|number>(100);
  const baseViewWidth=(c:TableColumn)=>c.type==="month"||c.type==="week"?48:c.type==="range"?104:c.width;
  const updateAppearance=(column:TableColumn,patch:Partial<ColumnAppearance>)=>{
    edit(()=>updateColumn(table,column.id,{options:{...column.options,appearance:{...column.options.appearance,...patch}}}));
  };
  const setViewWidth=(c:TableColumn,width:number)=>setViewWidths(prev=>({...(!Object.keys(prev).length&&frameless?Object.fromEntries(table.columns.map(column=>[column.id,viewWidth(column)])):prev),[c.id]:Math.max(c.type==="month"||c.type==="week"?40:60,Math.min(600,Math.round(width)))}));
  const originalValue=useRef<CellValue|undefined>(undefined);
  const originalPresentation=useRef<TablePresentation|undefined>(undefined);
  const headerBands=columnAppearance?headerRuns(table.columns):[];
  const calendarColumn=table.columns.find(c=>c.type==="calendar")?.id;
  const labels=useMemo(()=>(rowId:string,columnId:string)=>[...(columnId===calendarColumn?rowDecorations?.[rowId]??[]:[]),...educationCellLabels(table,rowId,columnId)],[calendarColumn,rowDecorations,table]);
  const layout=useMemo(()=>presentationIndex(table,labels),[table,labels]);
  const entryFocus=useRef(false);
  const scrollRef=useRef<HTMLDivElement>(null);
  const pendingFocus=useRef<CellAddress|null>(null);
  const shortcutHintId=useId();
  const types=[...registry.values()];
  const edit=(fn:()=>DynamicTable,record=true,groupCell=false)=>{try{
    const proposed=calculateColumns(fn(),calculated);
    const next=documentCells?normalizePresentation(proposed):proposed;
    if(JSON.stringify(next)===JSON.stringify(table))return;
    if(documentCells&&record&&(!groupCell||!cellEditRecorded)){
      if(!historyControl)setHistory(h=>({undo:[...h.undo.slice(-39),table],redo:[]}));
      if(groupCell)setCellEditRecorded(true);
    }
    onChange(next,!!historyControl&&(!record||(groupCell&&cellEditRecorded)));setError("");
  }catch(e){setError(e instanceof Error?e.message:"표 수정 실패");}};
  const traverseHistory=(undo:boolean)=>{
    if(historyControl){
      setEditingCell(null);setSelectionAnchor(null);setError("");
      historyControl.move(undo);return;
    }
    const stack=undo?history.undo:history.redo;const next=stack.at(-1);if(!next)return;
    setEditingCell(null);setSelectionAnchor(null);setError("");
    setHistory(h=>undo?{undo:h.undo.slice(0,-1),redo:[...h.redo,table]}:{undo:[...h.undo,table],redo:h.redo.slice(0,-1)});
    onChange(next);
  };
  const editable=mode!=="read", design=mode==="design";
  const issues=tableIssues(table,registry);const rowEdit=editable&&(design||allowRows);
  useLayoutEffect(()=>{
    if(!documentCells||!frameless||!scrollRef.current)return;
    const node=scrollRef.current;
    const measure=()=>setViewportWidth(node.clientWidth);
    measure();
    if(typeof ResizeObserver==="undefined"){window.addEventListener("resize",measure);return()=>window.removeEventListener("resize",measure);}
    const observer=new ResizeObserver(measure);
    observer.observe(node);
    return()=>observer.disconnect();
  },[documentCells,frameless]);
  // Fit the unmodified view to available space, allocating spare width to narrative columns.
  // The first manual resize freezes the displayed widths; the template is never changed.
  const autoFit=documentCells&&frameless&&!design&&!Object.keys(viewWidths).length;
  const flexibleColumns=table.columns.filter(c=>!["month","week","range","date","hours","number","checkbox"].includes(c.type));
  const spareWidth=autoFit?Math.max(0,viewportWidth-table.columns.reduce((sum,c)=>sum+baseViewWidth(c),rowEdit?36:0)):0;
  const flexibleWeight=flexibleColumns.reduce((sum,c)=>sum+baseViewWidth(c),0);
  const viewWidth=(c:TableColumn)=>viewWidths[c.id]??Math.min(600,baseViewWidth(c)+(flexibleWeight&&flexibleColumns.includes(c)?Math.floor(spareWidth*baseViewWidth(c)/flexibleWeight):0));
  const displayWidth=(c:TableColumn)=>design?Math.max(c.width,open===c.id?220:100):editingCell?.columnId===c.id&&(c.type==="date"||c.type==="range")?Math.max(165,viewWidth(c)):viewWidth(c);
  const tableRenderWidth=table.columns.reduce((n,c)=>n+displayWidth(c),rowEdit?36:0);
  const zoom=viewZoom==="fit"?
    (viewportWidth&&tableRenderWidth?Math.max(.65,Math.min(1,viewportWidth/tableRenderWidth)):1):
    viewZoom/100;
  const keyboard=keyboardNavigation&&editable;
  const canConfigure=editable&&allowColumnSettings;
  const configuredColumn=table.columns.find(c=>c.id===columnDialog);

  const position=(a:CellAddress|null):Position|null=>{
    if(!a)return null;const row=table.rows.findIndex(r=>r.id===a.rowId),column=table.columns.findIndex(c=>c.id===a.columnId);
    return row>=0&&column>=0?{row,column}:null;
  };
  const activePosition=position(activeCell),anchorPosition=position(selectionAnchor);
  const axisItems=axis?.kind==="row"?table.rows:table.columns;
  const axisStart=axis?axisItems.findIndex(item=>item.id===axis.start):-1;
  const axisEnd=axis?axisItems.findIndex(item=>item.id===axis.end):-1;
  const axisRange=axis&&axisStart>=0&&axisEnd>=0?{start:Math.min(axisStart,axisEnd),end:Math.max(axisStart,axisEnd)}:null;
  const axisArea=axisRange&&table.rows.length&&table.columns.length?{
    top:axis?.kind==="row"?axisRange.start:0,bottom:axis?.kind==="row"?axisRange.end:table.rows.length-1,
    left:axis?.kind==="column"?axisRange.start:0,right:axis?.kind==="column"?axisRange.end:table.columns.length-1,
  }:null;
  const area=axisArea??(activePosition?rectangle(anchorPosition??activePosition,activePosition):null);
  const selectAxis=(kind:"row"|"column"|"all",id:string,extend=false)=>{
    if(!editable)return;
    setEditingCell(null);setSelectionAnchor(null);
    setAxis(old=>({kind,start:extend&&old?.kind===kind?old.start:id,end:id}));
    const row=kind==="row"?table.rows.find(r=>r.id===id):table.rows[0];
    const column=kind==="column"?table.columns.find(c=>c.id===id):table.columns[0];
    setActiveCell(row&&column?{rowId:layout.owner(row.id,column.id),columnId:column.id}:null);
  };
  const selectedRow=activePosition&&table.rows[activePosition.row], selectedColumn=activePosition&&table.columns[activePosition.column];
  const selectedSpan=selectedRow&&selectedColumn?layout.span(selectedRow.id,selectedColumn.id):1;
  const formatArea=area&&!axisArea&&!selectionAnchor&&selectedSpan>1?{...area,bottom:area.top+selectedSpan-1}:area;
  const openGroup=(start=area?.left??0,end=area?.right??Math.min(1,table.columns.length-1))=>{
    if(!canConfigure||!columnAppearance||!table.columns.length)return;
    setEditingCell(null);setGroupStart(start);setGroupEnd(end);
    const labels=new Set(table.columns.slice(start,end+1).map(c=>c.options.appearance?.group??""));
    setGroupLabel(labels.size===1?[...labels][0]:"");setGroupOpen(true);
  };
  const applyGroup=(label:string)=>{
    if(!canConfigure)return;
    edit(()=>({...table,columns:setColumnGroup(table.columns,groupStart,groupEnd,label)}));setGroupOpen(false);
  };
  const setFormat=(style:CellStyle|null)=>{
    if(!formatArea)return;
    if(canConfigure&&columnAppearance&&(axis?.kind==="column"||axis?.kind==="all")&&axisArea&&(!style||style.underline===undefined)){
      edit(()=>applyColumnStyle(table,formatArea.left,formatArea.right,style));return;
    }
    edit(()=>applyCellStyle(table,formatArea,style));
  };
  const allStyled=(style:"bold"|"underline"|"bullet")=>!!formatArea&&table.rows.slice(formatArea.top,formatArea.bottom+1).every(row=>
    table.columns.slice(formatArea.left,formatArea.right+1).every(column=>
      layout.style(row.id,column.id)?.[style]??(style==="underline"?false:column.options.appearance?.style?.[style])??false));
  const allUnderlined=allStyled("underline"),allBold=allStyled("bold"),allBulleted=allStyled("bullet");
  const toolbarFormat=(style:CellStyle|null)=>{setEditingCell(null);setFormat(style);};
  const toolbarMerge=(automatic:boolean)=>{setEditingCell(null);if(formatArea)edit(()=>mergeVerticalCells(table,formatArea,automatic,labels));};
  const openTool=(event:ReactMouseEvent,kind:"color"|"h"|"v"|"merge")=>{
    const rect=event.currentTarget.getBoundingClientRect();setMenu(null);setEditingCell(null);setToolMenu({kind,x:rect.left,y:rect.bottom});
  };
  const fullColumns=!!axisArea&&(axis?.kind==="column"||axis?.kind==="all");
  const wrapOn=fullColumns&&!!formatArea&&table.columns.slice(formatArea.left,formatArea.right+1).every(c=>c.options.appearance?.wrap!==false);
  const toggleWrap=()=>{if(!canConfigure||!fullColumns||!formatArea)return;edit(()=>({...table,columns:table.columns.map((c,i)=>i>=formatArea.left&&i<=formatArea.right?{...c,options:{...c.options,appearance:{...c.options.appearance,wrap:!wrapOn}}}:c)}));};

  const clipboardOptions={references,registry,academicYear,semester,allowRows:rowEdit,newId:()=>crypto.randomUUID()};
  const columnHasValues=(id:string)=>[...table.rows,...table.retiredRows].some(r=>Object.hasOwn(r.cells,id))||!!table.educationLinks?.links.some(l=>l.column_id===id);
  const renameColumn=(c:TableColumn)=>{if(!canConfigure||protectedColumns.includes(c.id))return;setMenu(null);setRenaming(c.id);setRenameText(c.name);};
  const finishRename=(id:string)=>{const name=renameText.trim();setRenaming(null);if(canConfigure&&name)edit(()=>updateColumn(table,id,{name}));};
  const insertColumn=(index:number)=>{
    if(!canConfigure)return;
    const c:TableColumn={id:crypto.randomUUID(),name:"새 항목",type:"text",typeVersion:registry.get("text")?.version??1,width:160,options:{}};
    edit(()=>{if(table.columns.length>=60)throw Error("최대 60개 열까지 추가할 수 있습니다.");const added=addColumn(table,c);return {...added,columns:moveItem(added.columns,added.columns.length-1,Math.min(index,added.columns.length-1))};});
    setMenu(null);setRenaming(c.id);setRenameText(c.name);
  };
  const changeType=(c:TableColumn,type:ColumnType)=>{
    if(!canConfigure)return;
    edit(()=>{const changed=changeColumnType(table,c.id,type);return changed===table?table:updateColumn(changed,c.id,{options:{appearance:c.options.appearance,required:c.options.required}});});
    setMenu(null);
  };
  const openRules=(c:TableColumn)=>{if(!canConfigure)return;setEditingCell(null);setMenu(null);setChoiceText((c.options.choices??[]).join("\n"));setColumnDialog(c.id);};
  const showMenu=(event:ReactMouseEvent,kind:"column"|"row"|"cell",id?:string,anchor=false)=>{
    event.preventDefault();event.stopPropagation();setEditingCell(null);setToolMenu(null);
    const rect=event.currentTarget.getBoundingClientRect();
    setMenu({kind,id,x:anchor?rect.left:event.clientX,y:anchor?rect.bottom:event.clientY});
  };
  const selectedTable=useRef(table);useLayoutEffect(()=>{selectedTable.current=table;},[table]);
  const menuClipboard=async(kind:"copy"|"cut"|"paste")=>{
    const range=area;setMenu(null);if(!range)return;
    try{
      if(kind==="paste"){
        const value=await navigator.clipboard.readText();
        if(selectedTable.current!==table)throw Error("표가 변경되었습니다. 다시 붙여넣어 주세요.");
        if(value)edit(()=>pasteRectangle(table,{row:range.top,column:range.left},parseTSV(value),clipboardOptions));
      }else{
        await navigator.clipboard.writeText(copyRectangle(table,range,clipboardOptions));
        if(kind==="cut"){
          if(selectedTable.current!==table)throw Error("표가 변경되어 잘라내기를 취소했습니다.");
          edit(()=>clearRectangle(table,range,registry));
        }
      }
    }catch{setError("클립보드에 접근할 수 없거나 표가 변경되었습니다. Ctrl+C/X/V로 다시 시도하세요.");}
  };
  const insertRow=(index:number)=>{
    if(!rowEdit)return;
    edit(()=>{if(table.rows.length>=500)throw Error("최대 500개 행까지 작성할 수 있습니다.");const added=addRow(table,crypto.randomUUID());return {...added,rows:moveItem(added.rows,added.rows.length-1,Math.min(index,added.rows.length-1))};});setMenu(null);
  };
  const menuColumn=menu?.kind==="column"?table.columns.find(c=>c.id===menu.id):undefined;
  const menuRow=menu?.kind==="row"?table.rows.findIndex(r=>r.id===menu.id):-1;
  const onCopy=(event:ClipboardEvent<HTMLDivElement>)=>{
    if(!documentCells||!area||!(event.target instanceof HTMLElement)||!event.target.matches("td[data-dt-row],.dt-axis-row button,.dt-row-select,.dt-header-name"))return;
    event.preventDefault();event.clipboardData.setData("text/plain",copyRectangle(table,area,clipboardOptions));
  };
  const onCut=(event:ClipboardEvent<HTMLDivElement>)=>{
    if(!documentCells||!editable||!area||!(event.target instanceof HTMLElement)||!event.target.matches("td[data-dt-row],.dt-axis-row button,.dt-row-select,.dt-header-name"))return;
    event.preventDefault();event.clipboardData.setData("text/plain",copyRectangle(table,area,clipboardOptions));edit(()=>clearRectangle(table,area,registry));
  };
  const onPaste=(event:ClipboardEvent<HTMLDivElement>)=>{
    if(!documentCells||!editable||!area||!(event.target instanceof HTMLElement))return;
    const text=event.clipboardData.getData("text/plain");if(!text)return;
    const target=event.target;
    const inlineTarget=target.closest(".dt-cell-editor--inline");
    if(!target.matches("td[data-dt-row],.dt-axis-row button,.dt-row-select,.dt-header-name")&&!(inlineTarget&&text.includes("\t"))&&!(target.closest(".dt-cell-editor")&&text.includes("\t")))return;
    event.preventDefault();setEditingCell(null);
    edit(()=>pasteRectangle(table,{row:area.top,column:area.left},parseTSV(text),clipboardOptions));
  };
  const moveFocus=(row:number,column:number,extend=false,skip?:readonly [number,number])=>{
    // Resolve merged destinations and skip any covered cells belonging to the origin.
    while(table.columns[column]&&table.rows[row]){
      const c=table.columns[column],target=table.rows[row];
      const owner=layout.owner(target.id,c.id),ownerIndex=table.rows.findIndex(r=>r.id===owner);
      if(owner===activeCell?.rowId&&c.id===activeCell?.columnId){
        if(!skip)return false;
        row+=skip[0];column+=skip[1];continue;
      }
      const next=scrollRef.current?.querySelector<HTMLTableCellElement>(`td[data-dt-row="${ownerIndex}"][data-dt-column="${column}"]`);
      if(!next)return false;
      setAxis(null);if(extend)setSelectionAnchor(a=>a??activeCell);else setSelectionAnchor(null);
      setEditingCell(null);caretEditing.current=false;originalHistory.current=null;
      setActiveCell({rowId:owner,columnId:c.id});
      next.focus();
      return true;
    }
    return false;
  };
  const tabbableCell=activeCell&&table.rows.some(r=>r.id===activeCell.rowId)&&table.columns.some(c=>c.id===activeCell.columnId)
    ? activeCell : {rowId:table.rows[0]?.id,columnId:table.columns[0]?.id};

  useLayoutEffect(()=>{
    const address=pendingFocus.current;
    if(!address||!keyboard)return;
    const row=table.rows.findIndex(r=>r.id===address.rowId);
    const column=table.columns.findIndex(c=>c.id===address.columnId);
    if(row<0||column<0)return;
    pendingFocus.current=null;
    scrollRef.current?.querySelector<HTMLTableCellElement>(`td[data-dt-row="${row}"][data-dt-column="${column}"]`)?.focus();
  },[keyboard,table.rows,table.columns]);

  const beginEdit=(address:CellAddress,value:CellValue|undefined,caret:number|null=null,explicitCaret=false)=>{
    if(calculated?.[address.columnId])return;
    if(cellLocked){
      const row=table.rows.find(r=>r.id===address.rowId), column=table.columns.find(c=>c.id===address.columnId);
      if(!row||!column||cellLocked(row,column))return;
    }
    caretEditing.current=explicitCaret;
    if(!sameCell(editingCell,address)){setColumnDialog(null);
      originalValue.current=structuredClone(value);
      originalPresentation.current=table.presentation;
      originalHistory.current=history;
      setCellEditRecorded(false);
      setSelectionAnchor(null);setAxis(null);
      entryFocus.current=true;
      entryCaret.current=caret;
      setEditingCell(address);
    }
  };
  const finishEdit=(cell:HTMLTableCellElement,cancel=false)=>{
    if(cancel&&editingCell){
      const {rowId,columnId}=editingCell;
      const previous=originalValue.current;
      const current=table.rows.find(r=>r.id===rowId)?.cells[columnId];
      if(JSON.stringify(current)!==JSON.stringify(previous)||JSON.stringify(table.presentation)!==JSON.stringify(originalPresentation.current)){
        if(previous!==undefined)edit(()=>({...writeCell(table,rowId,columnId,previous,registry),presentation:originalPresentation.current}),false);
        else edit(()=>({...table,presentation:originalPresentation.current,rows:table.rows.map(r=>{
          if(r.id!==rowId)return r;
          const cells={...r.cells};delete cells[columnId];return {...r,cells};
        })}),false);
      }
    }
    if(cancel&&originalHistory.current)setHistory(originalHistory.current);
    originalHistory.current=null;
    caretEditing.current=false;
    setEditingCell(null);
    cell.focus();
  };
  useLayoutEffect(()=>{
    if(!documentCells||!editable||!editingCell||!entryFocus.current)return;
    entryFocus.current=false;
    const row=table.rows.findIndex(r=>r.id===editingCell.rowId);
    const column=table.columns.findIndex(c=>c.id===editingCell.columnId);
    const cell=scrollRef.current?.querySelector<HTMLTableCellElement>(`td[data-dt-row="${row}"][data-dt-column="${column}"]`);
    const control=cell?.querySelector<HTMLElement>(".dt-cell-editor [data-dt-primary]:not(:disabled)")??
      cell?.querySelector<HTMLElement>(".dt-cell-editor "+entryControlSelector.split(",").join(",.dt-cell-editor "));
    control?.focus();
    const caret=entryCaret.current;
    entryCaret.current=null;
    if(control instanceof HTMLTextAreaElement){
      const at=caret===null?control.value.length:Math.min(caret,control.value.length);
      control.setSelectionRange(at,at);
    }
    if(control instanceof HTMLButtonElement)control.click();
  },[documentCells,editable,editingCell,table.rows,table.columns]);
  const [previousEditable,setPreviousEditable]=useState(editable);
  if(previousEditable!==editable){
    setPreviousEditable(editable);
    if(!editable)setEditingCell(null);
  }
  const appendRow=(columnId?:string)=>{
    edit(()=>{
      if(table.rows.length>=500)throw new Error("최대 500개 행까지 작성할 수 있습니다.");
      setEditingCell(null);setSelectionAnchor(null);setAxis(null);
      const rowId=crypto.randomUUID();
      const next=addRow(table,rowId);
      const column=columnId??table.columns[0]?.id;
      if(keyboard&&column)pendingFocus.current={rowId,columnId:column};
      return next;
    });
  };
  const onTableKeyDown=(event:KeyboardEvent<HTMLDivElement>)=>{
    if(event.defaultPrevented||event.nativeEvent.isComposing||event.keyCode===229)return;
    const target=event.target;
    if(!(target instanceof HTMLElement)||!event.currentTarget.contains(target))return;
    // Portalled dialogs bubble through the React tree but aren't part of the table.
    if(target.closest('[role="dialog"],[role="alertdialog"],[data-dt-sidepanel],.dt-rules-panel'))return;
    const cell=target.closest<HTMLTableCellElement>("td[data-dt-row][data-dt-column]");
    if(event.ctrlKey&&!event.altKey&&!event.metaKey&&!event.shiftKey&&event.key==="Enter"&&rowEdit
      &&(cell||target.closest("[data-dt-add-row]"))){
      event.preventDefault();
      if(!event.repeat)appendRow(cell ? table.columns[Number(cell.dataset.dtColumn)]?.id : undefined);
      return;
    }
    if(documentCells&&cell&&event.shiftKey&&event.key==="F10"){event.preventDefault();setEditingCell(null);const r=cell.getBoundingClientRect();setMenu({kind:"cell",x:r.left,y:r.bottom});return;}
    if(documentCells&&cell&&target===cell&&!event.altKey){
      const modifier=event.ctrlKey||event.metaKey,key=event.key.toLowerCase();
      if(modifier&&(key==="z"||key==="y")){event.preventDefault();traverseHistory(key==="z"&&!event.shiftKey);return;}
      if(modifier&&key==="d"&&area){event.preventDefault();edit(()=>fillDown(table,area,registry));return;}
      if(!modifier&&(event.key==="Delete"||event.key==="Backspace")&&area){event.preventDefault();edit(()=>clearRectangle(table,area,registry));return;}
      if(modifier&&key==="a"){event.preventDefault();if(table.columns[0])selectAxis("all",table.columns[0].id);return;}
      if(!modifier&&event.key==="Escape"){setSelectionAnchor(null);setAxis(null);return;}
      if(!modifier&&event.shiftKey&&arrows[event.key]){
        event.preventDefault();const step=arrows[event.key]!;
        moveFocus(Number(cell.dataset.dtRow)+step[0],Number(cell.dataset.dtColumn)+step[1],true,step);return;
      }
      if(!modifier&&event.key==="Tab"){
        const index=Number(cell.dataset.dtRow)*table.columns.length+Number(cell.dataset.dtColumn)+(event.shiftKey?-1:1);
        if(index>=0&&index<table.rows.length*table.columns.length){event.preventDefault();moveFocus(Math.floor(index/table.columns.length),index%table.columns.length);return;}
      }
    }
    if(documentCells&&cell&&target!==cell&&!event.altKey&&!event.metaKey&&!event.ctrlKey){
      const col=table.columns[Number(cell.dataset.dtColumn)];const type=registry.get(col?.type??"");
      const quickInput=target.matches("textarea,input[type=text],input[type=number]")&&(type?.editor==="text"||type?.editor==="number"||!!col&&inlineReferenceTypes.includes(col.type));
      if(quickInput&&event.key==="F2"){
        event.preventDefault();caretEditing.current=!caretEditing.current;return;
      }
      if(quickInput&&!caretEditing.current&&arrows[event.key]){
        event.preventDefault();const step=arrows[event.key]!;
        moveFocus(Number(cell.dataset.dtRow)+step[0],Number(cell.dataset.dtColumn)+step[1],event.shiftKey,step);
        return;
      }
      const plainReference=col&&inlineReferenceTypes.includes(col.type)&&!cell.querySelector("[data-dt-reference-action]");
      const lastReferenceControl=col&&inlineReferenceTypes.includes(col.type)&&target.matches("[data-dt-reference-action]")&&!event.shiftKey;
      if(((type?.editor==="text"||type?.editor==="number"||plainReference)&&target.matches("input,textarea")||lastReferenceControl)&&event.key==="Tab"){
        const index=Number(cell.dataset.dtRow)*table.columns.length+Number(cell.dataset.dtColumn)+(event.shiftKey?-1:1);
        if(index>=0&&index<table.rows.length*table.columns.length){event.preventDefault();setEditingCell(null);moveFocus(Math.floor(index/table.columns.length),index%table.columns.length);return;}
      }
    }
    if(documentCells&&axisArea&&target.matches(".dt-axis-row button,.dt-row-select,.dt-header-name")){
      const modifier=event.ctrlKey||event.metaKey,key=event.key.toLowerCase();
      if(modifier&&(key==="z"||key==="y")){event.preventDefault();traverseHistory(key==="z"&&!event.shiftKey);return;}
      if(!modifier&&(event.key==="Delete"||event.key==="Backspace")){event.preventDefault();edit(()=>clearRectangle(table,axisArea,registry));return;}
      if(event.key==="Escape"){setAxis(null);setSelectionAnchor(null);return;}
    }
    if(!cell||event.altKey||event.metaKey||event.ctrlKey||event.shiftKey)return;
    if(target!==cell){
      if(event.key==="Escape"&&!target.matches("select")){
        event.preventDefault();
        if(documentCells)finishEdit(cell,true);
        else cell.focus();
      }
      return;
    }
    const step=arrows[event.key];
    if(step){
      event.preventDefault();
      const row=Number(cell.dataset.dtRow)+step[0],column=Number(cell.dataset.dtColumn)+step[1];
      if(documentCells)moveFocus(row,column,false,step);else scrollRef.current?.querySelector<HTMLTableCellElement>(`td[data-dt-row="${row}"][data-dt-column="${column}"]`)?.focus();
    }else if(documentCells&&(event.key==="Enter"||event.key==="F2"||event.key.length===1)){
      const row=table.rows[Number(cell.dataset.dtRow)],column=table.columns[Number(cell.dataset.dtColumn)];
      const type=column&&registry.get(column.type);
      if(!row||!column||!type||type.version!==column.typeVersion)return;
      const hybrid=type.editor==="reference"&&inlineReferenceTypes.includes(column.type);
      if(calculated?.[column.id]||cellLocked?.(row,column))return;
      const numeric=type.editor==="number"&&/^\d$/.test(event.key);
      if(event.key.length===1&&type.editor!=="text"&&!hybrid&&!numeric)return;
      event.preventDefault();
      if(event.repeat)return;
      const value=row.cells[column.id];
      beginEdit({rowId:row.id,columnId:column.id},value,null,event.key==="F2"||event.key==="Enter");
      if(event.key.length===1){const first=numeric?Number(event.key):hybrid?{ids:value!==undefined&&isReference(value)?value.ids:[],note:event.key}:event.key;edit(()=>writeCell(table,row.id,column.id,first,registry));setCellEditRecorded(true);}
    }else if(event.key==="Enter"||event.key==="F2"){
      const control=cell.querySelector<HTMLElement>(entryControlSelector);
      if(!control)return;
      event.preventDefault();
      if(event.repeat)return;
      control.focus();
      if(control instanceof HTMLButtonElement)control.click();
    }
  };
  const renderColumnHeader=(c:TableColumn,i:number,rowSpan?:number)=><th key={c.id} scope="col" rowSpan={rowSpan} onContextMenu={documentCells&&editable?e=>{selectAxis("column",c.id);showMenu(e,"column",c.id);}:undefined} style={documentCells?{width:displayWidth(c)}:{minWidth:c.width,width:c.width}}>
        <div className="dt-heading">{documentCells&&editable?<div className="dt-header-controls">
          {renaming===c.id&&canConfigure?<input autoFocus aria-label="열 이름 수정" maxLength={160} value={renameText} onFocus={e=>e.currentTarget.select()} onChange={e=>setRenameText(e.target.value)} onBlur={()=>finishRename(c.id)} onKeyDown={e=>{if(e.key==="Enter"){e.preventDefault();finishRename(c.id);}if(e.key==="Escape"){e.preventDefault();setRenaming(null);}}}/>:<button type="button" className="dt-header-name" title={canConfigure?"더블클릭하여 열 이름 수정":"열 선택"} onClick={e=>selectAxis("column",c.id,e.shiftKey)} onDoubleClick={()=>renameColumn(c)}>{c.name||"이름 없음"}</button>}
          <button type="button" className="dt-column-menu-button" aria-label={c.name+" 열 설정"} aria-expanded={menu?.kind==="column"&&menu.id===c.id} title="열 메뉴" onClick={e=>{if(menu?.id===c.id&&menu.kind==="column"){setMenu(null);return;}selectAxis("column",c.id);showMenu(e,"column",c.id,true);}}><span aria-hidden="true">⌄</span></button>
        </div>:design?<button type="button" aria-expanded={open===c.id} onClick={()=>setOpen(open===c.id?null:c.id)}>{c.name||"이름 없음"} <span aria-hidden="true">⌄</span></button>:c.name}{design&&<small>{registry.get(c.type)?.label??"미지원 유형"}</small>}</div>
        {documentCells&&!design&&<span className="dt-column-resize" role="separator" aria-orientation="vertical" aria-label={c.name+" 보기 너비 조절"} aria-valuemin={c.type==="month"||c.type==="week"?40:60} aria-valuemax={600} aria-valuenow={viewWidth(c)} tabIndex={0}
          onPointerDown={e=>{if(e.button!==0)return;e.preventDefault();resize.current={columnId:c.id,startX:e.clientX,width:viewWidth(c)};e.currentTarget.setPointerCapture(e.pointerId);}}
          onPointerMove={e=>{const drag=resize.current;if(drag?.columnId===c.id)setViewWidth(c,drag.width+(e.clientX-drag.startX)/zoom);}}
          onPointerUp={()=>{resize.current=null;}} onPointerCancel={()=>{resize.current=null;}} onLostPointerCapture={()=>{resize.current=null;}}
          onKeyDown={e=>{if(e.key==="ArrowLeft"||e.key==="ArrowRight"){e.preventDefault();e.stopPropagation();setViewWidth(c,viewWidth(c)+(e.key==="ArrowLeft"?-10:10));}}}/>}
        {design&&!documentCells&&open===c.id&&<div className="dt-settings">
          <label>열 이름<input value={c.name} maxLength={160} onChange={e=>edit(()=>updateColumn(table,c.id,{name:e.target.value}))}/></label>
          <label>열 유형<select value={c.type} onChange={e=>{const t=registry.get(e.target.value);if(t)edit(()=>changeColumnType(table,c.id,t));}}>{!registry.has(c.type)&&<option value={c.type}>{c.type} (미지원)</option>}{types.map(t=><option key={t.id} value={t.id}>{t.label}</option>)}</select></label>
          <label>너비<input type="number" min={60} max={600} value={c.width} onChange={e=>edit(()=>updateColumn(table,c.id,{width:Math.max(60,Math.min(600,Number(e.target.value)))}))}/></label>
          {columnAppearance&&<>
            <label>상위 헤더<input maxLength={80} defaultValue={c.options.appearance?.group??""} onBlur={e=>updateAppearance(c,{group:e.target.value.trim()})}/></label>
            <label>기본 가로 정렬<select value={c.options.appearance?.style?.h??"left"} onChange={e=>updateAppearance(c,{style:{...c.options.appearance?.style,h:e.target.value as CellStyle["h"]}})}>
              <option value="left">왼쪽</option><option value="center">가운데</option><option value="right">오른쪽</option></select></label>
            <label>기본 세로 정렬<select value={c.options.appearance?.style?.v??"top"} onChange={e=>updateAppearance(c,{style:{...c.options.appearance?.style,v:e.target.value as CellStyle["v"]}})}>
              <option value="top">위</option><option value="middle">가운데</option><option value="bottom">아래</option></select></label>
            <label><input type="checkbox" checked={c.options.appearance?.style?.bullet===true} onChange={e=>updateAppearance(c,{style:{...c.options.appearance?.style,bullet:e.target.checked}})}/> 기본 글머리 기호</label>
            <label><input type="checkbox" checked={c.options.appearance?.wrap!==false} onChange={e=>updateAppearance(c,{wrap:e.target.checked})}/> 자동 줄바꿈</label>
            <label><input type="checkbox" checked={c.options.appearance?.merge!==false} onChange={e=>updateAppearance(c,{merge:e.target.checked})}/> 세로 병합 허용</label>
            <label><input type="checkbox" checked={c.options.appearance?.print!==false} disabled={c.options.appearance?.print!==false&&table.columns.filter(col=>col.options.appearance?.print!==false).length===1} onChange={e=>updateAppearance(c,{print:e.target.checked})}/> 출력 포함</label>
          </>}
          <label><input type="checkbox" checked={!!c.options.required} onChange={e=>edit(()=>updateColumn(table,c.id,{options:{...c.options,required:e.target.checked}}))}/> 필수 작성</label>
          {c.type==="select"&&<><label>선택지 (쉼표로 구분)<input defaultValue={(c.options.choices??[]).join(", ")} onBlur={e=>edit(()=>updateColumn(table,c.id,{options:{...c.options,choices:[...new Set(e.target.value.split(",").map(v=>v.trim()).filter(Boolean))]}}))}/></label><label><input type="checkbox" checked={!!c.options.multiple} onChange={e=>edit(()=>updateColumn(table,c.id,{options:{...c.options,multiple:e.target.checked}}))}/> 복수 선택</label></>}
          <div className="dt-toolbar"><button type="button" disabled={i===0} onClick={()=>edit(()=>({...table,columns:moveItem(table.columns,i,i-1)}))}>←</button><button type="button" disabled={i===table.columns.length-1} onClick={()=>edit(()=>({...table,columns:moveItem(table.columns,i,i+1)}))}>→</button><button type="button" onClick={()=>{edit(()=>archiveColumn(table,c.id));setOpen(null);}}>열 보관</button></div>
        </div>}
      </th>;
  return <TableDataPanelHost.Provider value={dataPanelHost}><div className={documentCells?"dt-editor dt-editor--document"+(frameless?" dt-editor--sheet":""):"dt-editor"} data-expanded={expanded||undefined} onKeyDown={e=>{
      if(expanded&&e.key==="Escape"&&!editingCell&&!menu&&!toolMenu&&!e.defaultPrevented&&!groupOpen){e.preventDefault();setExpanded(false);return;}
      if(keyboard)onTableKeyDown(e);
    }} onCopy={onCopy} onCut={onCut} onPaste={onPaste} onPointerUp={()=>{dragging.current=false;mouseStart.current=null;}} onPointerCancel={()=>{dragging.current=false;mouseStart.current=null;touchStart.current=null;}}>
    {(design||rowEdit||documentCells)&&<div className={documentCells?"dt-toolbar dt-document-toolbar":"dt-toolbar"}>
      {documentCells&&canConfigure?<button type="button" className="dt-tool-labeled" title="열 추가" onClick={()=>insertColumn(table.columns.length)}><Columns3 size={16} aria-hidden="true"/> 열 추가</button>:design&&!documentCells&&<button type="button" onClick={()=>edit(()=>addColumn(table,{id:crypto.randomUUID(),name:"새 항목",type:"text",typeVersion:registry.get("text")?.version??1,width:160,options:{}}))}>＋ 열 추가</button>}
      {rowEdit&&(!shortcutRowAdd||documentCells)&&<button type="button" data-dt-add-row={keyboard?true:undefined} aria-keyshortcuts={keyboard?"Control+Enter":undefined} onClick={()=>appendRow()} className={documentCells?"dt-tool-labeled":undefined} title="행 추가">{documentCells?<><Rows3 size={16} aria-hidden="true"/> 행 추가</>:"＋ 행 추가"}</button>}
      {documentCells&&editable&&<>
        <div className="dt-icon-group" role="group" aria-label="실행 이력">
          <button type="button" className="dt-icon-tool" title="실행 취소 (Ctrl+Z)" aria-label="실행 취소" disabled={historyControl?!historyControl.undo:!history.undo.length} onClick={()=>traverseHistory(true)}><Undo2 size={17} aria-hidden="true"/></button>
          <button type="button" className="dt-icon-tool" title="다시 실행 (Ctrl+Y)" aria-label="다시 실행" disabled={historyControl?!historyControl.redo:!history.redo.length} onClick={()=>traverseHistory(false)}><Redo2 size={17} aria-hidden="true"/></button>
        </div>
        {allowFormatting&&<>
        <div className="dt-icon-group" role="group" aria-label="글자 서식">
          <button type="button" className="dt-icon-tool" title="굵게" aria-label="굵게" aria-pressed={allBold} disabled={!formatArea} onClick={()=>toolbarFormat({bold:!allBold})}><Bold size={17} aria-hidden="true"/></button>
          <button type="button" className="dt-icon-tool" title="밑줄" aria-label="밑줄" aria-pressed={allUnderlined} disabled={!formatArea} onClick={()=>toolbarFormat({underline:!allUnderlined})}><Underline size={17} aria-hidden="true"/></button>
          <button type="button" className="dt-icon-tool" title="글머리 기호" aria-label="글머리 기호" aria-pressed={allBulleted} disabled={!formatArea} onClick={()=>toolbarFormat({bullet:!allBulleted})}><List size={17} aria-hidden="true"/></button>
          <button type="button" className="dt-icon-tool dt-menu-tool" title="글자 색" aria-label="글자 색" disabled={!formatArea} onClick={e=>openTool(e,"color")}><Paintbrush size={16} aria-hidden="true"/><ChevronDown size={11}/></button>
        </div>
        <div className="dt-icon-group" role="group" aria-label="정렬과 줄바꿈">
          <button type="button" className="dt-icon-tool dt-menu-tool" title="가로 정렬" aria-label="가로 정렬" disabled={!formatArea} onClick={e=>openTool(e,"h")}><AlignLeft size={17}/><ChevronDown size={11}/></button>
          <button type="button" className="dt-icon-tool dt-menu-tool" title="세로 정렬" aria-label="세로 정렬" disabled={!formatArea} onClick={e=>openTool(e,"v")}><AlignVerticalJustifyCenter size={17}/><ChevronDown size={11}/></button>
          <button type="button" className="dt-icon-tool" title="선택한 열 자동 줄바꿈" aria-label="열 자동 줄바꿈" aria-pressed={wrapOn} disabled={!fullColumns||!canConfigure} onClick={toggleWrap}><WrapText size={17}/></button>
        </div>
        <div className="dt-icon-group" role="group" aria-label="병합 및 서식 초기화">
          <button type="button" className="dt-icon-tool dt-menu-tool" title="셀 병합 및 해제" aria-label="셀 병합 및 해제" disabled={!formatArea} onClick={e=>openTool(e,"merge")}><Merge size={17}/><ChevronDown size={11}/></button>
          <button type="button" className="dt-icon-tool" title="서식 초기화" aria-label="서식 초기화" disabled={!formatArea} onClick={()=>toolbarFormat(null)}><Eraser size={17} aria-hidden="true"/></button>
        </div>
        </>}
      </>}
      {canConfigure&&columnAppearance&&<button type="button" className={documentCells?"dt-tool-labeled":undefined} title="선택한 열을 하나의 상위 헤더로 묶기" onClick={()=>openGroup()}><PanelTop size={16} aria-hidden="true"/> 상위 헤더</button>}
      {canConfigure&&columnAppearance&&<Dialog open={groupOpen} onOpenChange={setGroupOpen}><DialogContent className="dt-selection-dialog"><DialogTitle>상위 헤더 설정</DialogTitle><DialogDescription>연속된 열을 선택하여 같은 상위 제목으로 묶습니다. 셀 내용과 다른 열 설정은 변경하지 않습니다.</DialogDescription>
        <div className="dt-header-group-fields">
          <label>시작 열<select value={groupStart} onChange={e=>{const n=Number(e.target.value);setGroupStart(n);setGroupEnd(v=>Math.max(n,v));}}>{table.columns.map((c,i)=><option key={c.id} value={i}>{c.name}</option>)}</select></label>
          <label>끝 열<select value={groupEnd} onChange={e=>setGroupEnd(Number(e.target.value))}>{table.columns.map((c,i)=>i>=groupStart&&<option key={c.id} value={i}>{c.name}</option>)}</select></label>
          <label>상위 헤더 이름<input value={groupLabel} maxLength={80} onChange={e=>setGroupLabel(e.target.value)} placeholder="수업·평가 계획"/></label>
          <small>{groupEnd-groupStart+1}개 열 · {table.columns.slice(groupStart,groupEnd+1).map(c=>c.name).join(" / ")}</small>
          <div className="dt-toolbar"><button type="button" onClick={()=>applyGroup("")}>상위 헤더 해제</button><button type="button" disabled={!groupLabel.trim()||groupEnd<groupStart} onClick={()=>applyGroup(groupLabel)}>적용</button></div>
        </div></DialogContent></Dialog>}
      {/* Reserving the selection count prevents a narrow toolbar from wrapping between pointerdown and pointerup. */}
      <small className="dt-table-count">{table.columns.length}열 · {table.rows.length}행{documentCells&&editable&&(
        <span style={{ visibility:area?"visible":"hidden" }}> · {area?(area.bottom-area.top+1)*(area.right-area.left+1):0}셀 선택</span>
      )}</small>
      {documentCells&&frameless&&!design&&<label className="dt-view-zoom">표 보기
        <select aria-label="표 보기 배율" value={viewZoom} onChange={e=>setViewZoom(e.target.value==="fit"?"fit":Number(e.target.value))}>
          <option value="fit">화면 맞춤</option>
          {[75,90,100,110,125,150].map(value=><option key={value} value={value}>{value}%</option>)}
        </select>
      </label>}
      {documentCells&&!design&&<button type="button" className="dt-width-reset dt-icon-tool" aria-label="보기 너비 초기화" title="보기 너비 초기화" onClick={()=>setViewWidths({})} disabled={!Object.keys(viewWidths).length}><Maximize2 size={16} aria-hidden="true"/></button>}
      {documentCells&&frameless&&<button className="dt-icon-tool" type="button" aria-label={expanded?"전체 화면 닫기":"전체 화면"} title={expanded?"전체 화면 닫기":"전체 화면"} aria-pressed={expanded} onClick={()=>setExpanded(!expanded)}>{expanded?<Shrink size={16}/>:<Expand size={16}/>}</button>}
      {keyboard&&(documentCells?<details className="dt-shortcut-details"><summary>단축키</summary><small id={shortcutHintId} className="dt-keyboard-help">한 번 클릭하여 입력 · 방향키로 셀 이동 · F2/Enter로 글자 내부 편집 · 열 문자/행 번호로 전체 선택 · 열 화살표로 메뉴 · 우클릭/Shift+F10으로 작업 메뉴 · Ctrl+클릭으로 셀 선택 · Shift+방향키/드래그 범위 선택 · Esc 취소 · Ctrl+C/V 복사/붙여넣기 · Ctrl+D 아래로 채우기 · Ctrl+Z/Y 실행 취소/다시 실행 · Delete 지우기{rowEdit&&" · Ctrl+Enter로 행 추가"}</small></details>:<small id={shortcutHintId} className="dt-keyboard-help">방향키로 셀 이동 · Enter로 편집 · Esc로 셀 선택{rowEdit&&" · Ctrl+Enter로 행 추가"}</small>)}
    </div>}
    <div className="dt-editor-workspace"><div ref={scrollRef} className={frameless?"dt-scroll dt-scroll--frameless":"dt-scroll"}><table className="dt-grid" style={documentCells?{width:tableRenderWidth,minWidth:0,zoom}:undefined} aria-describedby={keyboard&&(design||rowEdit)?shortcutHintId:undefined}>{documentCells&&<colgroup>{rowEdit&&<col style={{width:36}}/>}{table.columns.map(c=><col key={c.id} style={{width:displayWidth(c)}}/>)}</colgroup>}<thead className={headerBands.length?"dt-grouped-head":undefined}>
      {documentCells&&editable&&<tr className="dt-axis-row">{rowEdit&&<th className="dt-rowtools"><button type="button" aria-label="표 전체 선택" aria-pressed={axis?.kind==="all"} disabled={!table.columns.length} onClick={()=>selectAxis("all",table.columns[0].id)}>◩</button></th>}{table.columns.map((c,i)=><th key={c.id} scope="col"><button type="button" aria-label={c.name+" 열 선택"} aria-pressed={axis?.kind==="all"||axis?.kind==="column"&&!!axisRange&&i>=axisRange.start&&i<=axisRange.end} draggable={canConfigure} onDragStart={e=>{dragColumn.current=c.id;e.dataTransfer.effectAllowed="move";e.dataTransfer.setData("text/plain",c.name);}} onDragOver={e=>{if(canConfigure&&dragColumn.current)e.preventDefault();}} onDrop={e=>{e.preventDefault();const from=table.columns.findIndex(x=>x.id===dragColumn.current);dragColumn.current=null;if(canConfigure&&from>=0)edit(()=>({...table,columns:moveItem(table.columns,from,i)}));}} onDragEnd={()=>{dragColumn.current=null;}} onContextMenu={e=>{selectAxis("column",c.id);showMenu(e,"column",c.id);}} onClick={e=>selectAxis("column",c.id,e.shiftKey)}>{i<26?String.fromCharCode(65+i):String.fromCharCode(64+Math.floor(i/26))+String.fromCharCode(65+i%26)}</button></th>)}</tr>}
      {headerRows}
      {headerBands.length?<><tr className="dt-header-bands">
        {rowEdit&&<th scope="col" className="dt-rowtools" rowSpan={2}>행</th>}
        {headerBands.flatMap(group=>group.label?[<th key={"group:"+group.start} scope="colgroup" colSpan={group.span} className="dt-group-label">{canConfigure?<button type="button" className="dt-group-edit" onClick={()=>openGroup(group.start,group.start+group.span-1)} title="상위 헤더 수정">{group.label} ⌄</button>:group.label}</th>]:table.columns.slice(group.start,group.start+group.span).map((c,i)=>renderColumnHeader(c,group.start+i,2)))}
      </tr><tr>{table.columns.map((c,i)=>c.options.appearance?.group?renderColumnHeader(c,i):null)}</tr></>:<tr>
      {rowEdit&&<th scope="col" className="dt-rowtools">행</th>}
      {table.columns.map((c,i)=>renderColumnHeader(c,i))}
      {!table.columns.length&&!design&&<th>열 없음</th>}
    </tr>}</thead><tbody>
      {table.rows.map((r,i)=><tr key={r.id} id={rowAnchorPrefix?rowAnchorPrefix+r.id:undefined} tabIndex={rowAnchorPrefix?-1:undefined}>
        {rowEdit&&<th scope="row" className="dt-rowtools">{documentCells?<button type="button" className="dt-row-select" aria-label={i+1+"행 선택"} aria-pressed={axis?.kind==="row"&&!!axisRange&&i>=axisRange.start&&i<=axisRange.end||axis?.kind==="all"} onClick={e=>{selectAxis("row",r.id,e.shiftKey);}} onContextMenu={e=>{selectAxis("row",r.id);showMenu(e,"row",r.id);}}>{i+1}</button>:<><span>{i+1}</span><button type="button" aria-label={i+1+"행 위로"} disabled={i===0} onClick={()=>edit(()=>({...table,rows:moveItem(table.rows,i,i-1)}))}>↑</button><button type="button" aria-label={i+1+"행 아래로"} disabled={i===table.rows.length-1} onClick={()=>edit(()=>({...table,rows:moveItem(table.rows,i,i+1)}))}>↓</button><button type="button" aria-label={i+1+"행 보관"} onClick={()=>edit(()=>archiveRow(table,r.id))}>×</button></>}</th>}
        {table.columns.map((c,j)=>{if(documentCells&&layout.owner(r.id,c.id)!==r.id)return null;const type=registry.get(c.type),refs=references[c.type]??[],v=r.cells[c.id];const format=columnAppearance?{...c.options.appearance?.style,...(documentCells?layout.style(r.id,c.id):undefined)}:undefined;const rowspan=documentCells?layout.span(r.id,c.id):1;const shown=documentCells?documentCellText(c,v,refs,registry):"";const props=type?{column:c,row:r,value:v??type.empty(),change:(next:CellValue)=>edit(()=>writeCell(table,r.id,c.id,next,registry),true,documentCells),references:refs,type}:null;const address={rowId:r.id,columnId:c.id};const canEdit=editable&&!calculated?.[c.id]&&!cellLocked?.(r,c)&&!!props&&type?.version===c.typeVersion;const isEditing=canEdit&&sameCell(editingCell,address);const hybrid=type?.editor==="reference"&&inlineReferenceTypes.includes(c.type);const inline=type?.editor==="text"||type?.editor==="number"||hybrid;const inArea=!!area&&i>=area.top&&i<=area.bottom&&j>=area.left&&j<=area.right;return <td key={c.id} aria-readonly={!canEdit||undefined} data-column-id={c.id} aria-label={cellLabel?.(r,c)} rowSpan={rowspan>1?rowspan:undefined}
          data-dt-merged={rowspan>1||undefined} data-dt-bold={format?.bold||undefined} data-dt-underline={format?.underline||undefined} data-dt-color={format?.color}
          data-dt-h={format?.h} data-dt-v={format?.v} data-dt-kind={documentCells?c.type:undefined} data-dt-nowrap={columnAppearance&&c.options.appearance?.wrap===false||undefined} data-dt-compact={documentCells&&(c.type==="month"||c.type==="week"||c.type==="range")?true:undefined} className={documentCells?(isEditing?"dt-cell--editing":sameCell(activeCell,address)&&editable?"dt-cell--selected":"dt-cell--display")+(inArea&&editable?" dt-cell--range":""):undefined} data-dt-row={keyboard?i:undefined} data-dt-column={keyboard?j:undefined} tabIndex={keyboard?(tabbableCell.rowId===r.id&&tabbableCell.columnId===c.id?0:-1):undefined} onFocus={keyboard?e=>{if(documentCells&&!e.currentTarget.contains(e.target))return;if(documentCells&&editingCell&&!sameCell(editingCell,address))setEditingCell(null);setActiveCell(cell=>sameCell(cell,address)?cell:address);}:undefined}
          onPointerDown={documentCells&&canEdit?e=>{
            if(e.button!==0||!(e.target instanceof Element)||!e.currentTarget.contains(e.target)||e.target.closest(".dt-cell-editor"))return;
            if(e.pointerType==="touch"||e.pointerType==="pen"){touchStart.current={address,id:e.pointerId,x:e.clientX,y:e.clientY};return;}
            if(e.pointerType!=="mouse")return;
            e.preventDefault();
            setAxis(null);mouseStart.current={address,id:e.pointerId,x:e.clientX,y:e.clientY,extend:e.shiftKey||e.ctrlKey||e.metaKey,moved:false};
            setSelectionAnchor(e.shiftKey?selectionAnchor??activeCell??address:address);
            dragging.current=true;e.currentTarget.focus();
          }:undefined}
          onPointerUp={documentCells&&canEdit?e=>{
            if(!(e.target instanceof Element)||!e.currentTarget.contains(e.target)||e.target.closest(".dt-cell-editor"))return;
            if(e.pointerType==="mouse"){
              const start=mouseStart.current;mouseStart.current=null;dragging.current=false;
              if(!start||start.id!==e.pointerId||start.extend||start.moved||!sameCell(start.address,address)||Math.hypot(e.clientX-start.x,e.clientY-start.y)>5)return;
            }else{
              const touch=touchStart.current;touchStart.current=null;
              if(!touch||e.pointerId!==touch.id||!sameCell(touch.address,address)||Math.hypot(e.clientX-touch.x,e.clientY-touch.y)>10)return;
            }
            let caret:number|null=null;
            if((type?.editor==="text"||hybrid)&&!format?.bullet){
              const content=e.currentTarget.querySelector(".dt-display-value");
              const hit=document.caretRangeFromPoint?.(e.clientX,e.clientY);
              if(content&&hit&&content.contains(hit.startContainer)){
                const prefix=document.createRange();prefix.selectNodeContents(content);prefix.setEnd(hit.startContainer,hit.startOffset);caret=prefix.toString().length;
              }
            }
            setAxis(null);setSelectionAnchor(null);e.currentTarget.focus();beginEdit(address,v,caret);
          }:undefined}
          onPointerEnter={documentCells&&canEdit?e=>{
            if(dragging.current&&e.pointerType==="mouse"&&(e.buttons&1)){
              if(mouseStart.current&&!sameCell(mouseStart.current.address,address))mouseStart.current.moved=true;
              e.currentTarget.focus();
            }else if(!e.buttons){dragging.current=false;mouseStart.current=null;}
          }:undefined}
          onContextMenu={documentCells&&canEdit?e=>{
            if(e.target instanceof Element&&e.target.closest(".dt-cell-editor"))return;
            e.preventDefault();setEditingCell(null);
            if(!inArea){setAxis(null);setSelectionAnchor(null);setActiveCell(address);e.currentTarget.focus();}
            showMenu(e,"cell");
          }:undefined}
          onBlur={documentCells&&isEditing&&inline?e=>{
            if(e.relatedTarget instanceof Node&&e.currentTarget.contains(e.relatedTarget))return;
            // A reference picker uses a portal; keep its owning cell mounted while focus is in the dialog.
            if(hybrid&&(!e.relatedTarget||e.relatedTarget instanceof Element&&e.relatedTarget.closest('[role="dialog"],[role="alertdialog"],[data-dt-sidepanel]')))return;
            setEditingCell(current=>sameCell(current,address)?null:current);
          }:undefined}
          title={documentCells&&type?.editor==="range"&&!isEditing?cellText(c,v,refs,registry):undefined}
          >{documentCells?(isEditing&&props?<div className={inline?"dt-cell-editor dt-cell-editor--inline":"dt-cell-editor"}>{renderCell?.(props)??<Cell {...props}/>} {!inline&&<button type="button" className="dt-cell-done" onClick={e=>{const td=e.currentTarget.closest("td");if(td)finishEdit(td);}}>완료</button>}</div>:(props?renderDisplay?.(props):undefined)??(hybrid&&v!==undefined&&isReference(v)?<><span className="dt-display-value">{format?.bullet&&v.note?v.note.split("\n").map((line,n)=><span className="dt-bullet-line" key={n}>{line}</span>):v.note}</span>{v.ids.map(id=><small key={id} className="dt-inline-reference-label">{renderReference?.(c,id,refs.find(ref=>ref.id===id)?.label??id)??refs.find(ref=>ref.id===id)?.label??id}</small>)}{c.id===calendarColumn&&rowDecorations?.[r.id]?.map(item=><small className="dt-cross-curricular" key={item}>{item}</small>)}</>:<span className={["standards","assessment","calendar"].includes(c.type)&&shown?"dt-linked-value":"dt-display-value"}>{format?.bullet&&shown?<>{shown.split("\n").map((line,n)=><span className="dt-bullet-line" key={n}>{line}</span>)}</>:shown}{c.id===calendarColumn&&rowDecorations?.[r.id]?.map(item=><small className="dt-cross-curricular" key={item}>{item}</small>)}</span>)):(canEdit&&props?(renderCell?.(props)??<Cell {...props}/>):cellText(c,v,refs,registry))}{documentCells&&educationCellLabels(table,r.id,c.id).map((label,i)=><small className="dt-cross-curricular" key={"education:"+i}>{label}</small>)}</td>;})}
      </tr>)}
      {!table.rows.length&&<tr><td colSpan={Math.max(1,table.columns.length+(rowEdit?1:0))} tabIndex={shortcutRowAdd&&keyboard&&rowEdit?0:undefined} data-dt-add-row={shortcutRowAdd&&keyboard&&rowEdit?true:undefined} aria-keyshortcuts={shortcutRowAdd&&keyboard&&rowEdit?"Control+Enter":undefined}>{shortcutRowAdd&&keyboard&&rowEdit?"Ctrl+Enter로 첫 행을 입력하세요.":"작성된 행이 없습니다."}</td></tr>}
    </tbody>{summaryRows&&<tfoot>{summaryRows}</tfoot>}{!summaryRows&&shortcutRowAdd&&rowEdit&&<tfoot className="dt-touch-row-entry"><tr><td colSpan={Math.max(1,table.columns.length+1)}><button type="button" onClick={()=>appendRow()}>새 줄 입력</button></td></tr></tfoot>}</table></div>
    {configuredColumn&&canConfigure&&<aside className="dt-rules-panel" aria-label="데이터·출력 설정">
      <header><strong>{configuredColumn.name} · 데이터 설정</strong><button type="button" aria-label="데이터 설정 닫기" onClick={()=>setColumnDialog(null)}>×</button></header>
      {configuredColumn.type==="select"&&<>
        <label>선택지 (한 줄에 하나)<textarea rows={7} value={choiceText} disabled={columnHasValues(configuredColumn.id)} onChange={e=>setChoiceText(e.target.value)}/></label>
        <button type="button" disabled={columnHasValues(configuredColumn.id)} onClick={()=>edit(()=>{const choices=[...new Set(choiceText.split("\n").map(v=>v.trim()).filter(Boolean))];if(choices.length>100||choices.some(v=>v.length>160))throw Error("선택지는 최대 100개, 각 160자까지 입력할 수 있습니다.");return updateColumn(table,configuredColumn.id,{options:{...configuredColumn.options,choices}});})}>선택지 적용</button>
        <label><input type="checkbox" disabled={columnHasValues(configuredColumn.id)} checked={!!configuredColumn.options.multiple} onChange={e=>edit(()=>updateColumn(table,configuredColumn.id,{options:{...configuredColumn.options,multiple:e.target.checked}}))}/> 복수 선택</label>
      </>}
      <label><input type="checkbox" checked={!!configuredColumn.options.required} onChange={e=>edit(()=>updateColumn(table,configuredColumn.id,{options:{...configuredColumn.options,required:e.target.checked}}))}/> 필수 작성</label>
      <label><input type="checkbox" checked={configuredColumn.options.appearance?.print!==false} disabled={configuredColumn.options.appearance?.print!==false&&!table.columns.some(c=>c.id!==configuredColumn.id&&c.options.appearance?.print!==false)} onChange={e=>updateAppearance(configuredColumn,{print:e.target.checked})}/> 출력 포함</label>
      <label><input type="checkbox" checked={configuredColumn.options.appearance?.merge!==false} onChange={e=>updateAppearance(configuredColumn,{merge:e.target.checked})}/> 세로 병합 허용</label>
      <label>출력 기본 너비 (px)<input type="number" min={60} max={600} key={configuredColumn.id} defaultValue={configuredColumn.width} onBlur={e=>{const width=e.currentTarget.valueAsNumber;if(Number.isInteger(width)&&width>=60&&width<=600)edit(()=>updateColumn(table,configuredColumn.id,{width}));else e.currentTarget.value=String(configuredColumn.width);}}/></label>
      <small>학교 배부 양식의 데이터 규칙은 담당자만 수정할 수 있습니다.</small>
    </aside>}<div ref={setDataPanelHost} className="dt-data-panel-host"/></div>
    {((canConfigure&&table.retiredColumns.length>0)||(rowEdit&&table.retiredRows.length>0))&&<details className="dt-archive"><summary>보관함{canConfigure?` · 열 ${table.retiredColumns.length}개`:""}{rowEdit?` · 행 ${table.retiredRows.length}개`:""}</summary><div className="dt-toolbar">{canConfigure&&table.retiredColumns.map(c=><button key={c.id} type="button" disabled={table.columns.length>=60} onClick={()=>edit(()=>restoreColumn(table,c.id))}>{c.name} 복원</button>)}{rowEdit&&table.retiredRows.map(r=><button key={r.id} type="button" disabled={table.rows.length>=500} onClick={()=>edit(()=>restoreRow(table,r.id))}>행 {r.id.slice(0,6)} 복원</button>)}</div></details>}
    {documentCells&&toolMenu&&<TableMenu position={toolMenu} label="서식 메뉴" onClose={()=>setToolMenu(null)}>
      {toolMenu.kind==="color"&&<div className="dt-color-palette">{([["ink","검정"],["red","빨강"],["blue","파랑"],["green","초록"],["violet","보라"]] as const).map(([color,label])=><button type="button" key={color} title={label} aria-label={label} onClick={()=>{toolbarFormat({color});setToolMenu(null);}}><span style={{background:stylePalette[color]}}/></button>)}</div>}
      {toolMenu.kind==="h"&&([["left","왼쪽 정렬",AlignLeft],["center","가운데 정렬",AlignCenter],["right","오른쪽 정렬",AlignRight]] as const).map(([h,label,Icon])=><button type="button" key={h} onClick={()=>{toolbarFormat({h});setToolMenu(null);}}><Icon size={16}/>{label}</button>)}
      {toolMenu.kind==="v"&&([["top","위쪽 정렬"],["middle","세로 가운데 정렬"],["bottom","아래쪽 정렬"]] as const).map(([v,label])=><button type="button" key={v} onClick={()=>{toolbarFormat({v});setToolMenu(null);}}>{label}</button>)}
      {toolMenu.kind==="merge"&&<>
        <button type="button" disabled={!formatArea||formatArea.top===formatArea.bottom||formatArea.left!==formatArea.right} onClick={()=>{toolbarMerge(false);setToolMenu(null);}}><Merge size={16}/> 세로 병합</button>
        <button type="button" disabled={!formatArea||formatArea.top===formatArea.bottom} onClick={()=>{toolbarMerge(true);setToolMenu(null);}}>같은 값 자동 병합</button>
        <button type="button" disabled={!formatArea} onClick={()=>{if(formatArea)edit(()=>unmergeCells(table,formatArea));setToolMenu(null);}}><Split size={16}/> 병합 해제</button>
      </>}
    </TableMenu>}
    {documentCells&&menu&&<TableMenu position={menu} label="표 편집 메뉴" onClose={()=>setMenu(null)}>
      {menuColumn&&canConfigure&&!protectedColumns.includes(menuColumn.id)&&<>
        <button type="button" onClick={()=>setMenu({...menu,types:!menu.types})}>열 유형 수정 <span>›</span></button>
        {menu.types&&<div className="dt-menu-types">{types.map(t=><button type="button" key={t.id} disabled={t.id!==menuColumn.type&&columnHasValues(menuColumn.id)} onClick={()=>changeType(menuColumn,t)}>{t.id===menuColumn.type?"✓ ":""}{t.label}</button>)}</div>}
        <button type="button" onClick={()=>renameColumn(menuColumn)}>열 이름 변경</button>
        <button type="button" onClick={()=>openRules(menuColumn)}>데이터·출력 설정</button>
        <button type="button" onClick={()=>{const index=table.columns.indexOf(menuColumn);setMenu(null);openGroup(index,index);}}>상위 헤더</button>
        <hr/>
        <button type="button" onClick={()=>insertColumn(table.columns.indexOf(menuColumn))}>왼쪽에 열 삽입</button>
        <button type="button" onClick={()=>insertColumn(table.columns.indexOf(menuColumn)+1)}>오른쪽에 열 삽입</button>
        <button type="button" disabled={table.columns.indexOf(menuColumn)===0} onClick={()=>{const index=table.columns.indexOf(menuColumn);edit(()=>({...table,columns:moveItem(table.columns,index,index-1)}));setMenu(null);}}>왼쪽으로 이동</button>
        <button type="button" disabled={table.columns.indexOf(menuColumn)===table.columns.length-1} onClick={()=>{const index=table.columns.indexOf(menuColumn);edit(()=>({...table,columns:moveItem(table.columns,index,index+1)}));setMenu(null);}}>오른쪽으로 이동</button>
        <hr/>
      </>}
      <button type="button" disabled={!area} onClick={()=>void menuClipboard("cut")}>잘라내기 <span>Ctrl+X</span></button>
      <button type="button" disabled={!area} onClick={()=>void menuClipboard("copy")}>복사 <span>Ctrl+C</span></button>
      <button type="button" disabled={!area} onClick={()=>void menuClipboard("paste")}>붙여넣기 <span>Ctrl+V</span></button>
      <hr/>
      {menuRow>=0&&rowEdit&&<>
        <button type="button" onClick={()=>insertRow(menuRow)}>위에 행 삽입</button>
        <button type="button" onClick={()=>insertRow(menuRow+1)}>아래에 행 삽입</button>
        <button type="button" disabled={menuRow===0} onClick={()=>{edit(()=>({...table,rows:moveItem(table.rows,menuRow,menuRow-1)}));setMenu(null);}}>위로 이동</button>
        <button type="button" disabled={menuRow===table.rows.length-1} onClick={()=>{edit(()=>({...table,rows:moveItem(table.rows,menuRow,menuRow+1)}));setMenu(null);}}>아래로 이동</button>
        <hr/>
      </>}
      {allowFormatting&&<>
      <button type="button" disabled={!formatArea||formatArea.top===formatArea.bottom} onClick={()=>{toolbarMerge(true);setMenu(null);}}>같은 값 자동 병합</button>
      <button type="button" disabled={!formatArea} onClick={()=>{if(formatArea)edit(()=>unmergeCells(table,formatArea));setMenu(null);}}>병합 해제</button>
      </>}
      <button type="button" disabled={!area} onClick={()=>{setMenu(null);if(area)edit(()=>clearRectangle(table,area,registry));}}>선택 데이터 지우기</button>
      {menuColumn&&canConfigure&&!protectedColumns.includes(menuColumn.id)&&<button type="button" disabled={table.columns.length<=1||!table.columns.some(c=>c.id!==menuColumn.id&&c.options.appearance?.print!==false)} onClick={async ()=>{if((await confirmDialog("이 열을 보관할까요? 입력값은 보존됩니다."))){edit(()=>archiveColumn(table,menuColumn.id));setAxis(null);setMenu(null);}}}>열 보관</button>}
      {menuRow>=0&&rowEdit&&onDeleteRows&&<button type="button" onClick={()=>{
        const rows=axis?.kind==="row"&&axisRange?table.rows.slice(axisRange.start,axisRange.end+1):[table.rows[menuRow]];
        setAxis(null);setMenu(null);
        onDeleteRows(rows,()=>edit(()=>({...table,rows:table.rows.filter(row=>!rows.includes(row))})));
      }}>행 삭제</button>}
      {menuRow>=0&&rowEdit&&allowArchive&&<button type="button" onClick={async ()=>{if((await confirmDialog("이 행을 보관할까요?"))){edit(()=>archiveRow(table,table.rows[menuRow].id));setAxis(null);setMenu(null);}}}>행 보관</button>}
    </TableMenu>}
    {error&&<p role="alert">{error}</p>}
    {!!issues.length&&<p className="muted-small" role="status">입력 확인 {issues.length}건</p>}
  </div></TableDataPanelHost.Provider>;
}
