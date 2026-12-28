import type { ICellData, IStyleData, IWorkbookData, IWorksheetData } from "@univerjs/core";
import { displayCurriculumHours, weekRule, type CurriculumDocument } from "./curriculum-design";
import type { CurriculumTableModel } from "./curriculum-engine";
import { areas, changeCurriculumSheet, hourEdits, identities, summaryIds, termId } from "./curriculum-sheet";
import { arrangeColumns, curriculumLayoutSchema, layoutOf, partner, visibleColumns, type GridFormat } from "./curriculum-layout";
import type { DynamicTable, TableRow } from "./dynamic-table";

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
    if(!t)return headers[c.id]??c.name;
    const count=weekRule(doc,t.grade,t.semester).count;
    return t.grade+"학년 "+t.semester+"학기\n"+(source.mode==="direct"? "학점":c.name+(weekly(c.id)?" ("+count+"주)":""));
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
  return {source,layout,columns,terms,rows,all,registered,values};
}
export type CurriculumGrid=ReturnType<typeof curriculumGrid>;

function cellStyle(f:GridFormat|undefined):IStyleData{
  return {vt:2,ht:f?.align??2,tb:f?.wrap===false?1:3,
    ...(f?.bold?{bl:1}:{}),...(f?.italic?{it:1}:{}),...(f?.underline?{ul:{s:1}}:{}),
    ...(f?.bg?{bg:{rgb:f.bg}}:{}),...(f?.ink?{cl:{rgb:f.ink}}:{})};
}
export function workbookData(grid:CurriculumGrid):Partial<IWorkbookData>{
  const {layout,columns,rows,all,values,terms}=grid;
  const formats=new Map(layout.formats.map(f=>[f.row+"|"+f.column,f]));
  const cellData:IWorksheetData["cellData"]={};
  for(const [i,row] of values.entries()){
    const summary=i>rows.length;
    cellData[i]={};
    for(const [j,v] of row.entries()){
      const {id}=columns[j];
      const field=terms.get(id);
      const bg=summary?"#DCECE9":summaryIds.includes(id)?"#64748B":field?.isFreeColumn?"#6B51A2":field?.grade===2?"#25627D":"#146653";
      const s:IStyleData=i===0||summary?{vt:2,ht:2,bl:1,tb:3,bg:{rgb:bg},cl:{rgb:summary?"#134A42":"#FFFFFF"}}
        :cellStyle(formats.get(all[i-1].id+"|"+id));
      if(i&&!summary&&summaryIds.includes(id)&&!s.bg){s.bg={rgb:"#EFF4F8"};s.cl={rgb:"#334155"};}
      cellData[i][j]={v:v===""?null:v,s};
    }
  }
  return {id:"curriculum-"+grid.source.planId,name:"교육과정 편성",sheetOrder:["plan"],sheets:{plan:{
    id:"plan",name:grid.source.doc.cohortYear+"학년도 입학생",rowCount:values.length,columnCount:columns.length,
    defaultColumnWidth:110,defaultRowHeight:34,cellData,
    freeze:{startRow:1,startColumn:-1,xSplit:0,ySplit:1},
    columnData:columns.map(c=>({w:c.width,custom:{key:c.id}})),
    rowData:[{h:58,custom:{key:"header"}},...all.map(r=>({h:layout.heights[r.id]??34,custom:{key:r.id}}))],
  }}};
}

function parseValue(cell:ICellData|null|undefined){
  if(cell?.f||cell?.si)throw Error("교육과정에는 수식 대신 값만 붙여넣어 주세요.");
  const text=cell?.p?.body?.dataStream;
  return text!=null?text.replace(/\r?\n$/,"").replace(/\r/g,"\n"):cell?.v??"";
}

function storedFormat(row:string,column:string,s:IStyleData):GridFormat{
  const color=(rgb?:string|null|void)=>rgb&&/^#[\da-f]{6}$/i.test(rgb)?rgb:undefined;
  return {row,column,bold:!!s.bl,italic:!!s.it,underline:!!s.ul?.s,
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
  for(const change of changes){
    const {row:i,col:j,write,style}=change;
    const col=columns[j];
    const row=rows[i-1];
    if(!col)throw Error("먼저 필요한 열을 추가하세요.");
    const extra=layout.extras.find(x=>x.id===col.id);
    const value=write?parseValue(change.value):null;
    if(i===0&&extra&&write){
      const title=String(value).trim();
      if(!title||title.length>100)throw Error("열 제목은 1~100자로 입력하세요.");
      extra.name=title;continue;
    }
    if(!row||summaryIds.includes(col.id)||registered.has(row.id)&&identities.includes(col.id)){
      if(write&&String(grid.values[i]?.[j]??"")!==String(value))throw Error("기본 머리글·등록된 과목·계산 결과는 덮어쓸 수 없습니다. 새 과목은 빈 행에 입력하세요.");
      continue;
    }
    if(style)formats.set(row.id+"|"+col.id,storedFormat(row.id,col.id,style));
    if(!write)continue;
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
