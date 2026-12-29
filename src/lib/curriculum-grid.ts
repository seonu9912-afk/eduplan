import type { ICellData, IRange, IStyleData, IWorkbookData, IWorksheetData } from "@univerjs/core";
import { displayCurriculumHours, weekRule, type CurriculumDocument } from "./curriculum-design";
import type { CurriculumTableModel } from "./curriculum-engine";
import { CURRICULUM_AREA_META, areaFromLabel } from "./curriculum-standards";
import { changeCurriculumSheet, summaryIds, termId } from "./curriculum-sheet";
import { arrangeColumns, curriculumLayoutSchema, layoutOf, partner, visibleColumns, type GridFormat } from "./curriculum-layout";
import type { DynamicTable, TableColumn, TableRow } from "./dynamic-table";

export type GridSource={
  doc:CurriculumDocument; model:CurriculumTableModel; table:DynamicTable; planId:string;
  mode:Parameters<typeof changeCurriculumSheet>[5];
};
export type GridChange={ row:number; col:number; value?:ICellData|null; write:boolean; style?:IStyleData };
export type GridMergeRange = IRange & { mode?: "normal" | "sum" };
export type BodyMergeEntry = IRange & { mode: "normal" | "sum"; rowIds: string[]; columnIds: string[] };
export type MergeInspection = {
  allowed: boolean;
  reason?: string;
  isUnmerge: boolean;
  canSum: boolean;
  normalPreview: string | number | null;
  sumPreview: number | null;
  hidesValues: boolean;
  overlappingIndexes: number[];
};

const raw=(value:unknown)=>Array.isArray(value)?String(value[0]??""):typeof value==="number"||typeof value==="boolean"?value:String(value??"");
const weekly=(id:string)=>/weekly$/i.test(id);
export const rowLimit=500;

export function curriculumGrid(source:GridSource,spare:string[]){
  const {doc,table,model}=source;
  const layout=layoutOf(doc.sheet?.layout);
  const columns=visibleColumns(table,layout).map(c=>{
    if(layout.widths[c.id]!=null)return c;
    if(weekly(c.id))return {...c,width:142};
    if(c.id==="group")return {...c,width:174};
    return c;
  });
  const terms=new Map(model.columns.map(c=>[termId(c),c]));
  const memos=new Map(layout.extras.map(c=>[c.id,c]));
  const registered=new Set(model.allRows.filter(r=>!r.isDraft).map(r=>r.subject.id));
  const usedIds=new Set(table.rows.map(r=>r.id));
  const availableSpare=spare.filter(id=>!usedIds.has(id));
  const rows:TableRow[]=[...table.rows,...availableSpare.slice(0,Math.max(0,rowLimit-table.rows.length)).map(id=>({id,cells:{}}))];
  const headers:Record<string,string>={standard:"기준 시수",normal:"학기제\n편성 시수",delta:"학기제\n증감",free:"자유학기제\n편성 시수",freeDelta:"자유학기제\n증감"};
  const titles=columns.map(c=>{
    const t=terms.get(c.id);
    if(layout.titles?.[c.id])return layout.titles[c.id];
    if(!t)return headers[c.id]?.split("\n").at(-1)??c.name;
    const count=weekRule(doc,t.grade,t.semester).count;
    return (source.mode==="direct"? "학점":c.name+(weekly(c.id)?" ("+count+"주)":""));
  });
  const summaries:TableRow[]=[];
  function total(name:string,v:typeof model.grandTotal|NonNullable<typeof model.studentTotal>){
    summaries.push({id:"total-"+summaries.length,cells:{
      subject:name,standard:"standardHours" in v?v.standardHours:null,normal:v.normalTotal,free:v.freeTotal,delta:v.normalDiff,freeDelta:v.freeDiff,
      ...Object.fromEntries(model.columns.map((t,i)=>[termId(t),v.columnTotals[i]])),
    }});
  }
  for(const section of model.sections) total(section.subtotal.label,section.subtotal);
  total(model.grandTotal.label,model.grandTotal);
  if(model.studentTotal)total("학생 이수 합계",model.studentTotal);
  summaries.push({id:"count",cells:{subject:"학기당 과목 수",...Object.fromEntries(model.columns.map((c,i)=>{
    const n=model.subjectCounts.columns[i];return [termId(c),n?.student??n?.offered??null];
  }))}});
  const all=[...rows,...summaries];
  const rawValues=[titles,...all.map((r,i)=>columns.map(c=>{
    let v=memos.get(c.id)?.cells[r.id]??r.cells[c.id];
    const t=terms.get(c.id);
    // Show the counterpart for a draft, but keep only the entered field as the source.
    if(v==null&&t&&source.mode!=="direct"&&!registered.has(r.id)&&i<rows.length){
      const pair=partner(c.id);
      const entered=pair?r.cells[pair]:null;
      const weeks=weekRule(doc,t.grade,t.semester).count;
      if(typeof entered==="number")v=weekly(c.id)?entered/weeks:Math.round(entered*weeks);
    }
    if(summaryIds.includes(c.id)&&typeof v==="string"&&v!==""&&Number.isFinite(Number(v)))return Number(v);
    return typeof v==="number"&&weekly(c.id)?Number(displayCurriculumHours(v)):raw(v);
  }))];
  const values = rawValues.map(row => [...row]);
  const grid={source,layout,columns,terms,rows,all,registered,values,rawValues};
  // Aggregate display values ONLY for sum-mode merges. Original document and footer stay per subject.
  for(const entry of bodyMergeEntries(grid)){
    if(entry.mode!=="sum")continue;
    const nums:number[]=[];
    for(let r=entry.startRow-1;r<=entry.endRow-1;r++){
      for(let c=entry.startColumn;c<=entry.endColumn;c++){
        const val=rawValues[r]?.[c];
        if(typeof val==="number"&&Number.isFinite(val))nums.push(val);
      }
    }
    if(nums.length){
      values[entry.startRow-1][entry.startColumn]=Number(displayCurriculumHours(nums.reduce((a,b)=>a+b,0)));
    }
  }
  return grid;
}
export type CurriculumGrid=ReturnType<typeof curriculumGrid>;

