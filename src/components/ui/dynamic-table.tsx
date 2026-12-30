"use client";
import { confirmDialog } from "@/components/ui/feedback-dialog";
import {flushSync} from "react-dom";
import {PickerTrigger, SheetPicker, SheetValues} from "./sheet-picker";
import {useCallback,useEffect,useId,useLayoutEffect,useMemo,useRef,useState,type KeyboardEvent,type ClipboardEvent,type MutableRefObject,type ReactNode,type MouseEvent as ReactMouseEvent} from "react";
import {Undo2,Redo2,Rows3,Columns3,Bold,Underline,List,AlignLeft,AlignCenter,AlignRight,TableCellsMerge as Merge,Baseline,AlignVerticalJustifyStart,AlignVerticalJustifyEnd,Eraser,Maximize2,Expand,Shrink,PanelTop,WrapText,AlignVerticalJustifyCenter,ChevronDown,SlidersHorizontal} from "lucide-react";
import {educationCellLabels} from "@/lib/education-row-links";
import {calculateColumns,type CalculatedColumns,addRow,archiveColumn,archiveRow,restoreColumn,restoreRow,changeColumnType,updateColumn,writeCell,cellText,tableIssues,defaultColumnRegistry,isReference,isRange,type CellValue,type ColumnType,type DynamicTable,type ReferenceOption,type TableColumn,type TableRow} from "@/lib/dynamic-table";
import {rectangle,parseTSV,moveBlock,pasteTarget,selectionCount,pasteRectangle,clearRectangle,extendSeries,type Rectangle,type Position} from "@/lib/dynamic-table-clipboard";
import {captureCopy,clipboardHtml,localSource,copiedArea,pasteStyles,readCopy,writeCopy,type LocalCopy} from "@/lib/sheet-clipboard";
import {stylePalette,applyCellStyle,applyColumnStyle,inspectTableMerge,mergeTableCells,normalizePresentation,presentationIndex,unmergeCells,type CellStyle} from "@/lib/dynamic-table-presentation";
import {headerRuns,setColumnGroup,type ColumnAppearance} from "@/lib/dynamic-column-appearance";
import {getMergePreference} from "@/lib/merge-preference";
import {MergeModeModal} from "@/components/ui/merge-mode-modal";
import {toast} from "@/lib/toast-store";
import {TableMenu} from "./dynamic-table-menu";
import {TableDataPanelHost} from "./dynamic-table-data-panel";
import {Drawer} from "@/components/ui/drawer";
import "./dynamic-table.css";

type CellProps={column:TableColumn;row:TableRow;value:CellValue;change:(v:CellValue)=>void;references:readonly ReferenceOption[];type:ColumnType};
type BuiltinCellProps=CellProps&{
  initialSeed?:string;
  commitRef:MutableRefObject<(()=>boolean)|null>;
  cancelRef:MutableRefObject<boolean>;
  onError:(message:string)=>void;
};
function Cell({column:c,value,change,type,initialSeed,commitRef,cancelRef,onError}:BuiltinCellProps){
  const label=c.name;
  const initialText=initialSeed!==undefined?initialSeed:typeof value==="number"?String(value):typeof value==="string"?value:"";
  const [draft,setDraft]=useState(initialText);
  const draftRef=useRef(initialText);
  const composingRef=useRef(false);
  const committedRef=useRef(false);

  const commit=useCallback(()=>{
    if(committedRef.current||cancelRef.current)return true;
    if(type.editor==="checkbox"){committedRef.current=true;return true;}
    if(type.editor==="number"){
      const trimmed=draftRef.current.trim();
      const nextValue=trimmed===""?null:Number(trimmed.replaceAll(",",""));
      if(nextValue!==null&&!Number.isFinite(nextValue)){
        onError(c.name+" 열에는 숫자를 입력하세요.");
        return false;
      }
      if(nextValue===value||(nextValue===null&&(value===null||value===undefined))&&initialSeed===undefined){
        committedRef.current=true;
        return true;
      }
      committedRef.current=true;
      change(nextValue);
      return true;
    }
    const nextValue=draftRef.current;
    if(nextValue===(typeof value==="string"?value:"")&&initialSeed===undefined){
      committedRef.current=true;
      return true;
    }
    committedRef.current=true;
    change(nextValue);
    return true;
  },[c.name,cancelRef,change,initialSeed,onError,type.editor,value]);

  useLayoutEffect(()=>{
    commitRef.current=commit;
    return()=>{if(commitRef.current===commit)commitRef.current=null;};
  },[commit,commitRef]);

  const emitNumberIfComplete=(raw:string)=>{
    const trimmed=raw.trim();
    if(trimmed===""){change(null);return;}
    if(trimmed==="-"||trimmed==="."||trimmed==="-."||trimmed.endsWith("."))return;
    const n=Number(trimmed.replaceAll(",",""));
    if(Number.isFinite(n))change(n);
  };

  if(type.editor==="checkbox")return <input aria-label={label} type="checkbox" checked={value===true} onChange={e=>change(e.target.checked)}/>;
  if(type.editor==="number")return <input aria-label={label} type="text" inputMode={c.type==="hours"||c.type==="number"?"decimal":"numeric"} value={draft}
    onCompositionStart={()=>{composingRef.current=true;}}
    onCompositionEnd={e=>{composingRef.current=false;const v=e.currentTarget.value;draftRef.current=v;setDraft(v);emitNumberIfComplete(v);}}
    onChange={e=>{const v=e.target.value;draftRef.current=v;setDraft(v);if(!composingRef.current)emitNumberIfComplete(v);}}/>;
  return <textarea aria-label={label} rows={2} value={draft}
    onCompositionStart={()=>{composingRef.current=true;}}
    onCompositionEnd={e=>{composingRef.current=false;const v=e.currentTarget.value;draftRef.current=v;setDraft(v);change(v);}}
    onKeyDown={e=>{
      if(e.nativeEvent.isComposing||composingRef.current||e.keyCode===229)return;
      if(e.altKey&&e.key==="Enter"){
        e.preventDefault();e.stopPropagation();
        const el=e.currentTarget;
        const start=el.selectionStart??draftRef.current.length,end=el.selectionEnd??draftRef.current.length;
        el.setRangeText("\n",start,end,"end");
        const next=el.value;
        draftRef.current=next;setDraft(next);change(next);
      }
    }}
    onChange={e=>{const v=e.target.value;draftRef.current=v;setDraft(v);if(!composingRef.current)change(v);}}/>;
}
function isPicker(c:TableColumn,type?:ColumnType){
  return type?.editor==="date"||type?.editor==="range"||type?.editor==="select"||c.type==="standards"||
    type?.editor==="text"&&!!c.options.choices;
}
const contains=(a:Rectangle,i:number,j:number)=>i>=a.top&&i<=a.bottom&&j>=a.left&&j<=a.right;
const defaultColors=new Map<string,string>();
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

type SheetHistory={undo:DynamicTable[];redo:DynamicTable[]};
const multiple=(a:Rectangle)=>a.top!==a.bottom||a.left!==a.right;

// A single cell can emit many changes, including a picker commit and navigation in the same event.
function useSheetSession(table:DynamicTable,history:SheetHistory){
  const original=useRef<{table:DynamicTable;history:SheetHistory}|null>(null);
  const latest=useRef<DynamicTable|null>(null),recorded=useRef(false),pending=useRef<CellAddress|null>(null);
  useLayoutEffect(()=>{latest.current=null;},[table]);
  return {
    begin:()=>{recorded.current=false;original.current={table,history};},
    previous:()=>original.current,
    close:()=>{original.current=null;recorded.current=false;},
    recorded:()=>recorded.current,
    remember:(next:DynamicTable,group:boolean)=>{latest.current=next;if(group)recorded.current=true;},
    latest:()=>latest.current??table,
    focus:(a:CellAddress|null)=>{pending.current=a;},
    takeFocus:()=>{const next=pending.current;pending.current=null;return next;},
  };
}

type SheetAction = { label: string; run: () => void; disabled?: boolean };
function SheetMenu({label, actions}: {label: string; actions: SheetAction[]}) {
  const [menu,setMenu]=useState<{x:number;y:number;anchor:HTMLButtonElement}|null>(null);
  return <>
    <button type="button" className="dt-tool-labeled" aria-expanded={!!menu}
      onClick={e=>{
        const anchor=e.currentTarget;
        const rect=anchor.getBoundingClientRect();
        setMenu(menu?null:{x:rect.left,y:rect.bottom+5,anchor});
      }}>{label}<ChevronDown size={13}/></button>
    {menu&&<TableMenu label={label+" 메뉴"} position={menu} onClose={()=>setMenu(null)}>
      {actions.map(action=><button type="button" key={action.label} disabled={action.disabled}
        onClick={()=>{setMenu(null);menu.anchor.focus({preventScroll:true});action.run();}}>
        {action.label}
      </button>)}
    </TableMenu>}
  </>;
}

