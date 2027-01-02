import { cellText } from "@/lib/dynamic-table";
import { presentationIndex,stylePalette } from "@/lib/dynamic-table-presentation";
import { directory,registry,tabs,type LabBook,type Tab } from "@/lib/lab/staff";
import { extraStyle } from "./lab-ribbon";
import type { WorkbookControls } from "@/components/ui/record-workbook";

export type Output={scope:"all"|"sheet"|"range";includeHead?:boolean;email:boolean;rights:boolean;widthOnly:boolean;landscape:boolean;fit:boolean;repeat:boolean;paper:"A4"|"A3"|"B4";margin:number};
type Source={book:LabBook;tab:Tab}|{table:LabBook["staff"];label:string;grid?:import("@/lib/lab/layout").GridLayout;classes?:number[]};
function project(source:Source,pos:WorkbookControls["pos"],config:Output){
  const book="book" in source?source.book:null;
  const people=book?directory((book.scheduled&&book.history?.at(-1)?.staff)||book.staff):[];
  const views="table" in source?[{...source,value:"plan"}]:tabs.filter(t=>config.scope==="all"||t.value===source.tab).map(t=>({...t,table:source.book[t.value]}));
  return views.map(({value,label,table})=>{
    const index=presentationIndex(table);
    const range=config.scope==="range";
    const cols=table.columns.map((c,i)=>({c,i})).filter(({c,i})=>
      (config.includeHead||c.id!=="head")&&
      (config.email||c.id!=="email")&&(config.rights||c.id!=="rights")&&
      (!range||i>=pos.col&&i<=pos.right));
    while(cols.length&&!cols.at(-1)!.c.name&&!table.rows.some(r=>String(r.cells[cols.at(-1)!.c.id]??"").trim()))cols.pop();
    if(!cols.length)throw Error("내보낼 열이 없어요. 선택 범위와 포함할 열을 확인하세요.");
    const start=range?Math.max(0,pos.row):0;
    const rows=table.rows.slice(start,range?pos.end+1:undefined);
    if(!range&&value==="plan"){
      const end=table.rows.findIndex(r=>r.id==="sum-count");
      if(end>=0)while(rows.length>end+1&&!cols.some(({c})=>String(rows.at(-1)!.cells[c.id]??"").trim()))rows.pop();
    }
    function valueOf(row:typeof rows[number],c:typeof table.columns[number]){
      if(c.id==="head")return row.cells.head===true?"☑":"☐";
      if(value==="plan"&&typeof row.cells[c.id]==="number")return Number(row.cells[c.id]);
      return index.sumValue(row.id,c.id)??cellText(c,row.cells[c.id],people,registry);
    }
    while(rows.length&&!cols.some(({c})=>valueOf(rows.at(-1)!,c)!==""||
      index.isCovered(rows.at(-1)!.id,c.id)))rows.pop();
    const grid="grid" in source?source.grid:undefined;
    const head=grid?.heads.length??1;
    const extraRows="classes" in source&&source.classes?[source.classes.map((v,i)=>(i+1)+"학년 "+v+"학급").join("    ·    ")+"    |    총 "+source.classes.reduce((a,b)=>a+b,0)+"학급"]:[];
    const spans=[...grid?.spans??[],...(table.presentation?.merges??[]).map(m=>{
      const startRow=head+table.rows.findIndex(r=>r.id===m.rowIds[0]);
      const startColumn=table.columns.findIndex(c=>c.id===m.columnId);
      return {startRow,startColumn,endRow:startRow+m.rowIds.length-1,endColumn:startColumn+(m.columnIds?.length??1)-1};
    })];
    const lines=[...Array<undefined>(head+extraRows.length).fill(undefined),...rows].map((row,n)=>{
      const pre=n<extraRows.length;
      const y=n-extraRows.length+(row?start:0);
      return {
      height:pre?30:table.sizes?.rows[y]??grid?.heights[y]??(grid?27:40),
      cells:cols.map(({c,i},j)=>{
        const m=spans.find(m=>m.startRow<=y&&m.endRow>=y&&m.startColumn<=i&&m.endColumn>=i);
        const first=m?Math.max(m.startRow,row?start+head:0):y;
        const left=m?Math.max(m.startColumn,cols[0].i):i;
        const owner=row&&m?table.rows[m.startRow-head]:row;
        const col=m?table.columns[m.startColumn]:c;
        const style=owner?index.style(owner.id,col.id):undefined;
        const extra=owner?extraStyle(table,owner.id,col.id):undefined;
        const base=pre?undefined:grid?.style(y,i);
        const data=owner?index.sumValue(owner.id,col.id)??valueOf(owner,col):grid?.heads[m?.startRow??y]?.[m?.startColumn??i]??col.name;
        return {value:pre?extraRows[0]:base?.n?.pattern===";;;"?"":data,
          span:m?Math.min(m.endRow,head+start+rows.length-1)-first+1:1,
          across:pre?cols.length:m?Math.min(m.endColumn,cols.at(-1)!.i)-left+1:1,
          hidden:pre?j>0:first!==y||left!==i,pattern:base?.n?.pattern,
          font:extra?.ff??"Pretendard",size:extra?.fs??base?.fs??12,bold:!row||(style?.bold??base?.bl===1),italic:extra?.it===1,
          underline:!!style?.underline,color:style?.color?stylePalette[style.color]:"#202938",
          bg:extra?.bg?.rgb??base?.bg?.rgb??(row?"#ffffff":"#e5e7eb"),align:style?.h??(grid||!row||value==="work"&&c.id!=="detail"?"center" as const:"left" as const),
          border:extra?.bd??base?.bd,wrap:extra?.tb!==2,vertical:style?.v??"middle"};
      })
    };});
    return {label,head:head+extraRows.length,widths:cols.map(({c,i})=>table.sizes?.cols[i]??Math.round(c.width*.8)),lines};
  });
}
export async function output(source:Source|Source[],pos:WorkbookControls["pos"],cfg:Output,kind:"xlsx"|"pdf"|"print"){
  const sheets=Array.isArray(source)?source.flatMap(v=>project(v,pos,cfg)):project(source,pos,cfg);
  const title=Array.isArray(source)?(source.length>1?"개별 시간표":sheets[0].label):"label" in source?source.label:"교직원 관리";
  if(kind==="xlsx"){
    const Excel=(await import("exceljs")).default;
    const workbook=new Excel.Workbook();
    const rgb=(color:string)=>"FF"+color.replace("#","").toUpperCase();
    for(const {label,widths,lines,head} of sheets){
      const name=Array.isArray(source)?(workbook.worksheets.length+1)+" "+label.replace(/[\\/?*:\[\]']/g," "):label;
      const sheet=workbook.addWorksheet(name.slice(0,31),{views:[{state:"frozen",ySplit:head}]});
      widths.forEach((width,i)=>sheet.getColumn(i+1).width=Math.max(1,(width-5)/7));
      lines.forEach(({cells,height},i)=>{
        sheet.getRow(i+1).height=height*.75;
        cells.forEach((c,j)=>{
          if(c.hidden)return;
          if(c.span>1||c.across>1)sheet.mergeCells(i+1,j+1,i+c.span,j+c.across);
          const cell=sheet.getCell(i+1,j+1);
          cell.value=c.value;
          if(c.pattern)cell.numFmt=c.pattern;
          cell.font={name:c.font,size:c.size,bold:c.bold,italic:c.italic,underline:c.underline,color:{argb:rgb(c.color)}};
          cell.fill={type:"pattern",pattern:"solid",fgColor:{argb:rgb(c.bg)}};
          if(c.border){
            const line={style:"thin" as const,color:{argb:"FF61758C"}};
            cell.border={...(c.border.bl_tr?{diagonal:{...line,up:true}}:{}),...(c.border.t?{top:line}:{}),...(c.border.b?{bottom:line}:{}),...(c.border.l?{left:line}:{}),...(c.border.r?{right:line}:{})};
          }
          cell.alignment={wrapText:c.wrap,horizontal:c.align,vertical:c.vertical};
        });
      });
    }
    const data=await workbook.xlsx.writeBuffer();
    const link=document.createElement("a");
    link.href=URL.createObjectURL(new Blob([new Uint8Array(data)],{type:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"}));
    link.download=Array.isArray(source)?title+".xlsx":(cfg.scope==="all"&&"book" in source?"교직원 관리":sheets[0].label)+".xlsx";
    link.click();setTimeout(()=>URL.revokeObjectURL(link.href),30000);
    return;
  }
  const frame=document.createElement("iframe");
  frame.style.cssText="position:fixed;width:1px;height:1px;right:0;bottom:0;border:0";
  document.body.append(frame);
  const doc=frame.contentDocument!,win=frame.contentWindow!;
  doc.title=title;
  const css=doc.createElement("style");
  css.textContent="@page{size:"+cfg.paper+(cfg.landscape?" landscape":" portrait")+";margin:"+cfg.margin+"mm}body{margin:0}table{border-collapse:collapse;table-layout:fixed;print-color-adjust:exact}table+table{break-before:page}td{border:1px solid #bbb;padding:2px 5px;overflow-wrap:anywhere;white-space:pre-wrap}tr{break-inside:avoid}caption{text-align:left;font:bold 14pt sans-serif;padding:8px 0}";
  doc.head.append(css);
  for(const {label,widths,lines,head} of sheets){
    const table=doc.createElement("table");doc.body.append(table);
    table.createCaption().textContent=label;
    const width=widths.reduce((a,b)=>a+b,0);
    const w=cfg.paper==="A4"?210:cfg.paper==="B4"?250:297,h=cfg.paper==="A4"?297:cfg.paper==="B4"?353:420;
    table.style.width=width+"px";
    if(cfg.fit)table.style.zoom=String(Math.min(1,((cfg.landscape?h:w)-2*cfg.margin)*3.77/width,cfg.widthOnly?1:((cfg.landscape?w:h)-2*cfg.margin)*3.77/(lines.reduce((a,l)=>a+l.height,0)+48)));
    const group=doc.createElement("colgroup");table.append(group);
    widths.forEach(v=>{const col=doc.createElement("col");col.style.width=v+"px";group.append(col);});
    const header=cfg.repeat?table.createTHead():null,body=table.createTBody();
    lines.forEach(({cells,height},i)=>{
      const tr=(i<head&&header?header:body).insertRow();tr.style.height=height+"px";
      for(const c of cells){
        if(c.hidden)continue;
        const td=tr.insertCell();td.textContent=c.pattern==='0"주"'?c.value+"주":String(c.value)+(c.pattern?.includes("◥")?" ◥":"");td.rowSpan=c.span;td.colSpan=c.across;
        if(c.border?.bl_tr)td.style.backgroundImage="linear-gradient(to bottom right,transparent 49%,#94a3b8 50%,transparent 51%)";
        Object.assign(td.style,{fontFamily:c.font,fontSize:c.size+"pt",fontWeight:c.bold?"bold":"normal",
          fontStyle:c.italic?"italic":"normal",textDecoration:c.underline?"underline":"none",
          whiteSpace:c.wrap?"pre-wrap":"pre",color:c.color,backgroundColor:c.bg,textAlign:c.align,verticalAlign:c.vertical});
      }
    });
  }
  await doc.fonts.ready;
  win.onafterprint=()=>setTimeout(()=>frame.remove(),100);
  win.focus();win.print();
  setTimeout(()=>frame.remove(),180000);
}