// Row 0 in the data adapter is the field name. The canvas has one extra, grouped heading.
export const firstBodyRow=2;

export function bodyMergeEntries(grid:{rows:TableRow[];columns:TableColumn[];layout:ReturnType<typeof layoutOf>;terms?:Map<string,unknown>}):BodyMergeEntry[]{
  const rows=new Map(grid.rows.map((r,i)=>[r.id,i+firstBodyRow]));
  const cols=new Map(grid.columns.map((c,i)=>[c.id,i]));
  function span(ids:string[],positions:Map<string,number>){
    const indexes=ids.map(id=>positions.get(id)??-1).sort((a,b)=>a-b);
    return indexes[0]>=0&&indexes.every((v,i)=>v===indexes[0]+i)?indexes:null;
  }
  return (grid.layout.merges??[]).flatMap(m=>{
    const r=span(m.rows,rows), c=span(m.columns,cols);
    if(!r||!c||r.length*c.length<2)return [];
    const legacyNumeric =
      m.mode === undefined &&
      m.columns.every(id => (grid.terms ? grid.terms.has(id) : /^\d+:\d+:/.test(id)) || id === "normal" || id === "free");
    const mode: "normal" | "sum" = m.mode ?? (legacyNumeric ? "sum" : "normal");
    return [{
      startRow:r[0],
      endRow:r.at(-1)!,
      startColumn:c[0],
      endColumn:c.at(-1)!,
      mode,
      rowIds:m.rows,
      columnIds:m.columns,
    }];
  });
}

export function bodyMerges(grid:{rows:TableRow[];columns:TableColumn[];layout:ReturnType<typeof layoutOf>;terms?:Map<string,unknown>}):IRange[]{
  return bodyMergeEntries(grid).map(({startRow,endRow,startColumn,endColumn})=>({startRow,endRow,startColumn,endColumn}));
}

function sameTermUnit(grid: Pick<CurriculumGrid, "terms">, columnIds: string[]): boolean {
  if (columnIds.length === 0) return false;
  const first = grid.terms.get(columnIds[0]);
  if (!first) return false;
  return columnIds.every((id) => grid.terms.get(id)?.field === first.field);
}

function validateMergeColumns(
  grid: Pick<CurriculumGrid, "terms">,
  ids: string[],
  rowSpan: number,
): string | null {
  if (ids.some((id) => summaryIds.includes(id))) {
    return "자동 계산 열은 병합할 수 없습니다.";
  }
  if (ids.length === 1) return null;
  if (ids.every((id) => id.startsWith("memo:"))) return null;
  // Allow horizontal B:C single-label merge on a single row
  if (rowSpan === 1 && ids.length === 2 && ids[0] === "group" && ids[1] === "subject") return null;
  // Allow same-unit numeric term columns (e.g., total with total, weekly with weekly)
  if (sameTermUnit(grid, ids)) return null;
  return "의미가 다른 열은 함께 병합할 수 없습니다. 같은 단위 시수 열, 메모 열, 또는 단일 행 교과(군)·교과목만 가로 병합할 수 있습니다.";
}

