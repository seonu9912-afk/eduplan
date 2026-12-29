import { DataValidationRenderMode, type IWorksheetData, UndoCommand, RedoCommand } from "@univerjs/core";
import { MoveRangeMutation, SetRangeValuesMutation, type IMoveRangeMutationParams, type ISetRangeValuesMutationParams } from "@univerjs/sheets";
import { changeGridColumns, curriculumGrid, mergeLayout, editGrid, orderGridRows, rowLimit, sortGrid, withLayout, workbookData, type GridChange, type GridSource } from "../curriculum-grid";
import type { CurriculumDocument } from "../curriculum-design";
import type { TableRow } from "../dynamic-table";
import { parseTSV } from "../dynamic-table-clipboard";
import { restoreColumns } from "../curriculum-layout";
import { mountWorkbook } from "./workbook";

type Position={row:number;col:number;height:number;width:number};
export type RibbonAction="review"|"free"|"settings"|"weeks"|"adjust"|"close"|"classic"|"groups"|"subjects";
type Events={
  editable:boolean;canClose:boolean;
  ribbon:(action:RibbonAction)=>void;
  change:(doc:CurriculumDocument)=>void;
  remove:(rows:TableRow[])=>Promise<void>;
  history:(undo:boolean)=>void;
  select:(selection:Position&{address:string})=>void;
  reset:(error?:string)=>void;
};
const structural=new Set(["insert-col","remove-col","move-columns","insert-row","remove-rows","move-rows","reorder-range"]);
const geometry=new Set(["set-worksheet-col-width","set-worksheet-row-height"]);
const blocked=new Set(["insert-sheet","remove-sheet","set-worksheet-column-count","set-worksheet-row-count"]);
const key=(data?:{custom?:Record<string,unknown>|null|void})=>typeof data?.custom?.key==="string"?data.custom.key:null;

