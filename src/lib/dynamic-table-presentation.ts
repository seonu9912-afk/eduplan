import { z } from "zod";
import type { DynamicTable } from "./dynamic-table";
import type { Rectangle } from "./dynamic-table-clipboard";

export const stylePalette = { ink:"#202832", red:"#922b2b", blue:"#244c8f", green:"#216147", violet:"#693383" } as const;
export const cellStyleSchema=z.object({
  bold:z.boolean().optional(), underline:z.boolean().optional(), color:z.enum(["ink","red","blue","green","violet"]).optional(),
  h:z.enum(["left","center","right"]).optional(), v:z.enum(["top","middle","bottom"]).optional(), bullet:z.boolean().optional(),
}).strict();
const keySchema=z.string().min(1).max(100);
const mergeItemSchema=z.object({
  columnId:keySchema,
  columnIds:z.array(keySchema).min(1).max(100).optional(),
  rowIds:z.array(keySchema).min(1).max(500),
  mode:z.enum(["normal","sum"]).optional(),
}).strict().refine(
  (m) => m.rowIds.length * (m.columnIds?.length ?? 1) >= 2,
  { message: "병합 범위는 2개 이상의 셀이어야 합니다." },
);
export const tablePresentationSchema=z.object({
  merges:z.array(mergeItemSchema).max(500),
  styles:z.array(z.object({columnId:keySchema,rowId:keySchema,style:cellStyleSchema}).strict()).max(2000),
}).strict();
export type TablePresentation=z.infer<typeof tablePresentationSchema>;
export type TableMergeEntry=TablePresentation["merges"][number];
export type CellStyle=z.infer<typeof cellStyleSchema>;
const key=(r:string,c:string)=>r+"\0"+c;
const empty=():TablePresentation=>({merges:[],styles:[]});
const same=(a:unknown,b:unknown)=>JSON.stringify(a??null)===JSON.stringify(b??null);
const mergeColumnsOf=(m:TableMergeEntry)=>m.columnIds?.length?m.columnIds:[m.columnId];
const formatSumDisplay=(n:number)=>Number(n.toFixed(1));

function consolidate(table:DynamicTable,presentation:TablePresentation):TablePresentation {
  const colIndex=new Map(table.columns.map((c,i)=>[c.id,i]));
  const activeColumns=new Set(table.columns.filter(c=>c.options.appearance?.merge!==false).map(c=>c.id));
  const activeRows=new Map(table.rows.map((row,index)=>[row.id,index]));
  const occupied=new Set<string>();
  const merges=presentation.merges.filter((m)=>{
    const cols=mergeColumnsOf(m);
    const {rowIds}=m;
    if(rowIds.length*cols.length<2)return false;
    const startRow=activeRows.get(rowIds[0])??-1;
    const startCol=colIndex.get(cols[0])??-1;
    if(startRow<0||startCol<0)return false;
    if(!cols.every((cid,j)=>activeColumns.has(cid)&&colIndex.get(cid)===startCol+j))return false;
    if(!rowIds.every((rid,i)=>activeRows.get(rid)===startRow+i))return false;
    if(m.mode===undefined&&cols.length===1){
      const firstVal=table.rows[startRow]?.cells[cols[0]];
      if(!rowIds.every((_rid,i)=>same(table.rows[startRow+i]?.cells[cols[0]],firstVal)))return false;
    }
    for(const rid of rowIds){
      for(const cid of cols){
        if(occupied.has(key(rid,cid)))return false;
      }
    }
    for(const rid of rowIds){
      for(const cid of cols){
        occupied.add(key(rid,cid));
      }
    }
    return true;
  });
  const allRows=new Set([...table.rows,...table.retiredRows].map(r=>r.id));
  const allColumns=new Set([...table.columns,...table.retiredColumns].map(c=>c.id));
  const styles=new Map<string,TablePresentation["styles"][number]>();
  for(const entry of presentation.styles)if(allRows.has(entry.rowId)&&allColumns.has(entry.columnId)&&Object.keys(entry.style).length) styles.set(key(entry.rowId,entry.columnId),entry);
  return {merges,styles:[...styles.values()]};
}
export function validPresentation(table:DynamicTable) {
  return !table.presentation||same(table.presentation,consolidate(table,table.presentation));
}
export function normalizePresentation(table:DynamicTable):DynamicTable {
  return !table.presentation?table:{...table,presentation:consolidate(table,table.presentation)};
}
function columnsIn(table:DynamicTable,area:Rectangle){return table.columns.slice(area.left,area.right+1);}
const rowsIn=(table:DynamicTable,area:Rectangle)=>table.rows.slice(area.top,area.bottom+1);
function presentationAt(table:DynamicTable){return table.presentation??empty();}
function setPresentation(table:DynamicTable,presentation:TablePresentation):DynamicTable {
  return normalizePresentation({...table,presentation:tablePresentationSchema.parse(presentation)});
}
export function unmergeCells(table:DynamicTable,area:Rectangle):DynamicTable{
  const columns=new Set(columnsIn(table,area).map(c=>c.id)), rows=new Set(rowsIn(table,area).map(r=>r.id)), prior=presentationAt(table);
  return setPresentation(table,{...prior,merges:prior.merges.filter(m=>{
    const cols=mergeColumnsOf(m);
    return !cols.some(c=>columns.has(c))||!m.rowIds.some(r=>rows.has(r));
  })});
}

