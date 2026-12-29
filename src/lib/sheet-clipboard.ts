import type {CellValue,DynamicTable} from "./dynamic-table";
import {presentationIndex,type CellStyle} from "./dynamic-table-presentation";
import {copyRectangle,parseTSV,type ClipboardOptions,type Rectangle} from "./dynamic-table-clipboard";

type LocalCell={id:string;type:string;value:CellValue|undefined;style?:CellStyle};
export type LocalCopy={key:string;text:string;cells:LocalCell[][];rows:string[];cut:boolean;wholeRow:boolean};

export function captureCopy(table:DynamicTable,a:Rectangle,options:ClipboardOptions,cut=false,wholeRow=false):LocalCopy{
  const rows=table.rows.slice(a.top,a.bottom+1),cols=table.columns.slice(a.left,a.right+1);
  const layout=presentationIndex(table);
  return {key:crypto.randomUUID(),text:copyRectangle(table,a,options),cut,wholeRow,rows:rows.map(r=>r.id),
    cells:rows.map(r=>cols.map(c=>({id:c.id,type:c.type,value:r.cells[c.id],style:layout.style(r.id,c.id)})))};
}

// No record IDs or private payload in HTML. Only the live editor can resolve the nonce.
export function clipboardHtml(copy:LocalCopy){
  const escape=(s:string)=>s.replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replace(/\r?\n/g,"<br>");
  return '<table data-eduplan-copy="'+copy.key+'">'+parseTSV(copy.text).map(row=>
    "<tr>"+row.map(v=>"<td>"+escape(v)+"</td>").join("")+"</tr>").join("")+"</table>";
}
export function localSource(copy:LocalCopy|null,text:string,html:string){
  return copy&&html.includes('data-eduplan-copy="'+copy.key+'"')&&copy.text.replaceAll("\r\n","\n")===text.replaceAll("\r\n","\n")?copy:undefined;
}
export function copiedArea(table:DynamicTable,copy:LocalCopy):Rectangle|undefined{
  const top=table.rows.findIndex(r=>r.id===copy.rows[0]),left=table.columns.findIndex(c=>c.id===copy.cells[0]?.[0]?.id);
  if(top<0||left<0||copy.rows.some((id,i)=>table.rows[top+i]?.id!==id)||
    copy.cells[0].some((c,j)=>table.columns[left+j]?.id!==c.id)||
    copy.cells.some((row,i)=>row.some(c=>JSON.stringify(table.rows[top+i].cells[c.id])!==JSON.stringify(c.value))))return;
  return {top,left,bottom:top+copy.rows.length-1,right:left+copy.cells[0].length-1};
}

export function pasteStyles(table:DynamicTable,area:Rectangle,source:LocalCell[][],cut?:Rectangle){
  const prior=table.presentation??{merges:[],styles:[]};
  if(!prior.styles.length&&!source.some(row=>row.some(c=>c.style)))return table;
  const keep=(a:Rectangle)=>{
    const rows=new Set(table.rows.slice(a.top,a.bottom+1).map(r=>r.id));
    const columns=new Set(table.columns.slice(a.left,a.right+1).map(c=>c.id));
    return (entry:{rowId:string;columnId:string})=>!rows.has(entry.rowId)||!columns.has(entry.columnId);
  };
  const styles=prior.styles.filter(keep(area)).filter(cut?keep(cut):()=>true);
  for(let i=area.top;i<=area.bottom;i++){
    const row=source[(i-area.top)%source.length];
    for(let j=area.left;j<=area.right;j++){
      const style=row[(j-area.left)%row.length].style;
      if(style)styles.push({rowId:table.rows[i].id,columnId:table.columns[j].id,style});
    }
  }
  if(styles.length>2000)throw Error("셀 서식은 최대 2,000개까지 적용할 수 있어요. 값만 붙여넣기를 사용하세요.");
  return {...table,presentation:{...prior,styles}};
}
export async function writeCopy(copy:LocalCopy){
  if(!navigator.clipboard.write||typeof ClipboardItem==="undefined"){
    if(copy.cut)throw Error("이 브라우저에서는 Ctrl+X를 사용하세요.");
    return navigator.clipboard.writeText(copy.text);
  }
  await navigator.clipboard.write([new ClipboardItem({
    "text/plain":new Blob([copy.text],{type:"text/plain"}),
    "text/html":new Blob([clipboardHtml(copy)],{type:"text/html"}),
  })]);
}
export async function readCopy(){
  if(!navigator.clipboard.read)return {text:await navigator.clipboard.readText(),html:""};
  const item=(await navigator.clipboard.read()).find(v=>v.types.includes("text/plain"));
  if(!item)throw Error("복사된 텍스트가 없습니다.");
  const text=await (await item.getType("text/plain")).text();
  const html=item.types.includes("text/html")?await (await item.getType("text/html")).text():"";
  return {text,html};
}
