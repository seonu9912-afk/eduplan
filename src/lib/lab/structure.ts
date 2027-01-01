import {archiveColumn,archiveRow,fixedSheet} from "../dynamic-table";
import {normalizePresentation} from "../dynamic-table-presentation";
import type {LabTable} from "./staff";

export const custom=(id:string)=>id.startsWith("custom-");
export function insertRow(table:LabTable,at:number):LabTable{
  if(at<0||at>=500||table.rows.length>=500)throw Error("최대 500행까지 입력할 수 있어요.");
  const rows=table.rows.slice();
  while(rows.length<at)rows.push({id:crypto.randomUUID(),cells:{}});
  const id=crypto.randomUUID(),next=rows[at]?.id;
  rows.splice(at,0,{id,cells:{}});
  const presentation=table.presentation&&{...table.presentation,merges:table.presentation.merges.map(m=>{
    const i=m.rowIds.indexOf(next);
    if(i<=0)return m;
    const rowIds=m.rowIds.slice();
    rowIds.splice(i,0,id);
    return {...m,rowIds};
  })};
  return resizeRows({...table,rows,presentation},at,1);
}
function resizeRows(table:LabTable,at:number,delta:number):LabTable{
  if(!table.sizes)return table;
  const rows:Record<number,number>={};
  if(table.columns.some(c=>c.options.appearance?.group))at+=table.rows[0]?.id==="weeks"?2:1;
  for(const [key,h] of Object.entries(table.sizes.rows)){
    const i=Number(key);
    if(i<=at)rows[i]=h;
    else if(i+delta>at&&i+delta<=500)rows[i+delta]=h;
  }
  return {...table,sizes:{...table.sizes,rows}};
}
export function removeRows(table:LabTable,start:number,end:number):LabTable{
  const remove=table.rows.slice(start,end+1);
  if(start<0||!remove.length)throw Error("삭제할 자료 행을 선택하세요.");
  let next:LabTable=table;
  for(const r of remove)next=archiveRow(next,r.id);
  const removed=new Set(remove.map(r=>r.id));
  const rows=next.rows.slice();
  const presentation=table.presentation&&{...table.presentation,merges:table.presentation.merges.map(m=>{
    const rowIds=m.rowIds.filter(id=>!removed.has(id));
    if(m.columnId==="dept"&&rowIds.length&&removed.has(m.rowIds[0])){
      const i=rows.findIndex(r=>r.id===rowIds[0]);
      const dept=table.rows.find(r=>r.id===m.rowIds[0])?.cells.dept;
      if(i>=0&&dept)rows[i]={...rows[i],cells:{...rows[i].cells,dept}};
    }
    return {...m,rowIds};
  }).filter(m=>m.rowIds.length>0)};
  return resizeRows(normalizePresentation({...next,rows,presentation}),start,-remove.length);
}
export function editColumn(table:LabTable,index:number,op:"left"|"right"|"insert"|"remove",name="",blank=false):LabTable{
  const cols=table.columns.slice(),col=cols[index];
  if(!col&&!(op==="insert"&&index===cols.length))throw Error("열을 선택하세요.");
  let next=table;
  if(op==="insert"){
    if((!blank&&!name.trim())||name.length>60)throw Error("열 이름은 1~60자로 입력하세요.");
    if(cols.length>=60)throw Error("열은 최대 60개까지 만들 수 있어요.");
    cols.splice(index,0,fixedSheet([{id:"custom-"+crypto.randomUUID(),name:name.trim()}],[]).columns[0]);
  }else if(op==="remove"){
    if(!custom(col.id))throw Error("기본 열은 삭제할 수 없어요.");
    next=archiveColumn(table,col.id);
    cols.splice(index,1);
  }else{
    const target=index+(op==="left"?-1:1);
    if(target<0||target>=cols.length)return table;
    [cols[index],cols[target]]=[cols[target],col];
  }
  const widths:Record<number,number>={};
  cols.forEach((c,i)=>{
    const w=table.sizes?.cols[table.columns.findIndex(prior=>prior.id===c.id)];
    if(w)widths[i]=w;
  });
  const presentation=next.presentation&&{...next.presentation,merges:next.presentation.merges.map(m=>{
    if(!m.columnIds)return m;
    const ids=m.columnIds.slice();
    const at=ids.indexOf(col?.id);
    if(op==="insert"&&at>0)ids.splice(at,0,cols[index].id);
    if(op==="remove"&&at>=0)ids.splice(at,1);
    return {...m,columnId:ids[0]??m.columnId,columnIds:ids};
  })};
  return normalizePresentation({...next,presentation,columns:cols,...(table.sizes?{sizes:{rows:table.sizes.rows,cols:widths}}:{})});
}