function rangesOverlap(a: IRange, b: IRange): boolean {
  return !(a.endRow < b.startRow || b.endRow < a.startRow || a.endColumn < b.startColumn || b.endColumn < a.startColumn);
}

function rangesEqual(a: IRange, b: IRange): boolean {
  return (
    a.startRow === b.startRow &&
    a.endRow === b.endRow &&
    a.startColumn === b.startColumn &&
    a.endColumn === b.endColumn
  );
}

/** Single source of truth for merge/unmerge availability, preview values, and overlap checks. */
export function inspectMergeSelection(grid: CurriculumGrid, range: IRange | null | undefined): MergeInspection {
  if (!range) {
    return { allowed: false, reason: "병합할 셀 범위를 선택하세요.", isUnmerge: false, canSum: false, normalPreview: null, sumPreview: null, hidesValues: false, overlappingIndexes: [] };
  }
  const { rows, columns, rawValues } = grid;
  const startRow = Math.min(range.startRow, range.endRow);
  const endRow = Math.max(range.startRow, range.endRow);
  const startColumn = Math.min(range.startColumn, range.endColumn);
  const endColumn = Math.max(range.startColumn, range.endColumn);
  const norm: IRange = { startRow, endRow, startColumn, endColumn };

  if (startRow < firstBodyRow || endRow >= rows.length + firstBodyRow || startColumn < 0 || endColumn >= columns.length) {
    return { allowed: false, reason: "머리글과 합계 행은 병합할 수 없습니다.", isUnmerge: false, canSum: false, normalPreview: null, sumPreview: null, hidesValues: false, overlappingIndexes: [] };
  }

  const entries = bodyMergeEntries(grid);
  const overlappingIndexes: number[] = [];
  entries.forEach((entry, idx) => {
    if (rangesOverlap(norm, entry)) overlappingIndexes.push(idx);
  });

  if (overlappingIndexes.length === 1) {
    const existing = entries[overlappingIndexes[0]];
    const insideExisting =
      norm.startRow >= existing.startRow &&
      norm.endRow <= existing.endRow &&
      norm.startColumn >= existing.startColumn &&
      norm.endColumn <= existing.endColumn;
    if (rangesEqual(norm, existing) || insideExisting) {
      return {
        allowed: true,
        isUnmerge: true,
        canSum: false,
        normalPreview: null,
        sumPreview: null,
        hidesValues: false,
        overlappingIndexes,
      };
    }
    return {
      allowed: false,
      reason: "이미 병합된 셀과 일부만 겹칩니다. 먼저 병합을 해제하세요.",
      isUnmerge: false,
      canSum: false,
      normalPreview: null,
      sumPreview: null,
      hidesValues: false,
      overlappingIndexes,
    };
  }
  if (overlappingIndexes.length > 1) {
    return {
      allowed: false,
      reason: "여러 병합 범위에 걸쳐 있습니다. 먼저 기존 병합을 해제하세요.",
      isUnmerge: false,
      canSum: false,
      normalPreview: null,
      sumPreview: null,
      hidesValues: false,
      overlappingIndexes,
    };
  }

  const cellCount = (endRow - startRow + 1) * (endColumn - startColumn + 1);
  if (cellCount < 2) {
    return { allowed: false, reason: "병합하려면 2개 이상의 셀을 선택하세요.", isUnmerge: false, canSum: false, normalPreview: null, sumPreview: null, hidesValues: false, overlappingIndexes: [] };
  }

  const ids = columns.slice(startColumn, endColumn + 1).map((c) => c.id);
  const colError = validateMergeColumns(grid, ids, endRow - startRow + 1);
  if (colError) {
    return { allowed: false, reason: colError, isUnmerge: false, canSum: false, normalPreview: null, sumPreview: null, hidesValues: false, overlappingIndexes: [] };
  }

  const anchorRaw = rawValues[startRow - 1]?.[startColumn];
  const normalPreview = anchorRaw === "" || anchorRaw == null ? null : (anchorRaw as string | number);
  let hidesValues = false;
  let allNonEmptyNumeric = true;
  const nums: number[] = [];

  for (let r = startRow; r <= endRow; r++) {
    for (let c = startColumn; c <= endColumn; c++) {
      const val = rawValues[r - 1]?.[c];
      const nonEmpty = val !== "" && val != null;
      if (
        nonEmpty &&
        !(r === startRow && c === startColumn) &&
        String(val).trim() !== String(anchorRaw ?? "").trim()
      ) {
        hidesValues = true;
      }
      if (nonEmpty) {
        if (typeof val === "number" && Number.isFinite(val)) {
          nums.push(val);
        } else {
          allNonEmptyNumeric = false;
        }
      }
    }
  }

  const summableCols = sameTermUnit(grid, ids);
  const canSum = summableCols && allNonEmptyNumeric && nums.length > 0;
  const sumPreview = canSum ? Number(displayCurriculumHours(nums.reduce((a, b) => a + b, 0))) : null;

  return {
    allowed: true,
    isUnmerge: false,
    canSum,
    normalPreview,
    sumPreview,
    hidesValues,
    overlappingIndexes: [],
  };
}

