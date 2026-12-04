import { z } from "zod";
import type { DynamicTable } from "./dynamic-table";
import type { Rectangle } from "./dynamic-table-clipboard";

export const stylePalette = { ink:"#202832", red:"#922b2b", blue:"#244c8f", green:"#216147", violet:"#693383" } as const;
export const cellStyleSchema=z.object({
  bold:z.boolean().optional(), underline:z.boolean().optional(), color:z.enum(["ink","red","blue","green","violet"]).optional(),
  h:z.enum(["left","center","right"]).optional(), v:z.enum(["top","middle","bottom"]).optional(), bullet:z.boolean().optional(),
}).strict();
const keySchema=z.string().min(1).max(100);
export const tablePresentationSchema=z.object({
  merges:z.array(z.object({columnId:keySchema,rowIds:z.array(keySchema).min(2).max(500)}).strict()).max(500),
  styles:z.array(z.object({columnId:keySchema,rowId:keySchema,style:cellStyleSchema}).strict()).max(2000),
}).strict();
export type TablePresentation=z.infer<typeof tablePresentationSchema>;
export type CellStyle=z.infer<typeof cellStyleSchema>;
const key=(r:string,c:string)=>JSON.stringify([r,c]);
const empty=():TablePresentation=>({merges:[],styles:[]});
const same=(a:unknown,b:unknown)=>JSON.stringify(a??null)===JSON.stringify(b??null);
function consolidate(table:DynamicTable,presentation:TablePresentation):TablePresentation {
  const activeColumns=new Set(table.columns.filter(c=>c.options.appearance?.merge!==false).map(c=>c.id));
  const activeRows=new Map(table.rows.map((row,index)=>[row.id,index]));
  const occupied=new Set<string>();
  const merges=presentation.merges.filter(({columnId,rowIds})=>{
    const start=activeRows.get(rowIds[0])??-1;
    if(!activeColumns.has(columnId)||start<0||rowIds.length<2)return false;
    if(rowIds.some((id,i)=>activeRows.get(id)!==start+i||occupied.has(key(id,columnId))||
      !same(table.rows[start+i]?.cells[columnId],table.rows[start]?.cells[columnId])))return false;
    rowIds.forEach(id=>occupied.add(key(id,columnId)));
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
  return setPresentation(table,{...prior,merges:prior.merges.filter(m=>!columns.has(m.columnId)||!m.rowIds.some(r=>rows.has(r)))});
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
  const anchors=new Map<string,number>(), covers=new Map<string,string>();
  for(const {columnId,rowIds} of clean.merges){
    // Linked row labels are not part of the stored cell value. Never hide a
    // different label behind a merge, including in an already saved table.
    if(labels&&rowIds.some(id=>!same(labels(rowIds[0],columnId),labels(id,columnId))))continue;
    anchors.set(key(rowIds[0],columnId),rowIds.length);
    rowIds.slice(1).forEach(r=>covers.set(key(r,columnId),rowIds[0]));
  }
  const styles=new Map(clean.styles.map(entry=>[key(entry.rowId,entry.columnId),entry.style]));
  return { span:(r:string,c:string)=>anchors.get(key(r,c))??1, owner:(r:string,c:string)=>covers.get(key(r,c))??r, style:(r:string,c:string)=>styles.get(key(r,c)) };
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