export function DynamicTableEditor({table,onChange,tableLabel,maxRows=500,fileActions,editActions,preparePaste,derivedIds=[],protectedColumns=[],renderDisplay,headerRows,summaryRows,onDeleteRows,historyControl,cellLabel,cellLocked,calculated,allowFormatting=true,allowArchive=true,mode="design",registry=defaultColumnRegistry,references={},renderReference,renderCell,allowRows=false,rowAnchorPrefix,frameless=false,shortcutRowAdd=false,academicYear,semester,historyKey,externalEdit,rowDecorations,columnAppearance=true,allowColumnSettings=mode==="design",inlineReferenceTypes=[],userId,extraToolbar,mergeOptions}:{
  table:DynamicTable;
  tableLabel?:string;
  maxRows?:number;
  fileActions?:SheetAction[];
  editActions?:SheetAction[];
  preparePaste?:(matrix:string[][], left:number)=>string[][];
  derivedIds?:readonly string[];
  protectedColumns?:readonly string[];
  renderDisplay?:(props:CellProps)=>ReactNode;
  headerRows?:ReactNode;
  summaryRows?:ReactNode;
  onDeleteRows?:(rows:TableRow[],remove:()=>void)=>void;
  historyControl?:{undo:boolean;redo:boolean;move:(undo:boolean)=>void};
  cellLabel?:(row:TableRow,column:TableColumn)=>string|undefined;
  cellLocked?:(row:TableRow,column:TableColumn)=>boolean;
  calculated?:CalculatedColumns;allowFormatting?:boolean;allowArchive?:boolean;onChange:(table:DynamicTable,continuing?:boolean,written?:Rectangle)=>void;mode?:"design"|"write"|"read";registry?:ReadonlyMap<string,ColumnType>;references?:Record<string,readonly ReferenceOption[]>;renderCell?:(props:CellProps)=>ReactNode;renderReference?:(column:TableColumn,id:string,label:string)=>ReactNode;allowRows?:boolean;rowAnchorPrefix?:string;frameless?:boolean;shortcutRowAdd?:boolean;academicYear?:number;semester?:number;historyKey?:string|number;externalEdit?:{before:DynamicTable}|null;rowDecorations?:Record<string,readonly string[]>;columnAppearance?:boolean;allowColumnSettings?:boolean;inlineReferenceTypes?:readonly string[];
  userId?:string|null;
  extraToolbar?:ReactNode;
  mergeOptions?:{canSumColumns?:(colIds:string[])=>boolean;allowHorizontal?:(colIds:string[],rowCount:number)=>boolean};
}){
  const [expanded,setExpanded]=useState(false);
  const [error,setError]=useState("");
  const [columnDialog,setColumnDialog]=useState<string|null>(null);
  const [dataPanelHost,setDataPanelHost]=useState<HTMLElement|null>(null);
  const [menu,setMenu]=useState<{kind:"column"|"row"|"cell";id?:string;x:number;y:number;types?:boolean}|null>(null);
  const [renaming,setRenaming]=useState<string|null>(null),[renameText,setRenameText]=useState("");
  const [choiceText,setChoiceText]=useState("");
  const [toolMenu,setToolMenu]=useState<{kind:"color"|"h"|"v";x:number;y:number}|null>(null);
  const [mergeModal,setMergeModal]=useState<{area:Rectangle;normalPreview:string|number|null;sumPreview:number}|null>(null);
  const [groupOpen,setGroupOpen]=useState(false),[groupStart,setGroupStart]=useState(0),[groupEnd,setGroupEnd]=useState(0),[groupLabel,setGroupLabel]=useState("");
  const [activeCell,setActiveCell]=useState<CellAddress|null>(null);
  const [editingCell,setEditingCell]=useState<CellAddress|null>(null);
  const [selectionAnchor,setSelectionAnchor]=useState<CellAddress|null>(null);
  const [axis,setAxis]=useState<{kind:"row"|"column"|"all";start:string;end:string}|null>(null);
  const [pickerSeed,setPickerSeed]=useState<string>();
  const [tints,setTints]=useState(new Map<string,Map<string,string>>());
  const [copied,setCopied]=useState<LocalCopy|null>(null);
  const rowMove=useRef<number|null>(null),logicalRow=useRef<number|null>(null);
  const [drop,setDrop]=useState<number|null>(null);
  const dragColumn=useRef<string|null>(null);
  const [cycle,setCycle]=useState<Rectangle|null>(null);
  const [extra,setExtra]=useState<Rectangle[]>([]);
  const [heights,setHeights]=useState<Record<string,number>>({});
  const resizeRow=useRef<{id:string;y:number;height:number}|null>(null);
  const dragAxis=useRef<"column"|"row"|null>(null);
  const fillSource=useRef<Rectangle|null>(null);
  const [fillPreview,setFillPreview]=useState<Rectangle|null>(null);
  const dragging=useRef(false);
  const mouseStart=useRef<{address:CellAddress;id:number;x:number;y:number;extend:boolean;moved:boolean}|null>(null);
  const entryCaret=useRef<number|null>(null);
  // Direct typing replaces the selection. F2 and double-click keep a text caret.
  const caretEditing=useRef(false);
  const commitCellRef=useRef<(()=>boolean)|null>(null);
  const cancelEditRef=useRef(false);
  const pasteValuesOnlyRef=useRef(false);
  const [mobileToolsOpen,setMobileToolsOpen]=useState(false);
  const touchStart=useRef<{address:CellAddress;id:number;x:number;y:number}|null>(null);
  const [history,setHistory]=useState<{undo:DynamicTable[];redo:DynamicTable[]}>({undo:[],redo:[]});
  const [previousHistoryKey,setPreviousHistoryKey]=useState(historyKey);
  const [previousExternalEdit,setPreviousExternalEdit]=useState(externalEdit);
  if(previousHistoryKey!==historyKey){
    setCopied(null);setCycle(null);setExtra([]);setPreviousHistoryKey(historyKey);setPreviousExternalEdit(externalEdit);setHistory({undo:[],redo:[]});setEditingCell(null);setSelectionAnchor(null);setAxis(null);
  }else if(previousExternalEdit!==externalEdit){
    setCopied(null);setPreviousExternalEdit(externalEdit);
    if(externalEdit&&JSON.stringify(externalEdit.before)!==JSON.stringify(table)){
      setHistory(h=>({undo:[...h.undo.slice(-39),externalEdit.before],redo:[]}));
      setEditingCell(null);setSelectionAnchor(null);setExtra([]);setCycle(null);
    }
  }
  const session=useSheetSession(table,history);
  const restoreFocus=(address=activeCell)=>session.focus(address);
  const [viewWidths,setViewWidths]=useState<Record<string,number>>({});
  const resize=useRef<{columnId:string;startX:number;width:number}|null>(null);
  const [viewportWidth,setViewportWidth]=useState(0);
  const [viewZoom,setViewZoom]=useState<"fit"|number>(100);
  const baseViewWidth=(c:TableColumn)=>c.type==="month"||c.type==="week"?48:c.type==="range"?104:c.width;
  const updateAppearance=(column:TableColumn,patch:Partial<ColumnAppearance>)=>{
    edit(()=>updateColumn(table,column.id,{options:{...column.options,appearance:{...column.options.appearance,...patch}}}));
  };
  const setViewWidth=(c:TableColumn,width:number)=>setViewWidths(prev=>({...(!Object.keys(prev).length&&frameless?Object.fromEntries(table.columns.map(column=>[column.id,viewWidth(column)])):prev),[c.id]:Math.max(c.type==="month"||c.type==="week"?40:60,Math.min(600,Math.round(width)))}));
  const fitWidth=(index:number)=>{
    const col=table.columns[index];
    const sample=scrollRef.current?.querySelector<HTMLElement>('td[data-dt-column="'+index+'"]');
    const context=document.createElement("canvas").getContext("2d");
    if(!context)return;
    if(sample){const style=getComputedStyle(sample);context.font=style.fontWeight+" "+style.fontSize+" "+style.fontFamily;}
    const strings=[col.name,...table.rows.map(r=>cellText(col,r.cells[col.id],references[col.type],registry))];
    const size=strings.reduce((max,s)=>s.split("\n").reduce((n,line)=>Math.max(n,context.measureText(line).width),max),0);
    setViewWidth(col,size+(isPicker(col,registry.get(col.type))?62:42));
  };
  const headerBands=columnAppearance?headerRuns(table.columns):[];
  const calendarColumn=table.columns.find(c=>c.type==="calendar")?.id;
  const labels=useMemo(()=>(rowId:string,columnId:string)=>[...(columnId===calendarColumn?rowDecorations?.[rowId]??[]:[]),...educationCellLabels(table,rowId,columnId)],[calendarColumn,rowDecorations,table]);
  const layout=useMemo(()=>presentationIndex(table,labels),[table,labels]);
  const entryFocus=useRef(false);
  const scrollRef=useRef<HTMLDivElement>(null);
  const shortcutHintId=useId();
  const types=[...registry.values()];
  const derivedSet=useMemo(()=>new Set(derivedIds),[derivedIds]);
  const isCalculatedCol=(columnId:string)=>Boolean(calculated?.[columnId]||derivedSet.has(columnId));
  const edit=(fn:()=>DynamicTable,record=true,groupCell=false,written?:Rectangle|(()=>Rectangle|undefined))=>{try{
    const proposed=calculateColumns(fn(),calculated);
    if(proposed.rows.length>maxRows)throw Error("최대 "+maxRows+"행까지 작성할 수 있습니다.");
    const next=normalizePresentation(proposed);
    if(JSON.stringify(next)===JSON.stringify(table)){setError("");return true;}
    const continuing=!record||(groupCell&&session.recorded());
    onChange(next,!!historyControl&&continuing,typeof written==="function"?written():written);
    session.remember(next,groupCell);
    if(!continuing&&!historyControl)setHistory(h=>({undo:[...h.undo.slice(-39),table],redo:[]}));
    if(copied?.cut)setCopied(null);
    setError("");return true;
  }catch(e){setError(e instanceof Error?e.message:"표 수정 실패");return false;}};
  const traverseHistory=(undo:boolean)=>{
    session.close();setCopied(null);setAxis(null);restoreFocus();
    if(historyControl){
      setEditingCell(null);setSelectionAnchor(null);setCycle(null);setExtra([]);setError("");
      historyControl.move(undo);return;
    }
    const stack=undo?history.undo:history.redo;const next=stack.at(-1);if(!next)return;
    setEditingCell(null);setSelectionAnchor(null);setCycle(null);setExtra([]);setError("");
    setHistory(h=>undo?{undo:h.undo.slice(0,-1),redo:[...h.redo,table]}:{undo:[...h.undo,table],redo:h.redo.slice(0,-1)});
    onChange(next);
  };
  const editable=mode!=="read", design=mode==="design";
  const {issues,invalidCells}=useMemo(()=>{
    const list=tableIssues(table,registry);
    const invalid=new Map<string,string>();
    for(const col of table.columns){
      const type=registry.get(col.type);
      if(!type||type.version!==col.typeVersion)continue;
      for(const row of table.rows){
        const v=row.cells[col.id];
        if(v!==undefined&&!type.valid(v,col.options))invalid.set(row.id+"\0"+col.id,col.name+": 입력값 확인");
      }
    }
    return {issues:list,invalidCells:invalid};
  },[table,registry]);
  const rowEdit=editable&&(design||allowRows);
  useLayoutEffect(()=>{
    if(!frameless||!scrollRef.current)return;
    const node=scrollRef.current;
    const measure=()=>setViewportWidth(node.clientWidth);
    measure();
    if(typeof ResizeObserver==="undefined"){window.addEventListener("resize",measure);return()=>window.removeEventListener("resize",measure);}
    const observer=new ResizeObserver(measure);
    observer.observe(node);
    return()=>observer.disconnect();
  },[frameless]);
  // Fit the unmodified view to available space, allocating spare width to narrative columns.
  // The first manual resize freezes the displayed widths; the template is never changed.
  const autoFit=frameless&&!design&&!Object.keys(viewWidths).length;
  const flexibleColumns=table.columns.filter(c=>!["month","week","range","date","hours","number","checkbox"].includes(c.type));
  const spareWidth=autoFit?Math.max(0,viewportWidth-table.columns.reduce((sum,c)=>sum+baseViewWidth(c),rowEdit?36:0)):0;
  const flexibleWeight=flexibleColumns.reduce((sum,c)=>sum+baseViewWidth(c),0);
  const viewWidth=(c:TableColumn)=>viewWidths[c.id]??Math.min(600,baseViewWidth(c)+(flexibleWeight&&flexibleColumns.includes(c)?Math.floor(spareWidth*baseViewWidth(c)/flexibleWeight):0));
  const displayWidth=(c:TableColumn)=>design?Math.max(c.width,100):viewWidth(c);
  const tableRenderWidth=table.columns.reduce((n,c)=>n+displayWidth(c),rowEdit?36:0);
  const zoom=viewZoom==="fit"?
    (viewportWidth&&tableRenderWidth?Math.max(.65,Math.min(1,viewportWidth/tableRenderWidth)):1):
    viewZoom/100;
  const keyboard=true;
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
  const area=axisArea??cycle??(activePosition?rectangle(anchorPosition??activePosition,activePosition):null);
  const selectedAreas=area?[...extra,area]:[];
  const flushCellDraft=()=>{
    if(!commitCellRef.current)return true;
    return commitCellRef.current();
  };
  const selectAxis=(kind:"row"|"column"|"all",id:string,extend=false,add=false)=>{
    flushCellDraft();
    setCycle(null);setExtra(prev=>add&&area?[...prev,area]:[]);
    setEditingCell(null);setSelectionAnchor(null);
    setAxis(old=>({kind,start:extend&&old?.kind===kind?old.start:id,end:id}));
    const row=kind==="row"?table.rows.find(r=>r.id===id):table.rows[0];
    const column=kind==="column"?table.columns.find(c=>c.id===id):table.columns[0];
    setActiveCell(row&&column?{rowId:layout.owner(row.id,column.id),columnId:column.id}:null);
  };
  const blockFor=(kind:"row"|"column",index:number)=>axis?.kind===kind&&axisRange&&index>=axisRange.start&&index<=axisRange.end?axisRange:{start:index,end:index};
  const moveAxis=(kind:"row"|"column",index:number,to:number)=>{
    setMenu(null);
    if(extra.length||!(kind==="row"?rowEdit:canConfigure))return;
    const {start,end}=blockFor(kind,index),items=kind==="row"?table.rows:table.columns;
    if(to<0||to+end-start>=items.length||to===start)return;
    if(!edit(()=>{
      if(kind==="column")return {...table,columns:moveBlock(table.columns,start,end,to)};
      const next={...table,rows:moveBlock(table.rows,start,end,to)};
      if(normalizePresentation(next).presentation?.merges.length!==table.presentation?.merges.length)
        throw Error("병합된 행 전체를 선택하거나 병합을 해제한 뒤 이동하세요.");
      return next;
    }))return;
    setAxis({kind,start:items[start].id,end:items[end].id});setCycle(null);setSelectionAnchor(null);
    const row=table.rows[kind==="row"?start:0],col=table.columns[kind==="column"?start:0];
    if(row&&col)restoreFocus({rowId:row.id,columnId:col.id});
  };
  const menuAxis=(kind:"row"|"column",id:string)=>{
    const index=(kind==="row"?table.rows:table.columns).findIndex(v=>v.id===id);
    const included=selectedAreas.some(a=>kind==="row"?index>=a.top&&index<=a.bottom:index>=a.left&&index<=a.right);
    if(axis?.kind!==kind||!included)selectAxis(kind,id);
  };
  const selectedRow=activePosition&&table.rows[activePosition.row], selectedColumn=activePosition&&table.columns[activePosition.column];
  const selectedSpan=selectedRow&&selectedColumn?layout.span(selectedRow.id,selectedColumn.id):1;
  const selectedColSpan=selectedRow&&selectedColumn?layout.colSpan(selectedRow.id,selectedColumn.id):1;
  const formatArea=area&&!axisArea&&!selectionAnchor&&(selectedSpan>1||selectedColSpan>1)
    ?{...area,bottom:area.top+selectedSpan-1,right:area.left+selectedColSpan-1}
    :area;
  const lockedMergeCols=new Set([...derivedIds,...(calculated?Object.keys(calculated):[])]);
  const mergeInspection=extra.length
    ?{allowed:false,reason:"연속된 한 범위만 병합할 수 있습니다.",isUnmerge:false,canSum:false,normalPreview:null,sumPreview:null,hidesValues:false}
    :inspectTableMerge(table,formatArea,{lockedColumns:lockedMergeCols,...mergeOptions});
  const mergeButtonLabel=mergeInspection.isUnmerge
    ?"병합 해제"
    :mergeInspection.allowed
      ?"셀 병합"
      :`셀 병합 불가: ${mergeInspection.reason??"선택한 범위를 병합할 수 없습니다."}`;
  useEffect(()=>{
    if(!error)return;
    toast.show({key:"dt-error",message:error,tone:"error"});
  },[error]);
  const openGroup=(start=area?.left??0,end=area?.right??Math.min(1,table.columns.length-1))=>{
    if(!canConfigure||!columnAppearance||!table.columns.length)return;
    flushCellDraft();setEditingCell(null);setGroupStart(start);setGroupEnd(end);
    const labels=new Set(table.columns.slice(start,end+1).map(c=>c.options.appearance?.group??""));
    setGroupLabel(labels.size===1?[...labels][0]:"");setGroupOpen(true);
  };
  const applyGroup=(label:string)=>{
    if(!canConfigure)return;
    edit(()=>({...table,columns:setColumnGroup(table.columns,groupStart,groupEnd,label)}));setGroupOpen(false);
  };
  const setFormat=(style:CellStyle|null)=>{
    if(!formatArea||!editable)return;
    if(extra.length){edit(()=>selectedAreas.reduce((t,a)=>applyCellStyle(t,a,style),table));return;}
    if(canConfigure&&columnAppearance&&(axis?.kind==="column"||axis?.kind==="all")&&axisArea&&(!style||style.underline===undefined)){
      edit(()=>applyColumnStyle(table,formatArea.left,formatArea.right,style));return;
    }
    edit(()=>applyCellStyle(table,formatArea,style));
  };
  const allStyled=(style:"bold"|"underline"|"bullet")=>!!formatArea&&table.rows.slice(formatArea.top,formatArea.bottom+1).every(row=>
    table.columns.slice(formatArea.left,formatArea.right+1).every(column=>
      layout.style(row.id,column.id)?.[style]??(style==="underline"?false:column.options.appearance?.style?.[style])??false));
  const allUnderlined=allStyled("underline"),allBold=allStyled("bold"),allBulleted=allStyled("bullet");
  const toolbarFormat=(style:CellStyle|null)=>{flushCellDraft();restoreFocus();setEditingCell(null);setFormat(style);};
  const applyMergeMode=(targetArea:Rectangle,mergeMode:"normal"|"sum")=>{
    flushCellDraft();restoreFocus();setEditingCell(null);
    edit(()=>mergeTableCells(table,targetArea,mergeMode));
  };
  const runNormalMergeWithConfirm=async(targetArea:Rectangle,info=mergeInspection)=>{
    if(info.hidesValues){
      const shownLabel=info.normalPreview==null||info.normalPreview===""?"빈 값":String(info.normalPreview);
      const ok=await confirmDialog({
        title:"셀 병합 확인",
        description:`첫 셀 값(${shownLabel})만 표시되고 나머지 셀 값은 가려집니다. 병합을 해제하면 모든 원본 값이 복원됩니다.`,
        confirmLabel:"병합",
        cancelLabel:"취소",
      });
      if(!ok){restoreFocus();return;}
    }
    applyMergeMode(targetArea,"normal");
  };
  const handleMergeToggle=async()=>{
    flushCellDraft();restoreFocus();setEditingCell(null);
    if(!formatArea||!mergeInspection.allowed){
      if(mergeInspection.reason)setError(mergeInspection.reason);
      return;
    }
    if(mergeInspection.isUnmerge){
      edit(()=>unmergeCells(table,formatArea));
      return;
    }
    if(mergeInspection.canSum&&mergeInspection.sumPreview!=null){
      const pref=getMergePreference(userId);
      if(pref==="normal"||pref==="sum"){
        applyMergeMode(formatArea,pref);
        return;
      }
      setMergeModal({area:formatArea,normalPreview:mergeInspection.normalPreview,sumPreview:mergeInspection.sumPreview});
      return;
    }
    await runNormalMergeWithConfirm(formatArea,mergeInspection);
  };
  const openTool=(event:ReactMouseEvent,kind:"color"|"h"|"v")=>{
    flushCellDraft();
    const rect=event.currentTarget.getBoundingClientRect();setMenu(null);setEditingCell(null);setToolMenu({kind,x:rect.left,y:rect.bottom});
  };
  const fullColumns=!!axisArea&&(axis?.kind==="column"||axis?.kind==="all");
  const wrapOn=fullColumns&&!!formatArea&&table.columns.slice(formatArea.left,formatArea.right+1).every(c=>c.options.appearance?.wrap!==false);
  const toggleWrap=()=>{if(!canConfigure||!fullColumns||!formatArea)return;edit(()=>({...table,columns:table.columns.map((c,i)=>i>=formatArea.left&&i<=formatArea.right?{...c,options:{...c.options,appearance:{...c.options.appearance,wrap:!wrapOn}}}:c)}));};

  const activeStyle=selectedRow&&selectedColumn?{...selectedColumn.options.appearance?.style,...layout.style(selectedRow.id,selectedColumn.id)}:{};
  const Horizontal=activeStyle.h==="right"?AlignRight:activeStyle.h==="center"?AlignCenter:AlignLeft;
  const Vertical=activeStyle.v==="top"?AlignVerticalJustifyStart:activeStyle.v==="bottom"?AlignVerticalJustifyEnd:AlignVerticalJustifyCenter;
  const clipboardOptions={references,registry,academicYear:academicYear??new Date().getFullYear(),semester,allowRows:rowEdit,newId:()=>crypto.randomUUID()};
  // Bulk edits use the same locks as direct edits, including computed columns.
  const checked=(next:DynamicTable,local?:LocalCopy,target?:Rectangle)=>{
    if(!cellLocked&&!calculated&&!derivedSet.size)return next;
    const rows=new Map(table.rows.map(row=>[row.id,row]));
    for(const row of next.rows){
      const previous=rows.get(row.id);
      if(row===previous)continue;
      for(const col of table.columns){
        if(!isCalculatedCol(col.id)&&!cellLocked?.(previous??row,col))continue;
        const original=previous?.cells[col.id],incoming=row.cells[col.id];
        const offset=target?table.columns.indexOf(col)-target.left:-1;
        const source=local?.cells[0];
        const derived=source&&source.length>1&&offset>=0&&source[offset%source.length].id===col.id&&isCalculatedCol(col.id);
        if(!derived&&incoming!==undefined&&incoming!==""&&JSON.stringify(incoming)!==JSON.stringify(original))
          throw Error(col.name+" 열은 직접 입력할 수 없습니다.");
        if(original!==undefined)row.cells[col.id]=original;
        else delete row.cells[col.id];
      }
    }
    return next;
  };
  const expandMerge=(a:Rectangle)=>{
    let top=a.top,bottom=a.bottom,left=a.left,right=a.right;
    let changed=true;
    while(changed){
      changed=false;
      for(let i=top;i<=bottom;i++){
        const row=table.rows[i];if(!row)continue;
        for(let j=left;j<=right;j++){
          const col=table.columns[j];if(!col)continue;
          const owner=layout.ownerCell(row.id,col.id);
          const ownerRow=owner.rowId===row.id?i:table.rows.findIndex(r=>r.id===owner.rowId);
          const ownerCol=owner.columnId===col.id?j:table.columns.findIndex(c=>c.id===owner.columnId);
          if(ownerRow>=0&&ownerCol>=0){
            const endRow=ownerRow+layout.span(owner.rowId,owner.columnId)-1;
            const endCol=ownerCol+layout.colSpan(owner.rowId,owner.columnId)-1;
            if(ownerRow<top){top=ownerRow;changed=true;}
            if(endRow>bottom){bottom=endRow;changed=true;}
            if(ownerCol<left){left=ownerCol;changed=true;}
            if(endCol>right){right=endCol;changed=true;}
          }
        }
      }
    }
    return {top,bottom,left,right};
  };
  const writeGroup=(row:TableRow,col:TableColumn,value:CellValue)=>{
    if(layout.isSummed(row.id,col.id)){
      throw Error("합산 병합된 셀은 직접 수정할 수 없습니다. 병합을 해제한 뒤 수정해 주세요.");
    }
    const base=session.latest();
    const next=writeCell(base,row.id,col.id,value,registry);
    const span=layout.span(row.id,col.id);
    if(span===1||!layout.isLegacyEqualMerge(row.id,col.id))return next;
    const top=base.rows.findIndex(r=>r.id===row.id);
    if(top<0)return next;
    for(let i=top+1;i<top+span;i++){
      const other=next.rows[i];
      if(!other)break;
      if(cellLocked?.(other,col))throw Error("병합 범위에 잠긴 셀이 있습니다.");
      next.rows[i]={...other,cells:{...other.cells,[col.id]:structuredClone(value)}};
    }
    return next;
  };
  const changeValue=(row:TableRow,col:TableColumn,value:CellValue)=>{
    if((col.type==="month"||col.type==="week")&&!registry.get(col.type)?.valid(value,col.options)){
      const previous=session.previous();
      if(previous&&session.recorded()){
        edit(()=>previous.table,false);setHistory(previous.history);session.begin();
      }
      setError(col.type==="month"?"월은 1~12 사이의 정수로 입력하세요.":"주차는 1~53 사이의 정수로 입력하세요.");
      return;
    }
    edit(()=>writeGroup(row,col,value),true,true);
  };
  const clearSelection=()=>{
    if(!editable)return;
    const hasSummed=selectedAreas.some(a=>{
      const exp=expandMerge(a);
      for(let i=exp.top;i<=exp.bottom;i++){
        const r=table.rows[i];if(!r)continue;
        for(let j=exp.left;j<=exp.right;j++){
          const c=table.columns[j];if(!c)continue;
          if(layout.isSummed(r.id,c.id))return true;
        }
      }
      return false;
    });
    if(hasSummed){
      setError("합산 병합된 셀은 직접 지울 수 없습니다. 먼저 병합을 해제해 주세요.");
      return;
    }
    restoreFocus();
    edit(()=>checked(selectedAreas.reduce((t,a)=>clearRectangle(t,expandMerge(a),registry),table)));
  };
  const columnHasValues=(id:string)=>[...table.rows,...table.retiredRows].some(r=>Object.hasOwn(r.cells,id))||!!table.educationLinks?.links.some(l=>l.column_id===id);
  const renameColumn=(c:TableColumn)=>{if(!canConfigure||protectedColumns.includes(c.id))return;setMenu(null);setRenaming(c.id);setRenameText(c.name);};
  const finishRename=(id:string)=>{const name=renameText.trim();setRenaming(null);if(canConfigure&&name)edit(()=>updateColumn(table,id,{name}));};
  const insertColumn=(index:number,count=1)=>{
    if(!canConfigure)return;
    if(table.columns.length+count>60){setError("최대 60개 열까지 추가할 수 있습니다.");setMenu(null);return;}
    const added:TableColumn[]=Array.from({length:count},()=>({id:crypto.randomUUID(),name:"새 항목",type:"text",typeVersion:registry.get("text")?.version??1,width:160,options:{}}));
    edit(()=>({...table,columns:[...table.columns.slice(0,index),...added,...table.columns.slice(index)]}));
    setMenu(null);setRenaming(added[0].id);setRenameText(added[0].name);
  };
  const changeType=(c:TableColumn,type:ColumnType)=>{
    if(!canConfigure)return;
    edit(()=>{
      const changed=changeColumnType(table,c.id,type);
      if(changed===table)return table;
      const options={appearance:c.options.appearance,required:c.options.required,
        ...(type.editor==="select"?{allowCustom:true,choices:[]}:{})};
      if(type.editor==="select")openRules({...c,options});
      return updateColumn(changed,c.id,{options});
    });
    setMenu(null);
  };
  const openRules=(c:TableColumn)=>{if(!canConfigure)return;flushCellDraft();setEditingCell(null);setMenu(null);setChoiceText((c.options.choices??[]).join("\n"));setColumnDialog(c.id);};
  const updateChoices=(column:TableColumn,patch:Partial<TableColumn["options"]>)=>edit(()=>{
    const options={...column.options,...patch};
    const choices=options.choices??[];
    if(choices.length>100||choices.some(v=>v.length>160))throw Error("선택지는 최대 100개, 각 160자까지 입력할 수 있습니다.");
    const type=registry.get(column.type);
    for(const row of [...table.rows,...table.retiredRows]){
      const value=row.cells[column.id];
      if(value!==undefined&&!type?.valid(value,options))
        throw Error("현재 표나 보관한 행에 사용 중인 항목이 있어요. 선택지를 유지하거나 목록 외 입력을 허용하세요.");
    }
    return updateColumn(table,column.id,{options});
  });
  const showMenu=(event:ReactMouseEvent,kind:"column"|"row"|"cell",id?:string,anchor=false)=>{
    event.preventDefault();event.stopPropagation();flushCellDraft();setEditingCell(null);setToolMenu(null);
    const rect=event.currentTarget.getBoundingClientRect();
    setMenu({kind,id,x:anchor?rect.left:event.clientX,y:anchor?rect.bottom:event.clientY});
  };
  const selectedTable=useRef(table);useLayoutEffect(()=>{selectedTable.current=table;},[table]);
  const cutArea=copied?.cut?copiedArea(table,copied):undefined;
  const capture=(range:Rectangle,cut:boolean)=>{
    const a=expandMerge(range);
    if(cut&&table.rows.slice(a.top,a.bottom+1).some(r=>table.columns.slice(a.left,a.right+1).some(c=>isCalculatedCol(c.id)||cellLocked?.(r,c))))
      throw Error("잠긴 셀이 포함된 범위는 잘라낼 수 없습니다. 복사를 사용하세요.");
    return captureCopy(table,a,clipboardOptions,cut,axis?.kind==="row");
  };
  const paste=(text:string,html:string,valuesOnly=false,literal=false)=>{
    if(!area||!editable)return;
    if(extra.length){setError("붙여넣을 범위를 하나만 선택하세요.");return;}
    const local=literal?undefined:localSource(copied,text,html);
    let result:Rectangle|undefined,focus:CellAddress|undefined;
    const ok=edit(()=>{
      const cut=local?.cut&&!valuesOnly;
      const htmlTable=/<table[\s>]/i.test(html);
      const prose=!htmlTable&&!text.includes("\t")&&!text.includes('""')&&!/^"[^"]*[\r\n][^"]*"(?:\r?\n|$)/.test(text);
      if(!text&&!local)throw Error("복사된 텍스트가 없습니다.");
      const raw=parseTSV(text,literal||prose);
      const start=local?.wholeRow?{...area,left:0}:expandMerge(area);
      const matrix=preparePaste&&!local&&!literal ? preparePaste(raw,start.left) : raw;
      if(!matrix.length)throw Error("입력할 데이터가 없습니다.");
      const target=pasteTarget(start,matrix,!cut&&!axisArea&&!local?.wholeRow);
      result=target.area;
      if(cut&&!cutArea)throw Error("원본이 바뀌어 이동을 취소했습니다.");
      if(cut&&table.columns.slice(result.left,result.right+1).some(c=>isCalculatedCol(c.id)||
        table.rows.slice(target.area.top,target.area.bottom+1).some(r=>cellLocked?.(r,c))))
        throw Error("잠긴 칸으로 이동할 수 없습니다.");
      const base=cut&&cutArea?clearRectangle(table,cutArea,registry):table;
      let next=pasteRectangle(base,{row:result.top,column:result.left},target.values,clipboardOptions,local?.cells);
      if(allowFormatting&&local&&!valuesOnly)next=pasteStyles(next,result,local.cells,cut?cutArea:undefined);
      focus={rowId:next.rows[result.top].id,columnId:next.columns[result.left].id};
      return checked(next,local,result);
    },true,false,()=>result);
    if(!ok||!result||!focus)return;
    if(copied?.cut)setCopied(null);
    session.close();setEditingCell(null);setAxis(null);setSelectionAnchor(null);setExtra([]);
    setActiveCell(focus);restoreFocus(focus);setCycle(multiple(result)?result:null);
  };
  const menuClipboard=async(kind:"copy"|"cut"|"paste"|"values"|"literal")=>{
    const range=area;setMenu(null);if(!range)return;
    if(kind!=="copy"&&!editable)return;
    if(extra.length){setError("복사와 붙여넣기는 연속된 한 범위에서 사용할 수 있어요.");return;}
    try{
      if(kind==="copy"||kind==="cut"){
        const copy=capture(range,kind==="cut");
        await writeCopy(copy);
        if(selectedTable.current!==table)throw Error("표가 변경되었습니다. 다시 복사하세요.");
        restoreFocus();setCopied(copy);setError("");
      }else{
        const {text,html}=await readCopy();
        if(selectedTable.current!==table)throw Error("표가 변경되었습니다. 다시 붙여넣어 주세요.");
        paste(text,html,kind==="values",kind==="literal");
      }
    }catch(err){setError(err instanceof Error&&!(err instanceof DOMException)?err.message:"클립보드에 접근할 수 없습니다. Ctrl+C/X/V로 다시 시도하세요.");}
  };
  const insertRow=(index:number,count=1)=>{
    if(!rowEdit)return;
    edit(()=>{
      if(table.rows.length+count>maxRows)throw Error("최대 "+maxRows+"행까지 작성할 수 있습니다.");
      if(table.rows[index]&&table.columns.some(c=>layout.owner(table.rows[index].id,c.id)!==table.rows[index].id))
        throw Error("병합된 행 사이에 삽입하려면 병합을 먼저 해제하세요.");
      const added=Array.from({length:count},()=>({id:crypto.randomUUID(),cells:{}}));
      setAxis(null);setCycle(null);setSelectionAnchor(null);setExtra([]);
      if(table.columns[0])restoreFocus({rowId:added[0].id,columnId:table.columns[0].id});
      return {...table,rows:[...table.rows.slice(0,index),...added,...table.rows.slice(index)]};
    });
    setMenu(null);
  };
  const axisCount=axisRange&&axis?.kind===menu?.kind?axisRange.end-axisRange.start+1:1;
  const countText=axisCount>1?" "+axisCount+"개":"";
  const menuColumn=menu?.kind==="column"?table.columns.find(c=>c.id===menu.id):undefined;
  const menuRow=menu?.kind==="row"?table.rows.findIndex(r=>r.id===menu.id):menu?.kind==="cell"&&activePosition?activePosition.row:-1;
  const copyEvent=(event:ClipboardEvent<HTMLDivElement>,cut:boolean)=>{
    if((cut&&!editable)||!area||!(event.target instanceof HTMLElement)||!event.target.matches("td[data-dt-row],.dt-axis-row button,.dt-row-select,.dt-header-name"))return;
    event.preventDefault();
    if(extra.length){setError("복사는 연속된 한 범위에서 사용할 수 있어요.");return;}
    try{
      const copy=capture(area,cut);
      event.clipboardData.setData("text/plain",copy.text);
      event.clipboardData.setData("text/html",clipboardHtml(copy));
      setCopied(copy);setError("");
    }catch(err){setError(err instanceof Error?err.message:"복사할 수 없습니다.");}
  };
  const onPaste=(event:ClipboardEvent<HTMLDivElement>)=>{
    const valuesOnly=pasteValuesOnlyRef.current;
    pasteValuesOnlyRef.current=false;
    if(!editable||!area||!(event.target instanceof HTMLElement))return;
    const text=event.clipboardData.getData("text/plain"),html=event.clipboardData.getData("text/html");
    const local=localSource(copied,text,html);
    if(!text&&!local)return;
    const target=event.target;
    const inEditor=!!target.closest(".dt-cell-editor");
    const multiRowSpread=inEditor&&(text.includes("\t")||((text.includes("\n")||text.includes("\r"))&&(!!local||/<table[\s>]/i.test(html))));
    if(!target.matches("td[data-dt-row],.dt-axis-row button,.dt-row-select,.dt-header-name")&&!multiRowSpread)return;
    event.preventDefault();
    if(inEditor)cancelEditRef.current=true;
    paste(text,html,valuesOnly);
  };
  const moveFocus=(row:number,column:number,extend=false,skip?:readonly [number,number])=>{
    if(!flushCellDraft())return false;
    // Resolve merged destinations and skip any covered cells belonging to the origin.
    while(table.columns[column]&&table.rows[row]){
      const c=table.columns[column],target=table.rows[row];
      const owner=layout.ownerCell(target.id,c.id);
      const ownerRowIndex=table.rows.findIndex(r=>r.id===owner.rowId);
      const ownerColIndex=table.columns.findIndex(col=>col.id===owner.columnId);
      if(owner.rowId===activeCell?.rowId&&owner.columnId===activeCell?.columnId){
        if(!skip)return false;
        row+=skip[0];column+=skip[1];continue;
      }
      const next=scrollRef.current?.querySelector<HTMLTableCellElement>(`td[data-dt-row="${ownerRowIndex}"][data-dt-column="${ownerColIndex}"]`);
      if(!next)return false;
      setCycle(null);setExtra([]);setAxis(null);if(extend)setSelectionAnchor(a=>a??activeCell);else setSelectionAnchor(null);
      setEditingCell(null);caretEditing.current=false;session.close();logicalRow.current=ownerRowIndex===row?null:row;
      setActiveCell({rowId:owner.rowId,columnId:owner.columnId});
      next.focus({preventScroll:true});next.scrollIntoView({block:"nearest",inline:"nearest"});
      return true;
    }
    return false;
  };
  const tabbableCell=activeCell&&table.rows.some(r=>r.id===activeCell.rowId)&&table.columns.some(c=>c.id===activeCell.columnId)
    ? activeCell : {rowId:table.rows[0]?.id,columnId:table.columns[0]?.id};

  useLayoutEffect(()=>{
    const address=session.takeFocus();
    if(!address||!keyboard||!table.rows.length||!table.columns.length)return;
    const selected=table.rows.find(r=>r.id===address.rowId)??table.rows[0];
    const column=Math.max(0,table.columns.findIndex(c=>c.id===address.columnId));
    const owner=layout.ownerCell(selected.id,table.columns[column].id);
    const row=table.rows.findIndex(r=>r.id===owner.rowId);
    const col=Math.max(0,table.columns.findIndex(c=>c.id===owner.columnId));
    scrollRef.current?.querySelector<HTMLTableCellElement>('td[data-dt-row="'+row+'"][data-dt-column="'+col+'"]')?.focus({preventScroll:true});
  });

  const beginEdit=(address:CellAddress,caret:number|null=null,explicitCaret=false,seed?:string)=>{
    if(!editable||isCalculatedCol(address.columnId))return;
    if(layout.isSummed(address.rowId,address.columnId)){
      setError("합산 병합된 셀은 직접 수정할 수 없습니다. 병합을 해제한 뒤 수정해 주세요.");
      return;
    }
    if(cellLocked){
      const row=table.rows.find(r=>r.id===address.rowId), column=table.columns.find(c=>c.id===address.columnId);
      if(!row||!column||cellLocked(row,column))return;
    }
    cancelEditRef.current=false;
    const keep=area&&!axisArea&&sameCell(activeCell,address)&&(multiple(area)||extra.length);
    setCycle(keep?area:null);caretEditing.current=explicitCaret;setPickerSeed(seed);if(!keep)setExtra([]);
    if(!sameCell(editingCell,address)){setColumnDialog(null);
      session.begin();
      setSelectionAnchor(null);setAxis(null);
      entryFocus.current=true;
      entryCaret.current=caret;
      setEditingCell(address);
    }
  };
  const finishEdit=(cell:HTMLTableCellElement,cancel=false)=>{
    if(cancel){
      cancelEditRef.current=true;
      const previous=session.previous();
      if(editingCell&&previous&&session.recorded()){
        edit(()=>previous.table,false);setHistory(previous.history);
      }
    }else if(!flushCellDraft()){
      return;
    }
    session.close();
    caretEditing.current=false;
    setEditingCell(null);
    cell.focus({preventScroll:true});
  };
  useLayoutEffect(()=>{
    if(!editable||!editingCell||!entryFocus.current)return;
    entryFocus.current=false;
    const row=table.rows.findIndex(r=>r.id===editingCell.rowId);
    const column=table.columns.findIndex(c=>c.id===editingCell.columnId);
    const cell=scrollRef.current?.querySelector<HTMLTableCellElement>(`td[data-dt-row="${row}"][data-dt-column="${column}"]`);
    const control=cell?.querySelector<HTMLElement>(".dt-cell-editor [data-dt-primary]:not(:disabled)")??
      cell?.querySelector<HTMLElement>(".dt-cell-editor "+entryControlSelector.split(",").join(",.dt-cell-editor "));
    control?.focus({preventScroll:true});
    const caret=entryCaret.current;
    entryCaret.current=null;
    if(control instanceof HTMLTextAreaElement&&control.closest(".dt-picker")&&pickerSeed!==undefined)
      control.setSelectionRange(pickerSeed.length,pickerSeed.length);
    if((control instanceof HTMLTextAreaElement||(control instanceof HTMLInputElement&&control.type==="text"))&&!control.closest(".dt-picker")){
      const at=caret===null?control.value.length:Math.min(caret,control.value.length);
      control.setSelectionRange(at,at);
    }
    if(control instanceof HTMLButtonElement)control.click();
  },[editable,editingCell,table.rows,table.columns,pickerSeed]);
  const [previousEditable,setPreviousEditable]=useState(editable);
  if(previousEditable!==editable){
    setPreviousEditable(editable);
    if(!editable)setEditingCell(null);
  }
  const appendRow=(columnId?:string)=>{
    edit(()=>{
      if(table.rows.length>=maxRows)throw new Error("최대 "+maxRows+"행까지 작성할 수 있습니다.");
      setEditingCell(null);setSelectionAnchor(null);setAxis(null);setExtra([]);setCycle(null);
      const rowId=crypto.randomUUID();
      const next=addRow(session.latest(),rowId);
      const column=columnId??table.columns[0]?.id;
      if(keyboard&&column)restoreFocus({rowId,columnId:column});
      return next;
    });
  };
  const scrollFrame=useRef<number|undefined>(undefined);
  const stopScroll=useCallback(()=>{
    if(scrollFrame.current!==undefined)cancelAnimationFrame(scrollFrame.current);
    scrollFrame.current=undefined;
  },[]);
  const cancelPointer=useCallback(()=>{
    stopScroll();dragging.current=false;mouseStart.current=null;touchStart.current=null;
    dragAxis.current=null;fillSource.current=null;setFillPreview(null);
  },[stopScroll]);
  const cancelDrag=useCallback(()=>{
    cancelPointer();rowMove.current=null;dragColumn.current=null;setDrop(null);
  },[cancelPointer]);
  useLayoutEffect(()=>{
    const release=(e:PointerEvent)=>{if(!(e.target instanceof Node)||!scrollRef.current?.contains(e.target))cancelDrag();};
    const escape=(e:globalThis.KeyboardEvent)=>{if(e.key==="Escape")cancelDrag();};
    window.addEventListener("pointerup",release,true);
    window.addEventListener("keydown",escape,true);
    window.addEventListener("blur",cancelDrag);
    return ()=>{
      stopScroll();window.removeEventListener("pointerup",release,true);
      window.removeEventListener("keydown",escape,true);window.removeEventListener("blur",cancelDrag);
    };
  },[cancelDrag,stopScroll]);
  const scrollEdge=(x:number,y:number)=>{
    stopScroll();
    const scroller=scrollRef.current;
    if(!scroller||!(dragging.current||dragAxis.current||fillSource.current||rowMove.current!==null))return;
    const tick=()=>{
      const b=scroller.getBoundingClientRect();
      const dy=y>Math.min(innerHeight,b.bottom)-28?12:y<Math.max(0,b.top)+28?-12:0;
      const dx=x>Math.min(innerWidth,b.right)-28?12:x<Math.max(0,b.left)+28?-12:0;
      if(!dy&&!dx)return;
      const top=scroller.scrollTop,left=scroller.scrollLeft;
      scroller.scrollBy(dx,dy);
      if(top!==scroller.scrollTop||left!==scroller.scrollLeft)scrollFrame.current=requestAnimationFrame(tick);
    };
    scrollFrame.current=requestAnimationFrame(tick);
  };
  const endDrag=()=>{
    const source=fillSource.current;
    if(source&&fillPreview){
      if(!edit(()=>{
        const next=checked(extendSeries(table,source,fillPreview,clipboardOptions));
        return allowFormatting?pasteStyles(next,fillPreview,captureCopy(table,source,clipboardOptions).cells):next;
      },true,false,fillPreview)){cancelDrag();return;}
      setSelectionAnchor({rowId:table.rows[source.top].id,columnId:table.columns[source.left].id});
      moveFocus(fillPreview.bottom,fillPreview.right,true);
    }
    cancelDrag();
  };
  const stepCell=(cell:HTMLTableCellElement,key:"Enter"|"Tab",reverse=false)=>{
    const direction=reverse?-1:1,row=Number(cell.dataset.dtRow),column=Number(cell.dataset.dtColumn);
    if(area&&!axisArea&&!extra.length&&(area.top!==area.bottom||area.left!==area.right)){
      const h=area.bottom-area.top+1,w=area.right-area.left+1;
      const vertical=key==="Enter";
      const offset=vertical?(column-area.left)*h+row-area.top:(row-area.top)*w+column-area.left;
      for(let i=1;i<h*w;i++){
        const n=(offset+i*direction+h*w)%(h*w);
        const r=area.top+(vertical?n%h:Math.floor(n/w));
        const j=area.left+(vertical?Math.floor(n/h):n%w);
        if(layout.isCovered(table.rows[r].id,table.columns[j].id))continue;
        if(moveFocus(r,j)){setCycle(area);return;}
      }
    }
    if(key==="Enter"){
      if(!moveFocus(row+direction,column,false,[direction,0])){
        if(!reverse&&editingCell&&rowEdit&&table.rows.length<maxRows)appendRow(table.columns[column].id);
        else finishEdit(cell);
      }
      return;
    }
    const width=table.columns.length;
    for(let n=row*width+column+direction;n>=0&&n<table.rows.length*width;n+=direction){
      const r=Math.floor(n/width),j=n%width;
      if(!layout.isCovered(table.rows[r].id,table.columns[j].id)&&moveFocus(r,j))return;
    }
    if(!reverse&&rowEdit&&table.rows.length<maxRows)appendRow();
    else finishEdit(cell);
  };
  const jump=(row:number,column:number,step:readonly [number,number])=>{
    const filled=(r:number,j:number)=>{
      const value=table.rows[r].cells[table.columns[j].id];
      return value!=null&&value!==""&&(!Array.isArray(value)||value.length>0)&&
        (!isReference(value)||!!value.ids.length||!!value.note)&&(!isRange(value)||!!value.start||!!value.end);
    };
    let r=row,j=column;
    const [dy,dx]=step;
    if(!table.rows[r+dy]||!table.columns[j+dx])return;
    const continuous=filled(r,j)&&filled(r+dy,j+dx);
    while(table.rows[r+dy]&&table.columns[j+dx]){
      const next=filled(r+dy,j+dx);
      if(continuous&&!next)break;
      r+=dy;j+=dx;
      if(!continuous&&next)break;
    }
    return {row:r,column:j};
  };
  const onTableKeyDown=(event:KeyboardEvent<HTMLDivElement>)=>{
    const target=event.target;
    if(event.defaultPrevented||!(target instanceof HTMLElement)||!event.currentTarget.contains(target)||
      target.closest('[data-dt-sidepanel],.dt-rules-panel,.dt-picker'))return;
    const cell=target.closest<HTMLTableCellElement>("td[data-dt-row][data-dt-column]");
    const modifier=event.ctrlKey||event.metaKey,key=event.key.toLowerCase();
    const selected=target===cell||target.matches(".dt-axis-row button,.dt-row-select,.dt-header-name");
    if(editable&&modifier&&event.shiftKey&&key==="v"){
      pasteValuesOnlyRef.current=true;
      return;
    }
    if(event.nativeEvent.isComposing||event.keyCode===229){
      if(editable&&cell&&target===cell&&activeCell&&selectedRow&&selectedColumn){
        const type=registry.get(selectedColumn.type);
        const canType=type&&type.version===selectedColumn.typeVersion&&!isCalculatedCol(selectedColumn.id)&&!cellLocked?.(selectedRow,selectedColumn);
        if(canType&&(type.editor==="text"||type.editor==="reference"||type.editor==="select"||type.editor==="date"||type.editor==="range")){
          flushSync(()=>beginEdit(activeCell,0,false,""));
          cell.querySelector<HTMLTextAreaElement|HTMLInputElement>(".dt-cell-editor textarea,.dt-cell-editor input")?.select();
        }
      }
      return;
    }
    if(editable&&modifier&&!event.altKey&&!event.shiftKey&&key==="enter"&&
      (cell||target.closest("[data-dt-add-row]"))){
      if(cell&&area&&(multiple(area)||extra.length)){
        event.preventDefault();
        if(!flushCellDraft())return;
        const latest=session.latest();
        const latestRow=activePosition?latest.rows[activePosition.row]:undefined;
        if(axisArea||!editingCell||!activePosition||!latestRow||!selectedColumn||!cellText(selectedColumn,latestRow.cells[selectedColumn.id],references[selectedColumn.type],registry)){
          setError("범위에 채울 값을 먼저 입력하세요.");return;
        }
        const src=rectangle(activePosition,activePosition);
        if(edit(()=>checked(selectedAreas.reduce((t,a)=>extendSeries(t,src,a,clipboardOptions,false),latest)),true,true,area)){
          finishEdit(cell);setCycle(area);
        }
        return;
      }
      if(rowEdit){
        event.preventDefault();
        if(!event.repeat){
          if(!flushCellDraft())return;
          appendRow(cell?table.columns[Number(cell.dataset.dtColumn)]?.id:undefined);
        }
        return;
      }
    }
    if(selected&&!event.altKey){
      if(editable&&modifier&&(key==="z"||key==="y")){event.preventDefault();traverseHistory(key==="z"&&!event.shiftKey);return;}
      if(modifier&&key==="a"){event.preventDefault();if(table.columns[0])selectAxis("all",table.columns[0].id);return;}
      if(editable&&modifier&&area&&(key==="d"||key==="r")){
        event.preventDefault();
        edit(()=>checked(selectedAreas.reduce((t,a)=>{
          const source=key==="d"?{...a,bottom:a.top}:{...a,right:a.left};
          const next=extendSeries(t,source,a,clipboardOptions,false);
          return allowFormatting?pasteStyles(next,a,captureCopy(t,source,clipboardOptions).cells):next;
        },table)),true,false,extra.length?undefined:area);
        return;
      }
      if(editable&&allowFormatting&&modifier&&(key==="b"||key==="u")){
        event.preventDefault();setFormat(key==="b"?{bold:!allBold}:{underline:!allUnderlined});return;
      }
      if(editable&&!modifier&&(key==="delete"||key==="backspace")&&area){
        event.preventDefault();clearSelection();return;
      }
      if(key==="escape"){setCopied(null);setCycle(null);setSelectionAnchor(null);setAxis(null);setExtra([]);return;}
    }
    if(selected&&axis&&axis.kind!=="all"&&axisRange){
      const delta=arrows[event.key]?.[axis.kind==="row"?0:1];
      if(delta&&event.shiftKey&&!modifier){
        event.preventDefault();const item=axisItems[axisEnd+delta];if(item)selectAxis(axis.kind,item.id,true);return;
      }
      if(delta&&event.altKey&&axis.kind==="row"&&rowEdit){
        event.preventDefault();moveAxis("row",axisStart,axisRange.start+delta);return;
      }
    }
    if(!cell)return;
    const rowIndex=Number(cell.dataset.dtRow),colIndex=Number(cell.dataset.dtColumn);
    const row=table.rows[rowIndex],col=table.columns[colIndex],type=registry.get(col.type);
    const address={rowId:row.id,columnId:col.id},value=row.cells[col.id];
    if(event.shiftKey&&event.key==="F10"){
      event.preventDefault();flushCellDraft();setEditingCell(null);
      const r=cell.getBoundingClientRect();setMenu({kind:"cell",x:r.left,y:r.bottom});return;
    }
    if(target!==cell){
      if(key==="escape"){event.preventDefault();finishEdit(cell,true);return;}
      if(!target.matches("textarea,input"))return;
      if(event.altKey&&key==="enter"&&target instanceof HTMLTextAreaElement){
        event.preventDefault();
        const start=target.selectionStart;
        target.setRangeText("\n",start,target.selectionEnd,"end");
        target.dispatchEvent(new Event("input",{bubbles:true}));return;
      }
      if(modifier||event.altKey)return;
      if(key==="enter"||key==="tab"){
        event.preventDefault();stepCell(cell,key==="enter"?"Enter":"Tab",event.shiftKey);return;
      }
      if(key==="f2"){event.preventDefault();caretEditing.current=!caretEditing.current;return;}
      if(caretEditing.current&&type?.editor!=="number")return;
    }
    const step=arrows[event.key];
    if(event.altKey){
      if(editable&&target===cell&&key==="arrowdown"&&isPicker(col,type)){
        event.preventDefault();beginEdit(address);
      }
      return;
    }
    if(step){
      event.preventDefault();
      const next=modifier?jump(rowIndex,colIndex,step):{row:step[1]?logicalRow.current??rowIndex:rowIndex+step[0],column:colIndex+step[1]};
      if(next)moveFocus(next.row,next.column,event.shiftKey,step);
      return;
    }
    if(target!==cell)return;
    if(key===" "&&(event.shiftKey||modifier)){
      event.preventDefault();selectAxis(modifier?"column":"row",modifier?col.id:row.id);return;
    }
    if(key==="home"||key==="end"){
      event.preventDefault();
      let r=modifier?0:rowIndex,j=0;
      if(key==="end"){
        j=table.columns.length-1;
        if(modifier){
          j=0;
          table.rows.forEach((item,i)=>table.columns.forEach((column,k)=>{
            if(cellText(column,item.cells[column.id],references[column.type],registry)){r=i;j=Math.max(j,k);}
          }));
        }
      }
      moveFocus(r,j,event.shiftKey);return;
    }
    if(modifier)return;
    if(key==="enter"||key==="tab"){
      event.preventDefault();stepCell(cell,key==="enter"?"Enter":"Tab",event.shiftKey);return;
    }
    if(!editable||!type||type.version!==col.typeVersion||isCalculatedCol(col.id)||cellLocked?.(row,col))return;
    if(layout.isSummed(row.id,col.id)&&(key==="f2"||event.key.length===1)){
      event.preventDefault();
      setError("합산 병합된 셀은 직접 수정할 수 없습니다. 병합을 해제한 뒤 수정해 주세요.");
      return;
    }
    if(type.editor==="checkbox"&&(key===" "||key==="f2")){
      event.preventDefault();edit(()=>writeGroup(row,col,value!==true));return;
    }
    if(key==="f2"){event.preventDefault();beginEdit(address,null,true);return;}
    if(event.key.length!==1)return;
    const numeric=type.editor==="number"&&/^[\d.-]$/.test(event.key);
    const hybrid=type.editor==="reference"&&inlineReferenceTypes.includes(col.type);
    const picker=isPicker(col,type)||type.editor==="reference"&&!hybrid;
    if(!picker&&type.editor!=="text"&&!hybrid&&!numeric)return;
    event.preventDefault();if(event.repeat)return;
    flushSync(()=>beginEdit(address,null,false,event.key));
    if(hybrid){
      const first={ids:value!==undefined&&isReference(value)?value.ids:[],note:event.key};
      edit(()=>writeGroup(row,col,first),true,true);
    }else if(!picker&&(type.editor==="text"||(type.editor==="number"&&/^\d$/.test(event.key)))){
      edit(()=>writeGroup(row,col,type.editor==="number"?Number(event.key):event.key),true,true);
    }
  };
  const renderColumnHeader=(c:TableColumn,i:number,rowSpan?:number)=><th key={c.id} scope="col" rowSpan={rowSpan} onContextMenu={editable?e=>{menuAxis("column",c.id);showMenu(e,"column",c.id);}:undefined} style={{width:displayWidth(c)}}>
        <div className="dt-heading">{editable?<div className="dt-header-controls">
          {renaming===c.id&&canConfigure?<input autoFocus aria-label="열 이름 수정" maxLength={160} value={renameText} onFocus={e=>e.currentTarget.select()} onChange={e=>setRenameText(e.target.value)} onBlur={()=>finishRename(c.id)} onKeyDown={e=>{if(e.key==="Enter"){e.preventDefault();finishRename(c.id);}if(e.key==="Escape"){e.preventDefault();setRenaming(null);}}}/>:<button type="button" className="dt-header-name" draggable={canConfigure}
            onDragStart={e=>{dragColumn.current=c.id;e.dataTransfer.effectAllowed="move";e.dataTransfer.setData("text/plain",c.name);}}
            onDragOver={e=>{if(canConfigure&&dragColumn.current)e.preventDefault();}}
            onDrop={e=>{e.preventDefault();const from=table.columns.findIndex(x=>x.id===dragColumn.current);dragColumn.current=null;if(canConfigure&&from>=0){
              const {start,end}=blockFor("column",from);
              moveAxis("column",from,i>end?i-(end-start):i<start?i:start);
            }}}
            onDragEnd={()=>{dragColumn.current=null;}} title={canConfigure?"더블클릭하여 열 이름 수정":"열 선택"} onClick={e=>selectAxis("column",c.id,e.shiftKey,e.ctrlKey||e.metaKey)} onDoubleClick={()=>renameColumn(c)}>{c.name||"이름 없음"}</button>}
          <button type="button" className="dt-column-menu-button" aria-label={c.name+" 열 설정"} aria-expanded={menu?.kind==="column"&&menu.id===c.id} title="열 메뉴" onClick={e=>{if(menu?.id===c.id&&menu.kind==="column"){setMenu(null);return;}menuAxis("column",c.id);showMenu(e,"column",c.id,true);}}><span aria-hidden="true">⌄</span></button>
        </div>:c.name}{design&&<small>{registry.get(c.type)?.label??"미지원 유형"}</small>}</div>
        {!design&&<span className="dt-column-resize" role="separator" aria-orientation="vertical" aria-label={c.name+" 보기 너비 조절"} aria-valuemin={c.type==="month"||c.type==="week"?40:60} aria-valuemax={600} aria-valuenow={viewWidth(c)} tabIndex={0}
          onDoubleClick={()=>fitWidth(i)} onPointerDown={e=>{if(e.button!==0)return;e.preventDefault();resize.current={columnId:c.id,startX:e.clientX,width:viewWidth(c)};e.currentTarget.setPointerCapture(e.pointerId);}}
          onPointerMove={e=>{const drag=resize.current;if(drag?.columnId===c.id)setViewWidth(c,drag.width+(e.clientX-drag.startX)/zoom);}}
          onPointerUp={()=>{resize.current=null;}} onPointerCancel={()=>{resize.current=null;}} onLostPointerCapture={()=>{resize.current=null;}}
          onKeyDown={e=>{if(e.key==="ArrowLeft"||e.key==="ArrowRight"){e.preventDefault();e.stopPropagation();setViewWidth(c,viewWidth(c)+(e.key==="ArrowLeft"?-10:10));}}}/>}
      </th>;
  const hasSecondaryTools=Boolean((editable&&allowFormatting)||(canConfigure&&columnAppearance)||editable);
  return <TableDataPanelHost.Provider value={dataPanelHost}><div className={"dt-editor dt-editor--document"+(frameless?" dt-editor--sheet":"")} data-expanded={expanded||undefined} onKeyDown={e=>{
      if(e.key==="Escape"&&copied?.cut&&!editingCell){setCopied(null);e.preventDefault();return;}
      if(expanded&&e.key==="Escape"&&!editingCell&&!menu&&!toolMenu&&!e.defaultPrevented&&!groupOpen&&!mergeModal){e.preventDefault();setExpanded(false);return;}
      if(keyboard)onTableKeyDown(e);
    }} onCopy={e=>copyEvent(e,false)} onCut={e=>copyEvent(e,true)} onPaste={onPaste} onPointerUp={endDrag} onPointerCancel={cancelPointer} onPointerMove={e=>{if(e.buttons===1)scrollEdge(e.clientX,e.clientY);}} onPointerLeave={stopScroll}>
    <div className="dt-toolbar dt-document-toolbar">
      {canConfigure&&<button type="button" className="dt-tool-labeled" title="열 추가" onClick={()=>insertColumn(table.columns.length)}><Columns3 size={16} aria-hidden="true"/> 열 추가</button>}
      {fileActions?.length && <SheetMenu label="파일" actions={fileActions}/>}
      {editable && editActions?.length && <SheetMenu label="편집" actions={editActions}/>}
      {rowEdit && fileActions ? <SheetMenu label="삽입" actions={[{label:"행 추가",run:()=>appendRow(),disabled:table.rows.length>=maxRows}]}/> : rowEdit&&<button type="button" data-dt-add-row aria-keyshortcuts="Control+Enter" onClick={()=>appendRow()} className="dt-tool-labeled" title="행 추가"><Rows3 size={16} aria-hidden="true"/> 행 추가</button>}
      {editable&&<div className="dt-icon-group" role="group" aria-label="실행 이력">
        <button type="button" className="dt-icon-tool" title="실행 취소 (Ctrl+Z)" aria-label="실행 취소" disabled={historyControl?!historyControl.undo:!history.undo.length} onClick={()=>traverseHistory(true)}><Undo2 size={17} aria-hidden="true"/></button>
        <button type="button" className="dt-icon-tool" title="다시 실행 (Ctrl+Y)" aria-label="다시 실행" disabled={historyControl?!historyControl.redo:!history.redo.length} onClick={()=>traverseHistory(false)}><Redo2 size={17} aria-hidden="true"/></button>
      </div>}
      {hasSecondaryTools&&<button type="button" className="dt-tool-labeled dt-mobile-tools-toggle" aria-expanded={mobileToolsOpen} onClick={()=>setMobileToolsOpen(v=>!v)}><SlidersHorizontal size={15} aria-hidden="true"/> {(editable&&allowFormatting)||(canConfigure&&columnAppearance)?"서식":"도구"}</button>}
      <div className="dt-toolbar-secondary" data-open={mobileToolsOpen||undefined}>
      {editable&&allowFormatting&&<>
        <div className="dt-icon-group" role="group" aria-label="글자 서식">
          <button type="button" className="dt-icon-tool" title="굵게 (Ctrl+B)" aria-label="굵게" aria-pressed={allBold} disabled={!formatArea} onClick={()=>toolbarFormat({bold:!allBold})}><Bold size={17} aria-hidden="true"/></button>
          <button type="button" className="dt-icon-tool" title="밑줄 (Ctrl+U)" aria-label="밑줄" aria-pressed={allUnderlined} disabled={!formatArea} onClick={()=>toolbarFormat({underline:!allUnderlined})}><Underline size={17} aria-hidden="true"/></button>
          <button type="button" className="dt-icon-tool" title="글머리 기호" aria-label="글머리 기호" aria-pressed={allBulleted} disabled={!formatArea} onClick={()=>toolbarFormat({bullet:!allBulleted})}><List size={17} aria-hidden="true"/></button>
          <button type="button" className="dt-icon-tool dt-menu-tool" title="글자 색" aria-label="글자 색" disabled={!formatArea} onClick={e=>openTool(e,"color")}><Baseline size={17} style={{color:activeStyle.color&&activeStyle.color!=="ink"?stylePalette[activeStyle.color]:undefined}} aria-hidden="true"/><ChevronDown size={11}/></button>
        </div>
        <div className="dt-icon-group" role="group" aria-label="정렬과 줄바꿈">
          <button type="button" className="dt-icon-tool dt-menu-tool" title="가로 정렬" aria-label="가로 정렬" disabled={!formatArea} onClick={e=>openTool(e,"h")}><Horizontal size={17}/><ChevronDown size={11}/></button>
          <button type="button" className="dt-icon-tool dt-menu-tool" title="세로 정렬" aria-label="세로 정렬" disabled={!formatArea} onClick={e=>openTool(e,"v")}><Vertical size={17}/><ChevronDown size={11}/></button>
          <button type="button" className="dt-icon-tool" title="선택한 열 자동 줄바꿈" aria-label="열 자동 줄바꿈" aria-pressed={wrapOn} disabled={!fullColumns||!canConfigure} onClick={toggleWrap}><WrapText size={17}/></button>
        </div>
        <div className="dt-icon-group" role="group" aria-label="병합 및 서식 초기화">
          <button type="button" className="dt-icon-tool" title={mergeButtonLabel} aria-label={mergeButtonLabel} aria-pressed={mergeInspection.isUnmerge} disabled={!mergeInspection.allowed} onClick={()=>void handleMergeToggle()}><Merge size={17} aria-hidden="true"/></button>
          <button type="button" className="dt-icon-tool" title="서식 지우기 (내용 유지)" aria-label="서식 초기화" disabled={!formatArea} onClick={()=>toolbarFormat(null)}><Eraser size={17} aria-hidden="true"/></button>
        </div>
      </>}
      {canConfigure&&columnAppearance&&<button type="button" className="dt-tool-labeled" title="선택한 열을 하나의 상위 헤더로 묶기" onClick={()=>openGroup()}><PanelTop size={16} aria-hidden="true"/> 상위 헤더</button>}
      {/* Reserving the selection count prevents a narrow toolbar from wrapping between pointerdown and pointerup. */}
      <small className="dt-table-count">{table.columns.length}열 · {table.rows.length}행{(
        <span style={{ visibility:area?"visible":"hidden" }}> · {selectionCount(selectedAreas)}셀 선택</span>
      )}</small>
      {editable&&<details className="dt-shortcut-details"><summary>단축키</summary><small id={shortcutHintId} className="dt-keyboard-help">클릭하여 선택 · 입력하여 대체 · 더블클릭/F2로 편집 · Enter/Tab 아래/오른쪽 이동 · Shift로 반대 방향 · Alt+Enter 줄바꿈 · Alt+↓ 목록 열기 · 목록에서 방향키와 Space로 복수 선택 · 열 문자/행 번호로 전체 선택 · 열 화살표로 메뉴 · 우클릭/Shift+F10으로 작업 메뉴 · Ctrl+클릭으로 셀 선택 · Shift+방향키/드래그 범위 선택 · Esc 취소 · Ctrl+C/X/V 복사/잘라내기/붙여넣기 · Ctrl+Shift+V 값만 붙여넣기 · 범위 입력 후 Ctrl+Enter로 채우기 · 행 선택 후 Alt+↑/↓로 이동 · Ctrl+D/R 아래/오른쪽 채우기 · Ctrl+Z/Y 실행 취소/다시 실행 · Delete 지우기{rowEdit&&" · 단일 셀에서 Ctrl+Enter로 행 추가"}</small></details>}
      </div>
      {extraToolbar&&<div className="dt-extra-toolbar" style={{display:"inline-flex",alignItems:"center",gap:"4px",marginLeft:"auto"}}>{extraToolbar}</div>}
      {frameless&&!design&&<label className="dt-view-zoom">표 보기
        <select aria-label="표 보기 배율" value={viewZoom} onChange={e=>setViewZoom(e.target.value==="fit"?"fit":Number(e.target.value))}>
          <option value="fit">화면 맞춤</option>
          {[75,90,100,110,125,150].map(value=><option key={value} value={value}>{value}%</option>)}
        </select>
      </label>}
      {!design&&<button type="button" className="dt-width-reset dt-icon-tool" aria-label="보기 너비 초기화" title="보기 너비 초기화" onClick={()=>setViewWidths({})} disabled={!Object.keys(viewWidths).length}><Maximize2 size={16} aria-hidden="true"/></button>}
      {frameless&&<button className="dt-icon-tool" type="button" aria-label={expanded?"전체 화면 닫기":"전체 화면"} title={expanded?"전체 화면 닫기":"전체 화면"} aria-pressed={expanded} onClick={()=>setExpanded(!expanded)}>{expanded?<Shrink size={16}/>:<Expand size={16}/>}</button>}
      {canConfigure&&columnAppearance&&<Drawer open={groupOpen} onOpenChange={setGroupOpen} title="상위 헤더 설정" description="연속된 열을 선택하여 같은 상위 제목으로 묶습니다. 셀 내용과 다른 열 설정은 변경하지 않습니다." size="sm"
        footer={<><button type="button" className="dt-drawer-btn" onClick={()=>applyGroup("")}>상위 헤더 해제</button><button type="button" className="dt-drawer-btn dt-drawer-btn--primary" disabled={!groupLabel.trim()||groupEnd<groupStart} onClick={()=>applyGroup(groupLabel)}>적용</button></>}>
        <div className="dt-header-group-fields">
          <label>시작 열<select value={groupStart} onChange={e=>{const n=Number(e.target.value);setGroupStart(n);setGroupEnd(v=>Math.max(n,v));}}>{table.columns.map((c,i)=><option key={c.id} value={i}>{c.name}</option>)}</select></label>
          <label>끝 열<select value={groupEnd} onChange={e=>setGroupEnd(Number(e.target.value))}>{table.columns.map((c,i)=>i>=groupStart&&<option key={c.id} value={i}>{c.name}</option>)}</select></label>
          <label>상위 헤더 이름<input value={groupLabel} maxLength={80} onChange={e=>setGroupLabel(e.target.value)} placeholder="수업·평가 계획"/></label>
          <small>{groupEnd-groupStart+1}개 열 · {table.columns.slice(groupStart,groupEnd+1).map(c=>c.name).join(" / ")}</small>
        </div>
      </Drawer>}
    </div>
    <div className="dt-editor-workspace"><div ref={scrollRef} className={frameless?"dt-scroll dt-scroll--frameless":"dt-scroll"}><table aria-label={tableLabel} className="dt-grid" style={{width:tableRenderWidth,minWidth:0,zoom}} aria-describedby={editable&&(design||rowEdit)?shortcutHintId:undefined}>{<colgroup>{rowEdit&&<col style={{width:36}}/>}{table.columns.map(c=><col key={c.id} style={{width:displayWidth(c)}}/>)}</colgroup>}<thead className={headerBands.length?"dt-grouped-head":undefined}>
      {editable&&<tr className="dt-axis-row">{rowEdit&&<th className="dt-rowtools"><button type="button" aria-label="표 전체 선택" aria-pressed={axis?.kind==="all"} disabled={!table.columns.length} onClick={()=>selectAxis("all",table.columns[0].id)}>◩</button></th>}{table.columns.map((c,i)=><th key={c.id} scope="col"><button type="button" aria-label={c.name+" 열 선택"} aria-pressed={axis?.kind==="all"||axis?.kind==="column"&&!!axisRange&&i>=axisRange.start&&i<=axisRange.end} onPointerDown={e=>{if(e.button===0&&e.pointerType==="mouse"){dragAxis.current="column";selectAxis("column",c.id,e.shiftKey,e.ctrlKey||e.metaKey);}}}
          onPointerEnter={e=>{if(dragAxis.current==="column"&&e.buttons===1)selectAxis("column",c.id,true);}}
          data-highlight={area&&i>=area.left&&i<=area.right||undefined} onContextMenu={e=>{menuAxis("column",c.id);showMenu(e,"column",c.id);}} onClick={e=>{if(e.detail===0||e.nativeEvent instanceof PointerEvent&&e.nativeEvent.pointerType!=="mouse")selectAxis("column",c.id,e.shiftKey,e.ctrlKey||e.metaKey);}}>{i<26?String.fromCharCode(65+i):String.fromCharCode(64+Math.floor(i/26))+String.fromCharCode(65+i%26)}</button></th>)}</tr>}
      {headerRows}
      {headerBands.length?<><tr className="dt-header-bands">
        {rowEdit&&<th scope="col" className="dt-rowtools" rowSpan={2}>행</th>}
        {headerBands.flatMap(group=>group.label?[<th key={"group:"+group.start} scope="colgroup" colSpan={group.span} className="dt-group-label">{canConfigure?<button type="button" className="dt-group-edit" onClick={()=>openGroup(group.start,group.start+group.span-1)} title="상위 헤더 수정">{group.label} ⌄</button>:group.label}</th>]:table.columns.slice(group.start,group.start+group.span).map((c,i)=>renderColumnHeader(c,group.start+i,2)))}
      </tr><tr>{table.columns.map((c,i)=>c.options.appearance?.group?renderColumnHeader(c,i):null)}</tr></>:<tr>
      {rowEdit&&<th scope="col" className="dt-rowtools">행</th>}
      {table.columns.map((c,i)=>renderColumnHeader(c,i))}
      {!table.columns.length&&!design&&<th>열 없음</th>}
    </tr>}</thead><tbody>
      {table.rows.map((r,i)=><tr key={r.id}
        data-row-drop={drop===i?"before":drop===table.rows.length&&i===drop-1?"after":undefined}
        onDragOver={e=>{
          if(rowMove.current===null)return;
          e.preventDefault();scrollEdge(e.clientX,e.clientY);
          const rect=e.currentTarget.getBoundingClientRect();
          setDrop(i+Number(e.clientY>=rect.top+rect.height/2));
        }}
        onDrop={e=>{
          const from=rowMove.current;if(from===null)return;
          e.preventDefault();cancelDrag();
          const {start,end}=blockFor("row",from);
          const boundary=drop??i;
          if(boundary<start||boundary>end+1)moveAxis("row",from,boundary<start?boundary:boundary-(end-start+1));
        }} style={{height:heights[r.id]}} id={rowAnchorPrefix?rowAnchorPrefix+r.id:undefined} tabIndex={rowAnchorPrefix?-1:undefined}>
        {rowEdit&&<th scope="row" className="dt-rowtools"><button type="button" className="dt-row-select" data-highlight={area&&i>=area.top&&i<=area.bottom||undefined} aria-label={i+1+"행 선택"} aria-pressed={axis?.kind==="row"&&!!axisRange&&i>=axisRange.start&&i<=axisRange.end||axis?.kind==="all"} onPointerDown={e=>{if(e.button===0&&e.pointerType==="mouse"){dragAxis.current="row";selectAxis("row",r.id,e.shiftKey,e.ctrlKey||e.metaKey);}}}
          onPointerEnter={e=>{if(dragAxis.current==="row"&&e.buttons===1)selectAxis("row",r.id,true);}}
          onClick={e=>{if(e.detail===0||e.nativeEvent instanceof PointerEvent&&e.nativeEvent.pointerType!=="mouse")selectAxis("row",r.id,e.shiftKey,e.ctrlKey||e.metaKey);}} onContextMenu={e=>{menuAxis("row",r.id);showMenu(e,"row",r.id);}}>{i+1}</button>
          {!extra.length&&axis?.kind==="row"&&axisRange&&i>=axisRange.start&&i<=axisRange.end&&
            <span draggable className="dt-row-grip" title="선택한 행을 끌어서 이동"
              onContextMenu={e=>showMenu(e,"row",r.id)} onDragStart={e=>{rowMove.current=i;e.dataTransfer.effectAllowed="move";e.dataTransfer.setData("text/plain","");}}
              onDragEnd={cancelDrag}>⠿</span>}
          <span className="dt-row-resize" title="행 높이 조절 · 더블클릭으로 자동 맞춤"
            onDoubleClick={()=>setHeights(prev=>{const next={...prev};delete next[r.id];return next;})}
            onPointerDown={e=>{if(e.button!==0)return;e.preventDefault();resizeRow.current={id:r.id,y:e.clientY,height:e.currentTarget.closest("tr")!.getBoundingClientRect().height/zoom};e.currentTarget.setPointerCapture(e.pointerId);}}
            onPointerMove={e=>{const start=resizeRow.current;if(start?.id===r.id)setHeights(prev=>({...prev,[r.id]:Math.min(900,Math.max(26,start.height+(e.clientY-start.y)/zoom))}));}}
            onLostPointerCapture={()=>{resizeRow.current=null;}}/></th>}
        {table.columns.map((c,j)=>{if(layout.isCovered(r.id,c.id))return null;const type=registry.get(c.type),refs=references[c.type]??[],v=r.cells[c.id];const format=columnAppearance?{...c.options.appearance?.style,...layout.style(r.id,c.id)}:undefined;const rowspan=layout.span(r.id,c.id);const colspan=layout.colSpan(r.id,c.id);const summed=layout.isSummed(r.id,c.id);const sumVal=summed?layout.sumValue(r.id,c.id):null;const shown=summed&&sumVal!=null?String(sumVal):documentCellText(c,v,refs,registry);const props=type?{column:c,row:r,value:v??type.empty(),change:(next:CellValue)=>changeValue(r,c,next),references:refs,type}:null;const address={rowId:r.id,columnId:c.id};const calcCell=isCalculatedCol(c.id);const canEdit=editable&&!calcCell&&!summed&&!cellLocked?.(r,c)&&!!props&&type?.version===c.typeVersion;const isEditing=canEdit&&sameCell(editingCell,address);const hybrid=type?.editor==="reference"&&inlineReferenceTypes.includes(c.type);const picker=isPicker(c,type)||type?.editor==="reference"&&!hybrid,date=type?.editor==="date"||type?.editor==="range";const invalidMsg=invalidCells.get(r.id+"\0"+c.id);

          const inArea=selectedAreas.some(a=>contains(a,i,j));
          const colors=tints.get(c.id)??defaultColors;
          return <td key={c.id} aria-readonly={!canEdit||undefined} aria-invalid={invalidMsg?true:undefined} data-calculated={calcCell||undefined} data-invalid={invalidMsg?true:undefined} data-picker={(canEdit&&(picker||hybrid))||undefined} data-column-id={c.id} aria-label={cellLabel?.(r,c)} rowSpan={rowspan>1?rowspan:undefined} colSpan={colspan>1?colspan:undefined}
          data-dt-fill={fillPreview&&contains(fillPreview,i,j)||undefined} data-dt-merged={(rowspan>1||colspan>1)||undefined} data-dt-summed={summed||undefined} data-dt-bold={format?.bold||undefined} data-dt-underline={format?.underline||undefined} data-dt-color={format?.color}
          data-dt-cut={cutArea&&contains(cutArea,i,j)||undefined} data-dt-h={format?.h} data-dt-v={format?.v} data-dt-kind={c.type} data-dt-nowrap={columnAppearance&&c.options.appearance?.wrap===false||undefined} data-dt-compact={(c.type==="month"||c.type==="week"||c.type==="range")?true:undefined} className={(isEditing?"dt-cell--editing":sameCell(activeCell,address)?"dt-cell--selected":"dt-cell--display")+(inArea?" dt-cell--range":"")} data-dt-row={keyboard?i:undefined} data-dt-column={keyboard?j:undefined} tabIndex={keyboard?(tabbableCell.rowId===r.id&&tabbableCell.columnId===c.id?0:-1):undefined} onFocus={keyboard?e=>{if(!e.currentTarget.contains(e.target))return;if(cycle&&e.target===e.currentTarget&&!sameCell(activeCell,address))setCycle(null);if(editingCell&&!sameCell(editingCell,address))setEditingCell(null);setActiveCell(cell=>sameCell(cell,address)?cell:address);}:undefined}
          onPointerDown={e=>{
            if(e.button===2&&inArea){e.preventDefault();return;}
            logicalRow.current=null;
            if(e.button!==0||!(e.target instanceof Element)||!e.currentTarget.contains(e.target)||e.target.closest(".dt-cell-editor,button,input,.dt-fill-handle"))return;
            if(e.pointerType!=="mouse"){touchStart.current={address,id:e.pointerId,x:e.clientX,y:e.clientY};return;}
            e.preventDefault();
            if(editingCell&&!sameCell(editingCell,address)&&!flushCellDraft())return;
            setCycle(null);setExtra(prev=>(e.ctrlKey||e.metaKey)&&area?[...prev,area]:[]);
            setAxis(null);mouseStart.current={address,id:e.pointerId,x:e.clientX,y:e.clientY,extend:e.shiftKey||e.ctrlKey||e.metaKey,moved:false};
            setSelectionAnchor(e.shiftKey?selectionAnchor??activeCell??address:address);
            dragging.current=true;e.currentTarget.focus({preventScroll:true});
          }}
          onPointerUp={e=>{
            if(!(e.target instanceof Element)||!e.currentTarget.contains(e.target)||e.target.closest(".dt-cell-editor,button,input,.dt-fill-handle"))return;
            if(e.pointerType==="mouse"){
              const start=mouseStart.current;
              if(!start||start.id!==e.pointerId||start.extend||start.moved||!sameCell(start.address,address))return;
              setSelectionAnchor(null);
            }else{
              const touch=touchStart.current;touchStart.current=null;
              if(!touch||e.pointerId!==touch.id||!sameCell(touch.address,address)||Math.hypot(e.clientX-touch.x,e.clientY-touch.y)>10)return;
              if(editingCell&&!sameCell(editingCell,address)&&!flushCellDraft())return;
              setAxis(null);setSelectionAnchor(null);setExtra([]);e.currentTarget.focus({preventScroll:true});
              if(summed&&editable)setError("합산 병합된 셀은 직접 수정할 수 없습니다. 병합을 해제한 뒤 수정해 주세요.");
              else if(canEdit)beginEdit(address);
            }
          }}
          onDoubleClick={canEdit||summed?e=>{
            if(e.target instanceof Element&&e.target.closest(".dt-cell-editor,button,input,.dt-fill-handle"))return;
            if(summed){
              if(editable)setError("합산 병합된 셀은 직접 수정할 수 없습니다. 병합을 해제한 뒤 수정해 주세요.");
              return;
            }
            beginEdit(address,null,true);
          }:undefined}
          onPointerEnter={e=>{
            const source=fillSource.current;
            if(editable&&source&&e.buttons===1){
              const down=i-source.bottom,right=j-source.right;
              setFillPreview(Math.max(down,right)<=0?null:down>=right?{...source,bottom:i}:{...source,right:j});
            }else if(dragging.current&&e.pointerType==="mouse"&&(e.buttons&1)){
              if(mouseStart.current&&!sameCell(mouseStart.current.address,address))mouseStart.current.moved=true;
              e.currentTarget.focus({preventScroll:true});
            }else if(!e.buttons){dragging.current=false;mouseStart.current=null;}
          }}
          onContextMenu={e=>{
            if(e.target instanceof Element&&e.target.closest(".dt-cell-editor"))return;
            e.preventDefault();flushCellDraft();setEditingCell(null);
            if(!inArea){setCycle(null);setAxis(null);setExtra([]);setSelectionAnchor(null);setActiveCell(address);e.currentTarget.focus({preventScroll:true});}
            showMenu(e,"cell");
          }}
          onBlur={isEditing&&!picker?e=>{
            if(e.relatedTarget instanceof Node&&e.currentTarget.contains(e.relatedTarget))return;
            if(hybrid&&(!e.relatedTarget||e.relatedTarget instanceof Element&&e.relatedTarget.closest('[role="dialog"],[role="alertdialog"],[data-dt-sidepanel]')))return;
            if(!cancelEditRef.current)flushCellDraft();
            setEditingCell(current=>sameCell(current,address)?null:current);
          }:undefined}
          title={invalidMsg??(summed?"합산 병합된 셀 (수정하려면 병합 해제)":type?.editor==="range"&&!isEditing?cellText(c,v,refs,registry):undefined)}
          >{summed&&sumVal!=null ? <span className="dt-display-value">{shown}</span> : picker&&props ? <>
            <div className="dt-picker-display" data-open={isEditing||undefined}>
              {renderDisplay?.(props)??(date?<span className="dt-display-value">{shown}</span>:<SheetValues {...props} colors={colors}/>)}
              {canEdit&&<PickerTrigger date={date} label={c.name} open={()=>{
                setActiveCell(address);beginEdit(address);
              }}/>}
            </div>
            {isEditing&&<div className="dt-cell-editor dt-cell-editor--inline">
              <SheetPicker {...props} colors={colors} initial={pickerSeed} options={clipboardOptions}
                month={Number(r.cells[table.columns.find(col=>col.type==="month")?.id??""])||undefined}
                report={setError} tint={(id,tint)=>setTints(old=>new Map(old).set(c.id,new Map(colors).set(id,tint)))}
                finish={(key,reverse)=>{
                  if(key==="blur"){setEditingCell(current=>sameCell(current,address)?null:current);return;}
                  const td=scrollRef.current?.querySelector<HTMLTableCellElement>('td[data-dt-row="'+i+'"][data-dt-column="'+j+'"]');
                  if(!td)return;
                  if(key==="Tab"||key==="Enter")stepCell(td,key,reverse);
                  else finishEdit(td,key==="Escape");
                }}>{renderCell?.(props)}</SheetPicker>
            </div>}
          </>:(isEditing&&props?<div className="dt-cell-editor dt-cell-editor--inline">{renderCell?.(props)??<Cell {...props} initialSeed={pickerSeed} commitRef={commitCellRef} cancelRef={cancelEditRef} onError={setError}/>}</div>:
          (props?renderDisplay?.(props):undefined)??(hybrid&&v!==undefined&&isReference(v)?<>
            <span className="dt-display-value">{format?.bullet&&v.note?v.note.split("\n").map((line,n)=><span className="dt-bullet-line" key={n}>{line}</span>):v.note}</span>
            {v.ids.map(id=><small key={id} className="dt-inline-reference-label">{renderReference?.(c,id,refs.find(ref=>ref.id===id)?.label??id)??refs.find(ref=>ref.id===id)?.label??id}</small>)}
          </>:<span className={["assessment","calendar"].includes(c.type)&&shown?"dt-linked-value":"dt-display-value"}>{format?.bullet&&shown?shown.split("\n").map((line,n)=><span className="dt-bullet-line" key={n}>{line}</span>):shown}</span>))}
          {!isEditing&&c.id===calendarColumn&&rowDecorations?.[r.id]?.map(item=><small className="dt-cross-curricular" key={item}>{item}</small>)}
          {educationCellLabels(table,r.id,c.id).map((label,i)=><small className="dt-cross-curricular" key={"education:"+i}>{label}</small>)}
          {editable&&area&&!axisArea&&!editingCell&&!extra.length&&area.bottom===i&&area.right===j&&canEdit&&
            <span aria-hidden="true" title="아래 또는 오른쪽으로 채우기" className="dt-fill-handle"
              onPointerDown={e=>{if(e.button===0){e.preventDefault();e.stopPropagation();fillSource.current=area;}}}/>}
          </td>;})}
      </tr>)}
      {!table.rows.length&&<tr><td colSpan={Math.max(1,table.columns.length+(rowEdit?1:0))} tabIndex={shortcutRowAdd&&editable&&rowEdit?0:undefined} data-dt-add-row={shortcutRowAdd&&editable&&rowEdit?true:undefined} aria-keyshortcuts={shortcutRowAdd&&editable&&rowEdit?"Control+Enter":undefined}>{shortcutRowAdd&&editable&&rowEdit?"Ctrl+Enter로 첫 행을 입력하세요.":"작성된 행이 없습니다."}</td></tr>}
    </tbody>{summaryRows&&<tfoot>{summaryRows}</tfoot>}{!summaryRows&&shortcutRowAdd&&rowEdit&&<tfoot className="dt-touch-row-entry"><tr><td colSpan={Math.max(1,table.columns.length+1)}><button type="button" onClick={()=>appendRow()}>새 줄 입력</button></td></tr></tfoot>}</table>{fileActions && rowEdit && <button type="button" className="dt-tool-labeled dt-add-bottom" data-dt-add-row
        aria-keyshortcuts="Control+Enter" disabled={table.rows.length>=maxRows} onClick={()=>appendRow()}><Rows3 size={16}/> 행 추가</button>}</div>
    {configuredColumn&&canConfigure&&<aside className="dt-rules-panel" aria-label="데이터·출력 설정">
      <header><strong>{configuredColumn.name} · 데이터 설정</strong><button type="button" aria-label="데이터 설정 닫기" onClick={()=>setColumnDialog(null)}>×</button></header>
      {configuredColumn.type==="select"&&<>
        <label>선택지 (한 줄에 하나)<textarea rows={7} value={choiceText} onChange={e=>setChoiceText(e.target.value)}/></label>
        <button type="button" onClick={()=>updateChoices(configuredColumn,{choices:[...new Set(choiceText.split("\n").map(v=>v.trim()).filter(Boolean))]})}>선택지 적용</button>
        <label><input type="checkbox" disabled={!!configuredColumn.options.multiple&&[...table.rows,...table.retiredRows].some(r=>{const v=r.cells[configuredColumn.id];return Array.isArray(v)&&v.length>1;})}
          checked={!!configuredColumn.options.multiple} onChange={e=>updateChoices(configuredColumn,{multiple:e.target.checked})}/> 복수 선택</label>
        <label><input type="checkbox" checked={!!configuredColumn.options.allowCustom}
          onChange={e=>updateChoices(configuredColumn,{allowCustom:e.target.checked})}/> 목록 외 입력 허용</label>
      </>}
      <label><input type="checkbox" checked={!!configuredColumn.options.required} onChange={e=>edit(()=>updateColumn(table,configuredColumn.id,{options:{...configuredColumn.options,required:e.target.checked}}))}/> 필수 작성</label>
      <label><input type="checkbox" checked={configuredColumn.options.appearance?.print!==false} disabled={configuredColumn.options.appearance?.print!==false&&!table.columns.some(c=>c.id!==configuredColumn.id&&c.options.appearance?.print!==false)} onChange={e=>updateAppearance(configuredColumn,{print:e.target.checked})}/> 출력 포함</label>
      <label><input type="checkbox" checked={configuredColumn.options.appearance?.merge!==false} onChange={e=>updateAppearance(configuredColumn,{merge:e.target.checked})}/> 셀 병합 허용</label>
      <label>출력 기본 너비 (px)<input type="number" min={60} max={600} key={configuredColumn.id} defaultValue={configuredColumn.width} onBlur={e=>{const width=e.currentTarget.valueAsNumber;if(Number.isInteger(width)&&width>=60&&width<=600)edit(()=>updateColumn(table,configuredColumn.id,{width}));else e.currentTarget.value=String(configuredColumn.width);}}/></label>
      <small>학교 배부 양식의 데이터 규칙은 담당자만 수정할 수 있습니다.</small>
    </aside>}<div ref={setDataPanelHost} className="dt-data-panel-host"/></div>
    {allowArchive&&((canConfigure&&table.retiredColumns.length>0)||(rowEdit&&table.retiredRows.length>0))&&<details className="dt-archive"><summary>보관함{canConfigure?` · 열 ${table.retiredColumns.length}개`:""}{rowEdit?` · 행 ${table.retiredRows.length}개`:""}</summary><div className="dt-toolbar">{canConfigure&&table.retiredColumns.map(c=><button key={c.id} type="button" disabled={table.columns.length>=60} onClick={()=>edit(()=>restoreColumn(table,c.id))}>{c.name} 복원</button>)}{rowEdit&&table.retiredRows.map(r=><button key={r.id} type="button" disabled={table.rows.length>=maxRows} onClick={()=>edit(()=>restoreRow(table,r.id))}>행 {r.id.slice(0,6)} 복원</button>)}</div></details>}
    {toolMenu&&<TableMenu position={toolMenu} label="서식 메뉴" onClose={()=>setToolMenu(null)}>
      {toolMenu.kind==="color"&&<div className="dt-color-palette">{([["ink","검정"],["red","빨강"],["blue","파랑"],["green","초록"],["violet","보라"]] as const).map(([color,label])=><button type="button" key={color} title={label} aria-label={label} onClick={()=>{toolbarFormat({color});setToolMenu(null);}}><span style={{background:stylePalette[color]}}/></button>)}</div>}
      {toolMenu.kind==="h"&&<>
        <button type="button" onClick={()=>{toolbarFormat({h:"left"});setToolMenu(null);}}><AlignLeft size={16}/>왼쪽 정렬</button>
        <button type="button" onClick={()=>{toolbarFormat({h:"center"});setToolMenu(null);}}><AlignCenter size={16}/>가운데 정렬</button>
        <button type="button" onClick={()=>{toolbarFormat({h:"right"});setToolMenu(null);}}><AlignRight size={16}/>오른쪽 정렬</button>
      </>}
      {toolMenu.kind==="v"&&<>
        <button type="button" onClick={()=>{toolbarFormat({v:"top"});setToolMenu(null);}}>위쪽 정렬</button>
        <button type="button" onClick={()=>{toolbarFormat({v:"middle"});setToolMenu(null);}}>세로 가운데 정렬</button>
        <button type="button" onClick={()=>{toolbarFormat({v:"bottom"});setToolMenu(null);}}>아래쪽 정렬</button>
      </>}
    </TableMenu>}
    {menu&&<TableMenu position={menu} label="표 편집 메뉴" onClose={()=>setMenu(null)}>
      {menuColumn&&canConfigure&&!protectedColumns.includes(menuColumn.id)&&<>
        <button type="button" onClick={()=>setMenu({...menu,types:!menu.types})}>열 유형 수정 <span>›</span></button>
        {menu.types&&<div className="dt-menu-types">{types.map(t=><button type="button" key={t.id} disabled={t.id!==menuColumn.type&&columnHasValues(menuColumn.id)} onClick={()=>changeType(menuColumn,t)}>{t.id===menuColumn.type?"✓ ":""}{t.id==="select"?"드롭다운":t.label}</button>)}</div>}
        <button type="button" onClick={()=>renameColumn(menuColumn)}>열 이름 변경</button>
        <button type="button" onClick={()=>openRules(menuColumn)}>데이터·출력 설정</button>
        <button type="button" onClick={()=>{const index=table.columns.indexOf(menuColumn);setMenu(null);openGroup(index,index);}}>상위 헤더</button>
        <hr/>
        <button type="button" disabled={!!extra.length} onClick={()=>insertColumn(axisRange?.start??table.columns.indexOf(menuColumn),axisCount)}>왼쪽에 열{countText} 삽입</button>
        <button type="button" disabled={!!extra.length} onClick={()=>insertColumn((axisRange?.end??table.columns.indexOf(menuColumn))+1,axisCount)}>오른쪽에 열{countText} 삽입</button>
        <button type="button" disabled={!!extra.length||blockFor("column",table.columns.indexOf(menuColumn)).start===0} onClick={()=>moveAxis("column",table.columns.indexOf(menuColumn),blockFor("column",table.columns.indexOf(menuColumn)).start-1)}> 왼쪽으로 이동</button>
        <button type="button" disabled={!!extra.length||blockFor("column",table.columns.indexOf(menuColumn)).end===table.columns.length-1} onClick={()=>moveAxis("column",table.columns.indexOf(menuColumn),blockFor("column",table.columns.indexOf(menuColumn)).start+1)}> 오른쪽으로 이동</button>
        <hr/>
      </>}
      {menuColumn&&!design&&<button type="button" onClick={()=>{fitWidth(table.columns.indexOf(menuColumn));setMenu(null);}}>내용에 열 너비 맞추기</button>}
      {menu.kind==="row"&&menuRow>=0&&<button type="button" onClick={()=>{setHeights(prev=>{const next={...prev};for(const row of table.rows.slice(axisRange?.start??menuRow,(axisRange?.end??menuRow)+1))delete next[row.id];return next;});setMenu(null);}}>내용에 행 높이 맞추기</button>}
      {editable&&<button type="button" disabled={!area} onClick={()=>void menuClipboard("cut")}>잘라내기 <span>Ctrl+X</span></button>}
      <button type="button" disabled={!area} onClick={()=>void menuClipboard("copy")}>복사 <span>Ctrl+C</span></button>
      {editable&&<>
        <button type="button" disabled={!area} onClick={()=>void menuClipboard("paste")}>붙여넣기 <span>Ctrl+V</span></button>
        <button type="button" disabled={!area} onClick={()=>void menuClipboard("values")}>값만 붙여넣기 <span>Ctrl+Shift+V</span></button>
        <button type="button" disabled={!area} onClick={()=>void menuClipboard("literal")}>원문 그대로 여러 행에 붙여넣기</button>
      </>}
      {editable&&<hr/>}
      {menuRow>=0&&rowEdit&&<>
        <button type="button" disabled={!!extra.length} onClick={()=>insertRow(axis?.kind==="row"&&axisRange?axisRange.start:menuRow,menu.kind==="row"?axisCount:1)}>위에 행{menu.kind==="row"?countText:""} 삽입</button>
        <button type="button" disabled={!!extra.length} onClick={()=>insertRow((axis?.kind==="row"&&axisRange?axisRange.end:menuRow)+1,menu.kind==="row"?axisCount:1)}>아래에 행{menu.kind==="row"?countText:""} 삽입</button>
        {menu.kind==="row"&&<>
          <button type="button" disabled={!!extra.length||blockFor("row",menuRow).start===0} onClick={()=>moveAxis("row",menuRow,blockFor("row",menuRow).start-1)}> 위로 이동</button>
          <button type="button" disabled={!!extra.length||blockFor("row",menuRow).end===table.rows.length-1} onClick={()=>moveAxis("row",menuRow,blockFor("row",menuRow).start+1)}> 아래로 이동</button>
        </>}
        <hr/>
      </>}
      {editable&&allowFormatting&&<>
        {mergeInspection.isUnmerge ? (
          <button type="button" onClick={()=>{if(formatArea)edit(()=>unmergeCells(table,formatArea));setMenu(null);}}>병합 해제</button>
        ) : (
          <>
            <button type="button" disabled={!mergeInspection.allowed||!formatArea} title={mergeInspection.reason} onClick={()=>{setMenu(null);if(formatArea)void runNormalMergeWithConfirm(formatArea,mergeInspection);}}>일반 병합</button>
            {mergeInspection.canSum&&<button type="button" disabled={!formatArea} onClick={()=>{setMenu(null);if(formatArea)applyMergeMode(formatArea,"sum");}}>합산 병합</button>}
          </>
        )}
      </>}
      {editable&&<button type="button" disabled={!area} onClick={()=>{setMenu(null);if(area)clearSelection();}}>{menu.kind==="row"?"행":menu.kind==="column"?"열":"선택"} 데이터 지우기</button>}
      {allowArchive&&menuColumn&&canConfigure&&!protectedColumns.includes(menuColumn.id)&&<button type="button" disabled={!!extra.length||axisCount>1||table.columns.length<=1||!table.columns.some(c=>c.id!==menuColumn.id&&c.options.appearance?.print!==false)} onClick={async ()=>{if((await confirmDialog("이 열을 보관할까요? 입력값은 보존됩니다."))){edit(()=>archiveColumn(table,menuColumn.id));setAxis(null);setMenu(null);}}}>열 보관</button>}
      {menuRow>=0&&rowEdit&&onDeleteRows&&<button type="button" disabled={!!extra.length} onClick={()=>{
        const rows=axis?.kind==="row"&&axisRange?table.rows.slice(axisRange.start,axisRange.end+1):[table.rows[menuRow]];
        setAxis(null);setMenu(null);
        onDeleteRows(rows,()=>edit(()=>({...table,rows:table.rows.filter(row=>!rows.includes(row))})));
      }}>행{menu.kind==="row"?countText:""} 삭제</button>}
      {menuRow>=0&&rowEdit&&allowArchive&&<button type="button" disabled={!!extra.length} onClick={async ()=>{if(await confirmDialog("선택한 행"+(menu.kind==="row"?countText:"")+"을 보관할까요?")){
        if(selectedTable.current!==table){setError("표가 변경되었습니다. 다시 선택하세요.");setMenu(null);return;}
        const list=axis?.kind==="row"&&axisRange?table.rows.slice(axisRange.start,axisRange.end+1):[table.rows[menuRow]];
        edit(()=>list.reduce((t,r)=>archiveRow(t,r.id),table));setAxis(null);setMenu(null);
      }}}>행{menu.kind==="row"?countText:""} 보관</button>}
    </TableMenu>}
    {mergeModal&&<MergeModeModal
      open
      userId={userId}
      normalPreview={mergeModal.normalPreview}
      sumPreview={mergeModal.sumPreview}
      onSelect={(chosenMode)=>{
        const target=mergeModal.area;
        setMergeModal(null);
        applyMergeMode(target,chosenMode);
      }}
      onCancel={()=>{setMergeModal(null);restoreFocus();}}
    />}
    <p className="sr-only" role="alert">{error}</p>
    {!!issues.length&&<p className="muted-small" role="status">입력 확인 {issues.length}건</p>}
  </div></TableDataPanelHost.Provider>;
}