// Store only identities. A filtered grade never erases merges belonging to other grades.
export function mergeLayout(grid:CurriculumGrid,ranges:GridMergeRange[]){
  const {rows,columns,layout}=grid;
  const visible=new Set(columns.map(c=>c.id));
  const merges=(layout.merges??[]).filter(m=>m.columns.some(id=>!visible.has(id)));
  let last=grid.source.table.rows.length;
  for(const r of ranges){
    if(r.endRow<firstBodyRow)continue;
    if(r.startRow<firstBodyRow||r.endRow>=rows.length+firstBodyRow)throw Error("머리글과 합계 행은 과목 행과 병합할 수 없습니다.");
    const ids=columns.slice(r.startColumn,r.endColumn+1).map(c=>c.id);
    const colError=validateMergeColumns(grid,ids,r.endRow-r.startRow+1);
    if(colError)throw Error(colError);
    const part=rows.slice(r.startRow-2,r.endRow-1);
    last=Math.max(last,r.endRow-1);
    const mode: "normal" | "sum" | undefined =
      r.mode ?? (sameTermUnit(grid, ids) ? "sum" : "normal");
    merges.push({rows:part.map(row=>row.id),columns:ids,mode});
  }
  let base=grid.source.doc;
  if(last>grid.source.table.rows.length){
    const active=rows.slice(0,last);
    base={...base,sheet:{...base.sheet,order:active.map(r=>r.id),drafts:active.filter(r=>!grid.registered.has(r.id))}};
  }
  return withLayout(base,{...layout,merges});
}

export function workbookData(grid:CurriculumGrid):Partial<IWorkbookData>{
  const {layout,columns,rows,all,values,terms,source}=grid;
  const formats=new Map(layout.formats.map(f=>[f.row+"|"+f.column,f]));
  const issueKeys=new Set((source.doc.sheet?.draftIssues??[]).map(item=>item.rowId+"|"+item.colId));
  const cellData:IWorksheetData["cellData"]={};
  const mergeData:IRange[]=bodyMerges(grid);
  const groups=columns.map(({id})=>{
    const t=terms.get(id);
    return t?t.grade+"학년 "+t.semester+"학기":id==="normal"||id==="delta"?"학기제":id==="free"||id==="freeDelta"?"자유학기제":"";
  });
  const band=columns.map(({id},j)=>layout.bands?.[id]??(groups[j]||values[0][j]));
  for(let j=0;j<columns.length;j++){
    if(!groups[j])mergeData.push({startRow:0,endRow:1,startColumn:j,endColumn:j});
    else{
      const start=j;
      while(j+1<columns.length&&groups[j+1]===groups[start])j++;
      if(j>start)mergeData.push({startRow:0,endRow:0,startColumn:start,endColumn:j});
    }
  }
  for(const [i,row] of [band,...values].entries()){
    const header=i<2, summary=i>rows.length+1;
    const rowId=header?(i===0?"band":"header"):all[i-2].id;
    cellData[i]={};
    for(const [j,v] of row.entries()){
      const {id}=columns[j];
      const f=formats.get(rowId+"|"+id);
      const hasIssue=!header&&!summary&&issueKeys.has(rowId+"|"+id);
      const bg=hasIssue?"#FEE2E2":(f?.bg??(header?"#E5E7EB":summary?"#DFE7EF":summaryIds.includes(id)?"#EFF4F8":undefined));
      const ink=hasIssue?"#991B1B":(f?.ink??(header||summary||summaryIds.includes(id)?"#263445":undefined));
      const s:IStyleData={vt:f?.vertical??2,ht:f?.align??2,tb:f?.wrap===false?1:3,ff:f?.font??"Pretendard",
        bl:(f?.bold??(header||summary))?1:0,it:f?.italic?1:0,ul:{s:f?.underline?1:0},
        ...(f?.size?{fs:f.size}:{}),...(f?.border?{bd:f.border}:{}),
        ...(bg?{bg:{rgb:bg}}:{}),...(ink?{cl:{rgb:ink}}:{})};
      cellData[i][j]={v:v===""?null:v,s};
    }
  }
  return {id:"curriculum-"+grid.source.planId,name:"교육과정 편성",sheetOrder:["plan"],sheets:{plan:{
    id:"plan",name:grid.source.doc.cohortYear+"학년도 입학생",rowCount:values.length+1,columnCount:columns.length,
    defaultColumnWidth:110,defaultRowHeight:34,cellData,mergeData,
    freeze:{startRow:2,startColumn:-1,xSplit:0,ySplit:2},
    columnData:columns.map(c=>({w:c.width,hd:layout.hidden?.includes(c.id)?1:0,custom:{key:c.id}})),
    rowData:[{h:28,custom:{key:"band"}},{h:32,custom:{key:"header"}},...all.map(r=>({h:layout.heights[r.id]??34,hd:layout.hiddenRows?.includes(r.id)?1:0,custom:{key:r.id}}))],
  }}};
}