export function startCurriculum(container:HTMLElement,source:GridSource,events:Events,position:Position){
  const spare=Array.from({length:16},()=>crypto.randomUUID());
  let grid=curriculumGrid(source,spare);
  const session=mountWorkbook(container,workbookData(grid),true);
  const {api,book,handles}=session;
  const sheet=book.getActiveSheet();
  let disposed=false,internal=false,restarting=false;
  const writes=new Map<string,{row:number;col:number;write:boolean;format:boolean}>();
  let structure="",order:Record<number,number>={},resize=false,merging=false;
  let pending:ReturnType<typeof setTimeout>|undefined;
  let ownUpdate:CurriculumDocument|undefined;
  let touched=new Set<string>();
  let moved:Position|undefined;

  function commit(next:CurriculumDocument){
    ownUpdate=next;
    events.change(next);
  }
  function readStructure(snapshot:Partial<IWorksheetData>){
    if(structure==="reorder-range")return commit(sortGrid(grid,Object.fromEntries(Object.entries(order).map(([k,v])=>[Number(k)-1,v-1]))));
    if(structure.includes("col")){
      const ids=Array.from({length:snapshot.columnCount??0},(_,j)=>key(snapshot.columnData?.[j]));
      if(structure!=="insert-col"&&ids.includes(null))throw Error("열 연결을 확인하세요.");
      return commit(changeGridColumns(grid,ids));
    }
    const ids=Array.from({length:snapshot.rowCount??0},(_,i)=>key(snapshot.rowData?.[i]));
    const footer=grid.all.slice(grid.rows.length).map(r=>r.id);
    if(ids[0]!=="band"||ids[1]!=="header"||!footer.every((id,i)=>ids[ids.length-footer.length+i]===id))
      throw Error("머리글과 합계는 이동하거나 삭제할 수 없습니다.");
    const body=ids.slice(2,-footer.length);
    if(structure==="remove-rows"){
      const deleted=grid.source.table.rows.filter(r=>!body.includes(r.id));
      if(!deleted.length)return events.reset();
      // The old document remains authoritative until confirmation resolves.
      void events.remove(deleted).finally(()=>{if(!disposed)events.reset();});
      return;
    }
    commit(orderGridRows(grid,body));
  }

  function flush(){
    if(pending)clearTimeout(pending);
    pending=undefined;
    if(disposed)return;
    try{
      const data=book.save();
      const snapshot=data.sheets.plan;
      if(!snapshot)throw Error("편성표를 다시 열어 주세요.");
      if(structure){
        if(moved)events.select({...moved,address:""});
        readStructure(snapshot);
        return;
      }
      if(merging){
        // The native merge also clears covered cells. Preserve the underlying subject records.
        commit(mergeLayout(grid,snapshot.mergeData??[]));
        events.reset();
        return;
      }
      const changes:GridChange[]=[];
      for(const {row,col,write,format} of writes.values()){
        const value=snapshot.cellData?.[row]?.[col];
        const s=value?.s;
        const style=typeof s==="string"?data.styles[s]:s;
        changes.push({row:row-1,col,write,value:value??null,style:format?style??{}:undefined});
      }
      let next=changes.length?editGrid(grid,changes):grid.source.doc;
      if(resize){
        const layout=structuredClone(next.sheet?.layout??grid.layout);
        grid.columns.forEach((c,i)=>{
          const w=snapshot.columnData?.[i]?.w;
          if(w&&w!==c.width)layout.widths[c.id]=Math.min(1200,Math.max(24,w));
        });
        grid.source.table.rows.forEach((r,i)=>{
          const h=snapshot.rowData?.[i+2]?.h;
          if(h)layout.heights[r.id]=Math.min(600,Math.max(12,h));
        });
        const visible=new Set(grid.columns.map(c=>c.id));
        layout.hidden=[...(layout.hidden??[]).filter(id=>!visible.has(id)),...grid.columns.filter((_,i)=>snapshot.columnData?.[i]?.hd===1).map(c=>c.id)];
        layout.hiddenRows=grid.source.table.rows.filter((_,i)=>snapshot.rowData?.[i+2]?.hd===1).map(r=>r.id);
        next=withLayout(next,layout);
      }
      if(next!==grid.source.doc){
        touched=new Set(writes.keys());
        commit(next);
      }
    }catch(e){
      events.reset(e instanceof Error&&e.name!=="ZodError"?e.message:"열, 메모 길이 또는 서식 저장 범위를 확인하세요.");
    }finally{
      writes.clear();structure="";order={};merging=false;resize=false;moved=undefined;
    }
  }

  function select(){
    const range=sheet.getActiveRange();
    const start=range?.getRange();
    if(start)events.select({row:start.startRow,col:start.startColumn,
      width:start.endColumn-start.startColumn+1,height:start.endRow-start.startRow+1,
      address:range?.getA1Notation()??""});
  }

  try{
    for(const [j,c] of grid.columns.entries()){
      if(!c.options.choices?.length||!grid.rows.length)continue;
      const rule=api.newDataValidation().requireValueInList(c.options.choices,false,true)
        .setAllowInvalid(true).setOptions({renderMode:DataValidationRenderMode.CUSTOM}).build();
      rule.rule.formula2=c.options.choices.map((_,i)=>["#DCEBE6","#E0E7FF","#FFEDCC","#F4E2FC"][i%4]).join(",");
      // Offer choices only for new rows. A registered name is a protected reference.
      let start=0;
      for(let i=1;i<=grid.rows.length+1;i++){
        if(i<=grid.rows.length&&!grid.registered.has(grid.rows[i-1].id)){
          if(!start)start=i;
        }else if(start){
          sheet.getRange(start+1,j,i-start,1).setDataValidation(rule);
          start=0;
        }
      }
    }
    if(!events.editable)book.setEditable(false);
    installRibbon();
    session.clearHistory();
    handles.push(book.onSelectionChange(select),api.addEvent(api.Event.BeforeCommandExecute,event=>{
      if(internal||disposed)return;
      // We persist the range only, never the destructive clear that normally accompanies it.
      if(event.id==="sheet.command.add-worksheet-merge"&&event.params&&events.editable)
        (event.params as {defaultMerge?:boolean}).defaultMerge=true;
      if((event.id===UndoCommand.id||event.id===RedoCommand.id)&&!book.isCellEditing()){
        event.cancel=true;
        if(pending)flush();
        events.history(event.id===UndoCommand.id);
      }
      if(blocked.has(event.id.replace(/^sheet\.mutation\./,""))){
        event.cancel=true;
        events.reset("편성표의 연결을 유지하기 위해 행·열 단위로 편집하세요.");
      }
    }),api.onCommandExecuted(command=>{
      if(internal||disposed||!events.editable||!command.id.startsWith("sheet.mutation."))return;
      const action=command.id.slice("sheet.mutation.".length);
      if(structural.has(action)){
        structure=action;
        if(action==="reorder-range")order=(command.params as {order:Record<number,number>}).order;
      }else if(geometry.has(action)||/^set-(col|row)-(hidden|visible)$/.test(action))resize=true;
      else if(action==="add-worksheet-merge"||action==="remove-worksheet-merge")merging=true;
      else if(command.id===MoveRangeMutation.id){
        const {fromRange,toRange}=command.params as IMoveRangeMutationParams;
        // Cut/paste and drag move the source and destination in one history entry.
        for(const r of [fromRange,toRange]){
          if(!r)continue;
          for(let i=r.startRow;i<=Math.min(r.endRow,grid.all.length+1);i++){
            for(let j=r.startColumn;j<=Math.min(r.endColumn,grid.columns.length-1);j++){
              writes.set(i+":"+j,{row:i,col:j,write:true,format:true});
            }
          }
        }
      }else if(command.id===SetRangeValuesMutation.id){
        const cells=(command.params as ISetRangeValuesMutationParams).cellValue;
        if(!cells)return;
        for(const [i,row] of Object.entries(cells))for(const [j,cell] of Object.entries(row??{})){
          if(cell!=null&&typeof cell!=="object")continue;
          const id=i+":"+j,prior=writes.get(id);
          const write=!cell||"v" in cell||"p" in cell||"f" in cell;
          const format=!!cell&&"s" in cell;
          if(write||format)writes.set(id,{row:Number(i),col:Number(j),write:write||!!prior?.write,format:format||!!prior?.format});
        }
      }else return;
      // A paste or a move emits several mutations. Reconcile after the command, never per cell.
      pending??=setTimeout(flush,0);
    }));
    const r=Math.min(grid.rows.length+1,Math.max(0,position.row));
    const c=Math.min(grid.columns.length-1,Math.max(0,position.col));
    const height=Math.min(position.height,grid.rows.length+2-r);
    const width=Math.min(position.width,grid.columns.length-c);
    sheet.setActiveRange(sheet.getRange(r,c,height,width));
    if(r>2||c>0)sheet.scrollToCell(r,c);
    select();
  }catch(e){session.dispose();throw e;}

  function sync(next:GridSource){
    if(disposed||restarting||next.doc===grid.source.doc&&next.model===grid.source.model)return;
    const after=curriculumGrid(next,spare);
    const structuralChange=grid.all.length!==after.all.length||grid.rows.length!==after.rows.length||grid.columns.length!==after.columns.length||
      grid.rows.some((r,i)=>r.id!==after.rows[i].id)||grid.columns.some((c,i)=>c.id!==after.columns[i].id);
    if(structuralChange||grid.source.doc.sheet?.layout!==next.doc.sheet?.layout&&ownUpdate!==next.doc){
      restarting=true;events.reset();return;
    }
    if(pending)return;
    if(touched.size&&[...touched].some(k=>Number(k.split(":")[0])<2)){
      restarting=true;events.reset();return;
    }
    const cells:IWorksheetData["cellData"]={};
    after.values.forEach((row,i)=>row.forEach((v,j)=>{
      // Include directly edited cells, since a rounded or cleared value may be normalized.
      if(grid.values[i]?.[j]===v&&!touched.has((i+1)+":"+j))return;
      (cells[i+1]??={})[j]={v:v===""?null:v,p:null,f:null,t:typeof v==="number"?2:typeof v==="boolean"?3:1};
    }));
    touched.clear();
    grid=after;
    if(!Object.keys(cells).length)return;
    internal=true;
    try{
      api.syncExecuteCommand(SetRangeValuesMutation.id,{unitId:book.getId(),subUnitId:sheet.getSheetId(),cellValue:cells});
    }finally{internal=false;}
  }

  function run(action:"up"|"down"|"insert"|"delete"|"column"|"drop"|"asc"|"desc"){
    const selection=sheet.getActiveRange();
    if(!events.editable||!selection||book.isCellEditing())return;
    const {startRow:a,endRow:b,startColumn:c,endColumn:d}=selection.getRange();
    if(action==="column")sheet.insertColumnsAfter(d,1);
    else if(action==="drop")sheet.deleteColumns(c,d-c+1);
    else if(action==="asc"||action==="desc"){
      const n=grid.source.table.rows.length;
      if(n>1)sheet.getRange(2,0,n,grid.columns.length).sort({column:c,ascending:action==="asc"});
    }else if(a>=2&&b<=grid.rows.length+1){
      if(action==="insert")sheet.insertRowsBefore(a,b-a+1);
      else if(action==="delete")sheet.deleteRows(a,b-a+1);
      else {
        const dir=action==="up"?-1:1;
        if(a+dir<2||b+dir>grid.source.table.rows.length+1)return;
        moved={row:a+dir,col:c,height:b-a+1,width:d-c+1};
        sheet.moveRows(selection,dir<0?a-1:b+2);
        sheet.setActiveRange(sheet.getRange(a+dir,c,b-a+1,d-c+1));
      }
    }
  }
  function installRibbon(){
    const tab="ribbon.curriculum";
    session.menu.mergeMenu({ribbon:{
      "ribbon.start":{title:"홈",order:1},
      "ribbon.insert":{title:"삽입",order:2,"ep.structural":{}},
      "ribbon.data":{order:3,"ep.sort":{}},
      "ribbon.view":{title:"보기",order:4,"ep.display":{}},
      [tab]:{title:"교육과정",order:5,"ep.plan":{}},
    }});
    function add(group:string,id:string,title:string,action:()=>void){
      api.createMenu({id:"eduplan."+id,title,tooltip:title,action:()=>{
        if(disposed)return;
        if(pending)flush();
        action();
      }}).appendTo("ep."+group);
    }
    if(!events.editable){
      add("display","classic","기본 표",()=>events.ribbon("classic"));
      add("plan","review","편성 검토",()=>events.ribbon("review"));
      if(events.canClose&&grid.source.doc.closed)add("plan","close","마감 취소",()=>events.ribbon("close"));
      return;
    }
    for(const [id,label] of [["insert","행 삽입"],["delete","행 삭제"],["up","행 위로"],["down","행 아래로"],["column","열 추가"],["drop","열 삭제"]] as const)
      add("structural",id,label,()=>run(id));
    if(grid.layout.removed.length)add("structural","restore","시수 열 복원",()=>commit(withLayout(grid.source.doc,restoreColumns(grid.layout,grid.columns.map(c=>c.id)))));
    add("sort","asc","전체 행 오름차순",()=>run("asc"));
    add("sort","desc","전체 행 내림차순",()=>run("desc"));
    add("display","freeze","선택 열 앞까지 고정",()=>sheet.setFrozenColumns(sheet.getActiveRange()?.getRange().startColumn??0));
    add("display","unfreeze","열 고정 해제",()=>sheet.setFrozenColumns(0));
    add("display","hide","열 숨기기",()=>{
      const r=sheet.getActiveRange()?.getRange();
      if(r)sheet.hideColumns(r.startColumn,r.endColumn-r.startColumn+1);
    });
    add("display","reveal","모두 표시",()=>{
      sheet.showColumns(0,grid.columns.length);
      sheet.showRows(0,grid.all.length+2);
    });
    add("display","classic","기본 표",()=>events.ribbon("classic"));
    if(grid.source.mode!=="direct"){
      add("plan","weeks","수업 주수",()=>events.ribbon("weeks"));
      if(grid.source.mode==="scenario")add("plan","free","자유학기 설정",()=>events.ribbon("free"));
      add("plan","settings","편성 설정",()=>events.ribbon("settings"));
      add("plan","adjust","시수 조정",()=>events.ribbon("adjust"));
    }
    add("plan","subjects","과목 관리",()=>events.ribbon("subjects"));
    add("plan","groups","교과군 시수 합계",()=>events.ribbon("groups"));
    add("plan","review","편성 검토",()=>events.ribbon("review"));
    add("plan","close","마감",()=>events.ribbon("close"));
  }
  // Excel may supply more rows than the empty input area. Intercept before the engine
  // clips a large block or pastes over the calculated footer. Keep native small pastes.
  const paste=(event:ClipboardEvent)=>{
    if(!events.editable||disposed||book.isCellEditing()||event.defaultPrevented)return;
    const text=event.clipboardData?.getData("text/plain");
    const first=sheet.getActiveRange()?.getRange();
    if(!first||!text||!(event.target instanceof Element)||!container.contains(event.target))return;
    if(first.startRow<2){
      events.reset("머리글에는 붙여넣을 수 없습니다. 과목 행을 선택하세요.");
      event.preventDefault();
      event.stopImmediatePropagation();
      return;
    }
    const {startColumn}=first;
    const startRow=first.startRow-1;
    try{
      const matrix=parseTSV(text);
      const end=startRow+matrix.length-1;
      if(matrix.some(row=>row.length+startColumn>grid.columns.length))
        throw Error("붙여넣을 열이 부족합니다. 열을 먼저 추가하세요.");
      if(end<=grid.rows.length)return;
      if(end>rowLimit||startRow>grid.rows.length)throw Error("과목은 최대 500행까지 입력할 수 있습니다. 합계 위의 빈 행을 선택하세요.");
      const expanded=curriculumGrid(grid.source,[...spare,...Array.from({length:end-grid.rows.length},()=>crypto.randomUUID())]);
      const next=editGrid(expanded,matrix.flatMap((line,i)=>line.map((v,j)=>({
        row:startRow+i,col:startColumn+j,write:true,value:{v},
      }))));
      commit(next);
    }catch(error){
      events.reset(error instanceof Error&&error.name!=="ZodError"?error.message:"붙여넣기 범위와 메모 길이를 확인하세요.");
    }
    event.preventDefault();
    event.stopImmediatePropagation();
  };
  const keyboard=(event:KeyboardEvent)=>{
    if(!events.editable||disposed||book.isCellEditing()||event.isComposing)return;
    if(event.target instanceof Element&&!container.contains(event.target)&&event.target.closest('input, textarea, [contenteditable="true"], [role="dialog"]'))return;
    const k=event.key.toLowerCase();
    if((event.ctrlKey||event.metaKey)&&!event.altKey&&(k==="z"||k==="y")){
      event.preventDefault();event.stopImmediatePropagation();
      if(pending)flush();
      events.history(k==="z"&&!event.shiftKey);
    }else if(event.altKey&&(k==="arrowup"||k==="arrowdown")){
      event.preventDefault();event.stopImmediatePropagation();
      run(k==="arrowup"?"up":"down");
    }
  };
  function focusCell(subjectId:string,colId?:string){
    if(disposed)return;
    const rowIdx=grid.rows.findIndex(r=>r.id===subjectId);
    if(rowIdx<0)return;
    const colIdx=colId?Math.max(0,grid.columns.findIndex(c=>c.id===colId)):0;
    const sheetRow=rowIdx+2;
    sheet.setActiveRange(sheet.getRange(sheetRow,colIdx,1,1));
    sheet.scrollToCell(sheetRow,colIdx);
    select();
  }
  window.addEventListener("paste",paste,true);
  window.addEventListener("keydown",keyboard,true);
  return {run,sync,focusCell,dispose(){
    disposed=true;clearTimeout(pending);
    window.removeEventListener("paste",paste,true);
    window.removeEventListener("keydown",keyboard,true);
    session.dispose();
  }};
}
