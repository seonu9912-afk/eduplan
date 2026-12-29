import type { ICellData, IRange, IStyleData, IWorkbookData, IWorksheetData } from "@univerjs/core";
import { displayCurriculumHours, weekRule, type CurriculumDocument } from "./curriculum-design";
import type { CurriculumTableModel } from "./curriculum-engine";
import { areas, changeCurriculumSheet, hourEdits, identities, summaryIds, termId } from "./curriculum-sheet";
import { arrangeColumns, curriculumLayoutSchema, layoutOf, partner, visibleColumns, type GridFormat } from "./curriculum-layout";
import type { DynamicTable, TableColumn, TableRow } from "./dynamic-table";

export type GridSource={
  doc:CurriculumDocument; model:CurriculumTableModel; table:DynamicTable; planId:string;
  mode:Parameters<typeof changeCurriculumSheet>[5];
};
export type GridChange={ row:number; col:number; value?:ICellData|null; write:boolean; style?:IStyleData };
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
  const registered=new Set(model.allRows.map(r=>r.subject.id));
  const rows:TableRow[]=[...table.rows,...spare.slice(0,Math.max(0,rowLimit-table.rows.length)).map(id=>({id,cells:{}}))];
  const headers:Record<string,string>={standard:"기준 시수",normal:"학기제\n편성 시수",delta:"학기제\n20% 증감",free:"자유학기제\n편성 시수",freeDelta:"자유학기제\n20% 증감"};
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
  const values=[titles,...all.map((r,i)=>columns.map(c=>{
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
  const grid={source,layout,columns,terms,rows,all,registered,values};
  // Aggregate the display only. The saved document and footer remain per subject.
  for(const r of bodyMerges(grid)){
    const col=columns[r.startColumn].id;
    if(!terms.has(col)&&col!=="normal"&&col!=="free")continue;
    const nums=values.slice(r.startRow-1,r.endRow).map(row=>row[r.startColumn]).filter(v=>typeof v==="number");
    if(nums.length)values[r.startRow-1][r.startColumn]=Number(displayCurriculumHours(nums.reduce((a,b)=>a+b,0)));
  }
  return grid;
}
export type CurriculumGrid=ReturnType<typeof curriculumGrid>;

// Row 0 in the data adapter is the field name. The canvas has one extra, grouped heading.
export const firstBodyRow=2;
export function bodyMerges(grid:{rows:TableRow[];columns:TableColumn[];layout:ReturnType<typeof layoutOf>}){
  const rows=new Map(grid.rows.map((r,i)=>[r.id,i+firstBodyRow]));
  const cols=new Map(grid.columns.map((c,i)=>[c.id,i]));
  function span(ids:string[],positions:Map<string,number>){
    const indexes=ids.map(id=>positions.get(id)??-1).sort((a,b)=>a-b);
    return indexes[0]>=0&&indexes.every((v,i)=>v===indexes[0]+i)?indexes:null;
  }
  return (grid.layout.merges??[]).flatMap(m=>{
    const r=span(m.rows,rows), c=span(m.columns,cols);
    if(!r||!c||r.length*c.length<2)return [];
    return [{startRow:r[0],endRow:r.at(-1)!,startColumn:c[0],endColumn:c.at(-1)!}];
  });
}

// Store only identities. A filtered grade never erases merges belonging to other grades.
export function mergeLayout(grid:CurriculumGrid,ranges:IRange[]){
  const {rows,columns,layout}=grid;
  const visible=new Set(columns.map(c=>c.id));
  const merges=(layout.merges??[]).filter(m=>m.columns.some(id=>!visible.has(id)));
  let last=grid.source.table.rows.length;
  for(const r of ranges){
    if(r.endRow<firstBodyRow)continue;
    if(r.startRow<firstBodyRow||r.endRow>=rows.length+firstBodyRow)throw Error("머리글과 합계 행은 과목 행과 병합할 수 없습니다.");
    const ids=columns.slice(r.startColumn,r.endColumn+1).map(c=>c.id);
    if(ids.length>1&&!ids.every(id=>id.startsWith("memo:")))throw Error("서로 다른 업무 열은 세로로만 병합할 수 있습니다. 메모 열끼리는 가로 병합도 가능합니다.");
    const part=rows.slice(r.startRow-2,r.endRow-1);
    last=Math.max(last,r.endRow-1);
    merges.push({rows:part.map(row=>row.id),columns:ids});
  }
  let base=grid.source.doc;
  if(last>grid.source.table.rows.length){
    const active=rows.slice(0,last);
    base={...base,sheet:{...base.sheet,order:active.map(r=>r.id),drafts:active.filter(r=>!grid.registered.has(r.id))}};
  }
  return withLayout(base,{...layout,merges});
}

export function workbookData(grid:CurriculumGrid):Partial<IWorkbookData>{
  const {layout,columns,rows,all,values,terms}=grid;
  const formats=new Map(layout.formats.map(f=>[f.row+"|"+f.column,f]));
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
      const bg=f?.bg??(header?"#E5E7EB":summary?"#DFE7EF":summaryIds.includes(id)?"#EFF4F8":undefined);
      const ink=f?.ink??(header||summary||summaryIds.includes(id)?"#263445":undefined);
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
  const mergedHours=bodyMerges(grid).filter(r=>grid.terms.has(columns[r.startColumn].id));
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
    if(!row||summaryIds.includes(col.id)||registered.has(row.id)&&identities.includes(col.id)){
      if(write&&String(grid.values[i]?.[j]??"")!==String(value))throw Error("등록된 과목·계산 결과는 덮어쓸 수 없습니다. 새 과목은 빈 행에 입력하세요.");
      continue;
    }
    if(!write)continue;
    if(mergedHours.some(r=>r.startColumn===j&&i+1>=r.startRow&&i+1<=r.endRow))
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
      if(text&&!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(text))throw Error(i+1+"행 시수는 숫자로 입력하세요.");
      const n=Number(text);
      const field=grid.terms.get(col.id)!.field;
      if(!Number.isFinite(n)||n<(field==="freeAdjustment"?-2000:0)||n>2000||
        !weekly(col.id)&&!Number.isInteger(n))throw Error(i+1+"행의 시수 범위와 정수 입력을 확인하세요.");
      row.cells[col.id]=text?n:null;
    }else if(col.id==="area"){
      if(text&&!areas.some(a=>a===text))throw Error(i+1+"행 영역을 목록에서 선택하세요.");
      row.cells.area=text?[text]:null;
    }else{
      if(text.length>60)throw Error("과목과 교과군은 60자 이내로 입력하세요.");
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
    // Apply the same pair validation to new records before saving the draft.
    hourEdits(row,undefined,model.columns,row.id,doc,fields);
  }
  const unused=new Set(rows.slice(size).map(r=>r.id));
  layout.formats=[...formats.values()].filter(f=>!unused.has(f.row));
  const next=changeCurriculumSheet(doc,table,{...table,rows:active},model.columns,planId,mode,written);
  return {...next,sheet:{...next.sheet,layout:curriculumLayoutSchema.parse(layout)}};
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