function parseValue(cell:ICellData|null|undefined){
  if(cell?.f||cell?.si)throw Error("교육과정에는 수식 대신 값만 붙여넣어 주세요.");
  const text=cell?.p?.body?.dataStream;
  return text!=null?text.replace(/\r?\n$/,"").replace(/\r/g,"\n"):cell?.v??"";
}

function storedFormat(row:string,column:string,s:IStyleData):GridFormat{
  const color=(rgb?:string|null|void)=>rgb&&/^#[\da-f]{6}$/i.test(rgb)?rgb:undefined;
  const border=s.bd?Object.fromEntries(Object.entries(s.bd).filter(([k,e])=>["t","b","l","r"].includes(k)&&e?.s&&color(e.cl?.rgb))):undefined;
  return {row,column,font:s.ff??undefined,size:s.fs??undefined,vertical:s.vt??undefined,border,bold:!!s.bl,italic:!!s.it,underline:!!s.ul?.s,
    align:s.ht??2,wrap:s.tb===3,bg:color(s.bg?.rgb),ink:color(s.cl?.rgb)};
}

// Process one clipboard operation as a unit. Derivations always see complete logical rows,
// including a counterpart whose column has been removed from the view.
export function editGrid(grid:CurriculumGrid,changes:GridChange[]):CurriculumDocument{
  const {source,columns,registered}=grid;
  const {doc,table,model,planId,mode}=source;
  const layout=structuredClone(grid.layout);
  const rows=structuredClone(grid.rows);
  const written=new Map<string,Set<string>>();
  const formats=new Map(layout.formats.map(f=>[f.row+"|"+f.column,f]));
  let size=table.rows.length;
  // Block direct typing ONLY into sum-mode merged cells; normal merges remain editable.
  const summedMerges=bodyMergeEntries(grid).filter(r=>r.mode==="sum");
  for(const change of changes){
    const {row:i,col:j,write,style}=change;
    const col=columns[j];
    const row=rows[i-1];
    if(!col)throw Error("먼저 필요한 열을 추가하세요.");
    const extra=layout.extras.find(x=>x.id===col.id);
    const value=write?parseValue(change.value):null;
    const rowId=i<0?"band":i===0?"header":grid.all[i-1]?.id;
    if(style&&rowId){
      formats.set(rowId+"|"+col.id,storedFormat(rowId,col.id,style));
      if(row&&i>size)size=i;
    }
    if(i<=0&&write){
      const title=String(value).trim();
      if(!title||title.length>100)throw Error("열 제목은 1~100자로 입력하세요.");
      if(extra)extra.name=title;
      else if(i<0&&(grid.terms.has(col.id)||["normal","delta","free","freeDelta"].includes(col.id)))
        (layout.bands??={})[col.id]=title;
      else (layout.titles??={})[col.id]=title;
      continue;
    }
    if(!row||summaryIds.includes(col.id)){
      if(write&&String(grid.values[i]?.[j]??"")!==String(value))throw Error("계산 결과·합계 행은 직접 덮어쓸 수 없습니다.");
      continue;
    }
    if(!write)continue;
    if(summedMerges.some(r=>j>=r.startColumn&&j<=r.endColumn&&i+1>=r.startRow&&i+1<=r.endRow))
      throw Error("합산된 시수는 병합을 해제한 뒤 과목별로 입력하세요.");
    if(value!==""||i<=table.rows.length)size=Math.max(size,i);
    if(extra){
      if(value==="")delete extra.cells[row.id];
      else extra.cells[row.id]=value!;
      continue;
    }
    const supplied=written.get(row.id)??new Set<string>();
    supplied.add(col.id);written.set(row.id,supplied);
    const text=String(value).trim();
    if(grid.terms.has(col.id)){
      if(!text){
        row.cells[col.id]=null;
      }else if(/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(text)){
        row.cells[col.id]=Number(text);
      }else{
        // Preserve raw non-numeric paste for draftIssue reporting without dropping the user's input
        row.cells[col.id]=text;
      }
    }else if(col.id==="area"){
      if(!text){
        row.cells.area=null;
      }else{
        const resolvedArea=areaFromLabel(text);
        row.cells.area=[resolvedArea?CURRICULUM_AREA_META[resolvedArea].label:text];
      }
    }else{
      row.cells[col.id]=text;
    }
  }
  const active=rows.slice(0,size);
  for(const row of active){
    const fields=written.get(row.id);
    if(!fields||registered.has(row.id))continue;
    for(const id of fields){
      const pair=partner(id);
      if(pair&&!fields.has(pair))delete row.cells[pair];
    }
  }
  const unused=new Set(rows.slice(size).map(r=>r.id));
  layout.formats=[...formats.values()].filter(f=>!unused.has(f.row));
  const next=changeCurriculumSheet(doc,table,{...table,rows:active},model.columns,planId,mode,written);
  return {...next,sheet:{order:[],drafts:[],...next.sheet,layout:curriculumLayoutSchema.parse(layout)}};
}