export type TableMergeInspection = {
  allowed: boolean;
  reason?: string;
  isUnmerge: boolean;
  canSum: boolean;
  normalPreview: string | number | null;
  sumPreview: number | null;
  hidesValues: boolean;
};

/** Inspect whether a selection rectangle in a DynamicTable can be merged or unmerged, and preview normal vs sum values. */
export function inspectTableMerge(
  table: DynamicTable,
  area: Rectangle | null | undefined,
  options?: { lockedColumns?: ReadonlySet<string>; canSumColumns?: (colIds: string[]) => boolean; allowHorizontal?: (colIds: string[], rowCount: number) => boolean },
): TableMergeInspection {
  if (!area) {
    return { allowed: false, reason: "병합할 셀 범위를 선택하세요.", isUnmerge: false, canSum: false, normalPreview: null, sumPreview: null, hidesValues: false };
  }
  const selectedRows = rowsIn(table, area);
  const selectedCols = columnsIn(table, area);
  if (!selectedRows.length || !selectedCols.length) {
    return { allowed: false, reason: "병합할 셀 범위를 선택하세요.", isUnmerge: false, canSum: false, normalPreview: null, sumPreview: null, hidesValues: false };
  }
  const rowIdSet = new Set(selectedRows.map((r) => r.id));
  const colIdSet = new Set(selectedCols.map((c) => c.id));
  const prior = presentationAt(table);
  const overlapping = prior.merges.filter((m) => {
    const cols = mergeColumnsOf(m);
    return cols.some((c) => colIdSet.has(c)) && m.rowIds.some((r) => rowIdSet.has(r));
  });
  if (overlapping.length === 1) {
    const m = overlapping[0];
    const mCols = new Set(mergeColumnsOf(m));
    const mRows = new Set(m.rowIds);
    const inside = selectedRows.every((r) => mRows.has(r.id)) && selectedCols.every((c) => mCols.has(c.id));
    if (inside) {
      return { allowed: true, isUnmerge: true, canSum: false, normalPreview: null, sumPreview: null, hidesValues: false };
    }
    return { allowed: false, reason: "이미 병합된 셀과 일부만 겹칩니다. 먼저 병합을 해제하세요.", isUnmerge: false, canSum: false, normalPreview: null, sumPreview: null, hidesValues: false };
  }
  if (overlapping.length > 1) {
    return { allowed: false, reason: "여러 병합 범위에 걸쳐 있습니다. 먼저 기존 병합을 해제하세요.", isUnmerge: false, canSum: false, normalPreview: null, sumPreview: null, hidesValues: false };
  }

  if (selectedRows.length * selectedCols.length < 2) {
    return { allowed: false, reason: "병합하려면 2개 이상의 셀을 선택하세요.", isUnmerge: false, canSum: false, normalPreview: null, sumPreview: null, hidesValues: false };
  }
  for (const col of selectedCols) {
    if (col.options.appearance?.merge === false || options?.lockedColumns?.has(col.id)) {
      return { allowed: false, reason: "보호된 열이나 계산 열은 병합할 수 없습니다.", isUnmerge: false, canSum: false, normalPreview: null, sumPreview: null, hidesValues: false };
    }
  }
  const colIds = selectedCols.map((c) => c.id);
  if (selectedCols.length > 1) {
    const sameType = selectedCols.every((c) => c.type === selectedCols[0].type);
    const customAllowed = options?.allowHorizontal ? options.allowHorizontal(colIds, selectedRows.length) : sameType;
    if (!customAllowed) {
      return { allowed: false, reason: "의미가 다른 열은 함께 병합할 수 없습니다.", isUnmerge: false, canSum: false, normalPreview: null, sumPreview: null, hidesValues: false };
    }
  }

  const comparableText = (v: unknown): string => {
    if (v == null) return "";
    if (Array.isArray(v)) return v.map((item) => String(item ?? "").trim()).filter(Boolean).join(", ");
    if (typeof v === "object") {
      const rec = v as { note?: unknown; ids?: unknown[]; start?: unknown; end?: unknown };
      if ("note" in rec || "ids" in rec) {
        const note = typeof rec.note === "string" ? rec.note.trim() : "";
        const ids = Array.isArray(rec.ids) ? rec.ids.map(String).filter(Boolean).join(",") : "";
        return [note, ids].filter(Boolean).join("|");
      }
      if ("start" in rec || "end" in rec) {
        const start = typeof rec.start === "string" ? rec.start.trim() : "";
        const end = typeof rec.end === "string" ? rec.end.trim() : "";
        return start || end ? `${start}~${end}` : "";
      }
      return JSON.stringify(v);
    }
    return String(v).trim();
  };
  const previewOf = (v: unknown): string | number | null => {
    if (typeof v === "number") return v;
    if (typeof v === "boolean") return v ? "예" : "아니오";
    if (typeof v === "string") return v === "" ? null : v;
    if (Array.isArray(v)) {
      const joined = v.map((item) => String(item ?? "").trim()).filter(Boolean).join(", ");
      return joined || null;
    }
    if (v && typeof v === "object") {
      const rec = v as { note?: unknown; start?: unknown; end?: unknown };
      if (typeof rec.note === "string" && rec.note.trim()) return rec.note.trim();
      if (typeof rec.start === "string" || typeof rec.end === "string") {
        const rangeText = `${rec.start ?? ""}~${rec.end ?? ""}`.replace(/^~|~$/g, "");
        return rangeText || null;
      }
    }
    return null;
  };

  const anchorVal = selectedRows[0].cells[selectedCols[0].id];
  const anchorComparable = comparableText(anchorVal);
  const normalPreview = previewOf(anchorVal);
  let hidesValues = false;
  let allNonEmptyNumeric = true;
  const nums: number[] = [];

  for (let ri = 0; ri < selectedRows.length; ri++) {
    for (let ci = 0; ci < selectedCols.length; ci++) {
      const val = selectedRows[ri].cells[selectedCols[ci].id];
      const text = comparableText(val);
      const nonEmpty = text !== "";
      if (nonEmpty && !(ri === 0 && ci === 0) && text !== anchorComparable) {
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

  const colsSummable = options?.canSumColumns
    ? options.canSumColumns(colIds)
    : selectedCols.every((c) => c.type === "number" || c.type === "hours") &&
      selectedCols.every((c) => c.type === selectedCols[0].type);
  const canSum = colsSummable && allNonEmptyNumeric && nums.length > 0;
  const sumPreview = canSum ? formatSumDisplay(nums.reduce((a, b) => a + b, 0)) : null;

  return { allowed: true, isUnmerge: false, canSum, normalPreview, sumPreview, hidesValues };
}

/** Explicitly merge a validated rectangle in normal or sum mode (preserving all underlying row cell values). */
export function mergeTableCells(
  table: DynamicTable,
  area: Rectangle,
  mode: "normal" | "sum" = "normal",
): DynamicTable {
  const selectedRows = rowsIn(table, area);
  const selectedCols = columnsIn(table, area);
  if (selectedRows.length * selectedCols.length < 2) {
    throw Error("병합하려면 2개 이상의 셀을 선택하세요.");
  }
  for (const col of selectedCols) {
    if (col.options.appearance?.merge === false) {
      throw Error("이 열은 양식에서 병합을 허용하지 않아요.");
    }
  }
  const prior = presentationAt(unmergeCells(table, area));
  const entry: TableMergeEntry = {
    columnId: selectedCols[0].id,
    ...(selectedCols.length > 1 ? { columnIds: selectedCols.map((c) => c.id) } : {}),
    rowIds: selectedRows.map((r) => r.id),
    mode,
  };
  return setPresentation(table, { ...prior, merges: [...prior.merges, entry] });
}

type RenderLabels = (rowId:string,columnId:string)=>readonly string[];
export function mergeVerticalCells(table:DynamicTable,area:Rectangle,automatic=false,labels?:RenderLabels):DynamicTable {
  const selected=rowsIn(table,area), columns=columnsIn(table,area);
  if(selected.length<2||(!automatic&&columns.length!==1))throw Error("한 열에서 이어지는 두 행 이상을 선택하세요.");
  const candidates:TablePresentation["merges"]=[];
  for(const column of columns){
    if(column.options.appearance?.merge===false){if(!automatic)throw Error("이 열은 양식에서 병합을 허용하지 않아요.");continue;}
    let start=0;
    for(let end=1;end<=selected.length;end++){
      const value=selected[start].cells[column.id];
      if(end<selected.length&&same(value,selected[end].cells[column.id])&&
        (!labels||same(labels(selected[start].id,column.id),labels(selected[end].id,column.id))))continue;
      if(end-start>=2&&(!automatic||(value!=null&&value!=="")))candidates.push({columnId:column.id,rowIds:selected.slice(start,end).map(r=>r.id)});
      else if(!automatic)throw Error("서로 다른 값은 병합하지 않아요. 각 행의 원본 값을 유지했습니다.");
      start=end;
    }
    if(!automatic&&candidates[0]?.rowIds.length!==selected.length)throw Error("서로 다른 값은 병합하지 않아요.");
  }
  if(!candidates.length)throw Error("선택 범위에 같은 값이 이어지는 셀이 없어요.");
  const prior=presentationAt(unmergeCells(table,area));
  return setPresentation(table,{...prior,merges:[...prior.merges,...candidates]});
}
export function applyCellStyle(table:DynamicTable,area:Rectangle,style:CellStyle|null):DynamicTable {
  const prior=presentationAt(table), styles=new Map(prior.styles.map(entry=>[key(entry.rowId,entry.columnId),entry]));
  const rows=rowsIn(table,area),columns=columnsIn(table,area);
  if(rows.length*columns.length>2000)throw Error("한 번에 최대 2,000셀의 서식을 바꿀 수 있어요.");
  for(const row of rows)for(const column of columns){
    const id=key(row.id,column.id);
    if(style===null)styles.delete(id);
    else styles.set(id,{rowId:row.id,columnId:column.id,style:{...styles.get(id)?.style,...style}});
  }
  return setPresentation(table,{...prior,styles:[...styles.values()]});
}
export function presentationIndex(table:DynamicTable,labels?:RenderLabels){
  const clean=table.presentation?consolidate(table,table.presentation):empty();
  const rowMap=new Map(table.rows.map(r=>[r.id,r]));
  const anchors=new Map<string,{rowSpan:number;colSpan:number;mode:"normal"|"sum";sumValue:number|null;legacy:boolean}>();
  const covers=new Map<string,{rowId:string;columnId:string;mode:"normal"|"sum"}>();
  for(const m of clean.merges){
    const cols=mergeColumnsOf(m);
    const {rowIds}=m;
    const mode: "normal" | "sum" = m.mode ?? "normal";
    const legacy = m.mode === undefined && cols.length === 1;
    // Legacy automatic linked-label safety: only check when labels are provided AND mode is unspecified (legacy single-col auto merge)
    if(labels&&legacy&&rowIds.some(id=>!same(labels(rowIds[0],cols[0]),labels(id,cols[0]))))continue;
    let sumValue:number|null=null;
    if(mode==="sum"){
      const nums:number[]=[];
      for(const rid of rowIds){
        const r=rowMap.get(rid);
        for(const cid of cols){
          const v=r?.cells[cid];
          if(typeof v==="number"&&Number.isFinite(v))nums.push(v);
        }
      }
      if(nums.length>0)sumValue=formatSumDisplay(nums.reduce((a,b)=>a+b,0));
    }
    const anchorKey=key(rowIds[0],cols[0]);
    anchors.set(anchorKey,{rowSpan:rowIds.length,colSpan:cols.length,mode,sumValue,legacy});
    for(const rid of rowIds){
      for(const cid of cols){
        if(rid===rowIds[0]&&cid===cols[0])continue;
        covers.set(key(rid,cid),{rowId:rowIds[0],columnId:cols[0],mode});
      }
    }
  }
  const styles=new Map(clean.styles.map(entry=>[key(entry.rowId,entry.columnId),entry.style]));
  return {
    span:(r:string,c:string)=>anchors.get(key(r,c))?.rowSpan??1,
    colSpan:(r:string,c:string)=>anchors.get(key(r,c))?.colSpan??1,
    owner:(r:string,c:string)=>covers.get(key(r,c))?.rowId??r,
    ownerCell:(r:string,c:string)=>covers.get(key(r,c))??{rowId:r,columnId:c},
    isCovered:(r:string,c:string)=>covers.has(key(r,c)),
    mergeMode:(r:string,c:string)=>anchors.get(key(r,c))?.mode??covers.get(key(r,c))?.mode??null,
    isLegacyEqualMerge:(r:string,c:string)=>anchors.get(key(r,c))?.legacy===true,
    isSummed:(r:string,c:string)=>(anchors.get(key(r,c))?.mode??covers.get(key(r,c))?.mode)==="sum",
    sumValue:(r:string,c:string)=>anchors.get(key(r,c))?.sumValue??null,
    style:(r:string,c:string)=>styles.get(key(r,c)),
  };
}

/** A full-column command writes the inherited style and removes only
 * conflicting active-cell overrides. Archived rows and unrelated styles survive. */
export function applyColumnStyle(table:DynamicTable,left:number,right:number,style:Omit<CellStyle,"underline">|null):DynamicTable{
  const columns=table.columns.slice(left,right+1);
  const ids=new Set(columns.map(c=>c.id)),activeRows=new Set(table.rows.map(r=>r.id));
  const keys=style?Object.keys(style):["bold","color","h","v","bullet"];
  const next=table.columns.map(c=>!ids.has(c.id)?c:{...c,options:{...c.options,appearance:{...c.options.appearance,style:style?{...c.options.appearance?.style,...style}:undefined}}});
  const prior=presentationAt(table);
  const styles=prior.styles.flatMap(entry=>{
    if(!ids.has(entry.columnId)||!activeRows.has(entry.rowId))return [entry];
    const remaining=Object.fromEntries(Object.entries(entry.style).filter(([k])=>!keys.includes(k))) as CellStyle;
    return Object.keys(remaining).length?[{...entry,style:remaining}]:[];
  });
  return normalizePresentation({...table,columns:next,...(table.presentation?{presentation:{...prior,styles}}:{})});
}
