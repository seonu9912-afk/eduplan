import {calculateColumns, cellText, defaultColumnRegistry, type CalculatedColumns, type CellValue, type DynamicTable, type TableColumn, type TableRow} from "../dynamic-table";
import {presentationIndex} from "../dynamic-table-presentation";
import {convert, type ClipboardOptions} from "../dynamic-table-clipboard";

export type Records = ClipboardOptions & {
  table:DynamicTable; maxRows?:number; calculated?:CalculatedColumns; derivedIds?:readonly string[];
  mode?:"write"|"read"|"design"; summaryRows?:TableRow[];
  cellLocked?:(row:TableRow,column:TableColumn)=>boolean;
  plainCell?:(row:number,column:TableColumn)=>boolean;
  placeholder?:(row:TableRow,column:TableColumn)=>string|number|undefined;
};
export type Write={row:number;column:number;text:string;choices?:string[]};
export function locked(p:Records,row:TableRow,col:TableColumn){
  return p.mode==="read"||!!p.calculated?.[col.id]||p.derivedIds?.includes(col.id)||!!p.cellLocked?.(row,col);
}
export function display(p:Records,row:TableRow,col:TableColumn){
  const v=row.cells[col.id];
  if(v==null)return p.placeholder?.(row,col)??"";
  return typeof v==="number"?v:cellText(col,v,p.references?.[col.type],p.registry);
}

// Each paste is one atomic edit. Keep record IDs, never infer identity from labels.
export function applyWrites(p:Records,writes:Write[]){
  if(p.mode==="read")throw Error("조회 전용입니다.");
  const layout=presentationIndex(p.table);
  const rows=p.table.rows.slice(), touched=new Set<number>();
  const registry=p.registry??defaultColumnRegistry;
  for(const {row,column,text,choices} of writes){
    const col=p.table.columns[column];
    if(row<0||!col||row>=Math.max(p.maxRows??500,rows.length)||(!rows[row]&&!p.allowRows))
      throw Error("입력 범위를 확인하세요. 머리글과 합계는 편집할 수 없습니다.");
    if(!rows[row]&&text==="")continue;
    while(!rows[row])rows.push({id:p.newId?.()??crypto.randomUUID(),cells:{}});
    const record=rows[row];
    if(layout.isCovered(record.id,col.id)||layout.isSummed(record.id,col.id))throw Error("병합을 해제한 다음 입력하세요.");
    if(choices?JSON.stringify(record.cells[col.id])===JSON.stringify(choices):String(display(p,record,col))===text)continue;
    if(locked(p,record,col))throw Error(col.name+"은 직접 수정할 수 없습니다.");
    if(p.plainCell?.(row,col)){
      const n=Number(text);
      const numeric=/^[+-]?(?:0|[1-9]\d*)(?:\.\d+)?$/.test(text)&&Number.isFinite(n)&&Math.abs(n)<=Number.MAX_SAFE_INTEGER;
      if(!touched.has(row))rows[row]={...record,cells:{...record.cells}};
      touched.add(row);
      rows[row].cells[col.id]=text===""?null:numeric?n:text;
      continue;
    }
    const type=registry.get(col.type);
    if(!type||type.version!==col.typeVersion)throw Error("지원하지 않는 열입니다.");
    const month=p.table.columns.find(c=>c.type==="month");
    const m=month&&record.cells[month.id];
    let value:CellValue;
    try{
      value=choices&&col.type==="select"&&col.options.multiple
        ?choices:convert(text,col,type,typeof m==="number"?m:undefined,p);
      if(!type.valid(value,col.options))throw Error("입력값을 확인하세요.");
    }catch(error){throw Error((row+1)+"행 "+col.name+" · "+(error instanceof Error?error.message:"입력 오류"));}
    if(!touched.has(row))rows[row]={...record,cells:{...record.cells}};
    touched.add(row);
    rows[row].cells[col.id]=value;
  }
  if(!touched.size)return p.table;
  return calculateColumns({...p.table,rows},p.calculated);
}