export function withLayout(doc:CurriculumDocument,layout:CurriculumGrid["layout"]):CurriculumDocument{
  return {...doc,sheet:{order:[],drafts:[],...doc.sheet,layout:curriculumLayoutSchema.parse(layout)}};
}

export function changeGridColumns(grid:CurriculumGrid,ids:(string|null)[]){
  return withLayout(grid.source.doc,arrangeColumns(grid.layout,grid.columns.map(c=>c.id),ids,()=>crypto.randomUUID()));
}

export function orderGridRows(grid:CurriculumGrid,keys:(string|null)[],createId=()=>crypto.randomUUID() as string){
  const {doc,table}=grid.source;
  const known=new Map(table.rows.map(r=>[r.id,r]));
  const available=new Set(grid.rows.map(r=>r.id));
  const rows=keys.flatMap((id):TableRow[]=>{
    if(id===null)return [{id:createId(),cells:{}}];
    if(!available.delete(id))throw Error("행 연결이 달라져 이동을 취소했습니다.");
    const row=known.get(id);
    return row?[row]:[];
  });
  if(rows.length>rowLimit||table.rows.some(r=>available.has(r.id)))throw Error("행 범위를 확인하세요.");
  return {...doc,sheet:{...doc.sheet,order:rows.map(r=>r.id),drafts:rows.filter(r=>!grid.registered.has(r.id))}};
}

// Univer reorders only the cells in the selected range. Apply the same permutation
// to the complete records, keeping the header and footer outside the sort.
export function sortGrid(grid:CurriculumGrid,order:Record<number,number>){
  const ids=grid.rows.map(r=>r.id);
  const destinations=Object.keys(order).map(Number).sort((a,b)=>a-b);
  const data=(i:number)=>i>=1&&i<=grid.source.table.rows.length;
  const sources=destinations.map(i=>order[i]).filter(data);
  const targets=destinations.filter(data);
  if(sources.length!==targets.length)throw Error("정렬 범위를 확인하세요.");
  const result=[...ids];
  targets.forEach((to,i)=>{result[to-1]=ids[sources[i]-1];});
  return orderGridRows(grid,result);
}
