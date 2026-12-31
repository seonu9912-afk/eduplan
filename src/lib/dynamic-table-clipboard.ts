import {parseChoices} from "./sheet-input";
import {addRow,cellText,defaultColumnRegistry,isRange,isReference,type CellValue,type ColumnType,type DynamicTable,type ReferenceOption,type TableColumn} from "./dynamic-table";

export type Position={row:number;column:number};
export type Rectangle={top:number;bottom:number;left:number;right:number};
export type ClipboardOptions={references?:Record<string,readonly ReferenceOption[]>;registry?:ReadonlyMap<string,ColumnType>;academicYear?:number;semester?:number;allowRows?:boolean;newId?:()=>string};
export const rectangle=(a:Position,b:Position):Rectangle=>({top:Math.min(a.row,b.row),bottom:Math.max(a.row,b.row),left:Math.min(a.column,b.column),right:Math.max(a.column,b.column)});

// Excel-style TSV: quoted cells may contain line breaks, tabs and escaped quotes.
export function parseTSV(text:string,literal=false):string[][]{
  if(text.length>5_000_000)throw new Error("붙여넣기 자료가 너무 큽니다.");
  const rows:string[][]=[];let row:string[]=[],field="",quoted=false,closed=false;
  const push=()=>{row.push(field);field="";closed=false;if(row.length>60)throw new Error("최대 60개 열까지 붙여넣을 수 있습니다.");};
  const line=()=>{push();rows.push(row);row=[];if(rows.length>500)throw new Error("최대 500개 행까지 붙여넣을 수 있습니다.");};
  for(let i=0;i<text.length;i++){
    const c=text[i];
    if(quoted){if(c==='"'){if(text[i+1]==='"'){field+='"';i++;}else{quoted=false;closed=true;}}else field+=c;continue;}
    if(c==="\t"){push();continue;}
    if(c==="\n"||c==="\r"){if(c==="\r"&&text[i+1]==="\n")i++;line();continue;}
    if(closed)throw new Error("따옴표로 둘러싼 셀 형식을 확인하세요.");
    if(!literal&&c==='"'&&!field){quoted=true;continue;}
    field+=c;
  }
  if(quoted)throw new Error("닫히지 않은 따옴표가 있습니다.");
  if(row.length||field||closed||!rows.length)line();
  return rows;
}
export const quoteTSV=(s:string)=>/[\t\r\n"]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s;
export function copyRectangle(table:DynamicTable,area:Rectangle,opts:ClipboardOptions={}):string{
  return table.rows.slice(area.top,area.bottom+1).map(r=>table.columns.slice(area.left,area.right+1).map(c=>{
    const value=r.cells[c.id];
    return quoteTSV(Array.isArray(value)&&value.length>1&&value.some(v=>v.includes(","))?value.join("\n"):cellText(c,value,opts.references?.[c.type],opts.registry));
  }).join("\t")).join("\r\n");
}
function referencesFromText(text:string,c:TableColumn,refs:readonly ReferenceOption[]):CellValue{
  const ids:string[]=[],notes:string[]=[];
  const lines=text.split(/\r?\n/).flatMap(line=>{
    const parts=line.split(/,\s*/);
    return c.type==="standards"&&parts.every(part=>/^\[?\d+[가-힣A-Za-z]+\d+-\d+\]?$/.test(part.trim()))?parts:[line];
  });
  for(const line of lines){
    const trimmed=line.trim();if(!trimmed){notes.push(line);continue;}
    const matches=refs.filter(r=>r.label===trimmed||r.id===trimmed);
    if(c.type==="standards"){
      const code=trimmed.match(/^\[?(\d+[가-힣A-Za-z]+[0-9]+-[0-9]+)\]?(?=\s|$)/)?.[1];
      if(code&&!matches.length)matches.push(...refs.filter(r=>r.label.startsWith("["+code+"] ")||r.label.startsWith(code+" ")));
    }
    if(matches.length===1){
      const ref=matches[0];if(!ids.includes(ref.id))ids.push(ref.id);
      // Preserve source wording if it differs from the registered description.
      const codeOnly=c.type==="standards"&&/^\[?\d+[가-힣A-Za-z]+[0-9]+-[0-9]+\]?$/.test(trimmed);
      if(trimmed!==ref.label&&trimmed!==ref.id&&!codeOnly)notes.push(line);
    }else notes.push(line);
  }
  return {ids,note:notes.join("\n")};
}
function dateRange(text:string,month:number|undefined,year:number|undefined,semester:number|undefined):CellValue{
  text=text.replace(/\b(\d{2})\/(\d{2})\/(\d{2})\b/g,"20$1/$2/$3").replace(/(\d{4})[./년-]\s*(\d{1,2})[./월-]\s*(\d{1,2})(?:일|\.)?/g,
    (_,y,m,d)=>[y,m.padStart(2,"0"),d.padStart(2,"0")].join("-"))
    .replace(/(\d{1,2})[월.]\s*(\d{1,2})(?:일|\.)?/g,"$1/$2");
  const iso=text.match(/^(\d{4}-\d{2}-\d{2})(?:\s*[~～–]\s*(\d{4}-\d{2}-\d{2}))?$/);
  if(iso)return {start:iso[1],end:iso[2]??iso[1]};
  const parts=text.match(/^(?:(\d{1,2})\/)?(\d{1,2})(?:\s*[~～–]\s*(?:(\d{1,2})\/)?(\d{1,2}))?$/);
  if(!parts||!year)throw new Error("날짜는 YYYY-MM-DD 또는 월/일~월/일 형식으로 입력하세요.");
  const sm=parts[1]?Number(parts[1]):month,sd=Number(parts[2]),ed=Number(parts[4]??parts[2]);
  if(!sm)throw new Error("일자 범위를 해석하려면 같은 행의 월을 먼저 입력하세요.");
  const em=parts[3]?Number(parts[3]):ed<sd?sm%12+1:sm;
  const sy=year+(semester===2&&sm<=2?1:0),ey=sy+(em<sm?1:0);
  const fmt=(y:number,m:number,d:number)=>[y,String(m).padStart(2,"0"),String(d).padStart(2,"0")].join("-");
  return {start:fmt(sy,sm,sd),end:fmt(ey,em,ed)};
}
export function convert(text:string,c:TableColumn,type:ColumnType,month:number|undefined,opts:ClipboardOptions):CellValue{
  const trimmed=text.trim();if(!trimmed)return type.empty();
  switch(type.editor){
    case "text":return text;
    case "number":{
      const normalized=trimmed.replace(c.type==="month"?/월$/:c.type==="week"?/주$/:c.type==="hours"?/(?:시간|차시)$/:/$^/,"").trim();
      if(/^[+-]?\d{1,3}(,\d{3})+(\.\d+)?$/.test(normalized))return Number(normalized.replaceAll(",",""));
      if(!/^[+-]?(?:\d+(?:\.\d+)?|\.\d+)$/.test(normalized))throw new Error("숫자를 입력하세요.");
      return Number(normalized);
    }
    case "date":{const range=dateRange(trimmed,month,opts.academicYear,opts.semester);if(typeof range==="object"&&range&&"start" in range&&range.start===range.end)return range.start;throw new Error("하나의 날짜를 입력하세요.");}
    case "range":return dateRange(trimmed,month,opts.academicYear,opts.semester);
    case "checkbox":if(/^(예|true|1|✓|☑)$/i.test(trimmed))return true;else if(/^(아니오|false|0|☐)$/i.test(trimmed))return false;throw new Error("예/아니오 값을 입력하세요.");
    case "select":return parseChoices(c.id==="home"&&c.name==="담임 학급"?trimmed.replace(/(\d)학년\s*(\d+)반/g,"$1-$2").replace(/\b([123])0?(\d{1,2})\b(?!-)/g,(m,g,n)=>m.length===3?g+"-"+Number(n):m):trimmed,c);
    case "reference": {
      if(c.type==="lab-person"){
        const people=(opts.references?.[c.type]??[]) as readonly (ReferenceOption & {name?:string;active?:boolean;leave?:boolean})[];
        const matches=people.filter(p=>(p.active||p.leave&&c.name==="성명")&&(p.name===trimmed||p.label.replace(/\s/g,"")===trimmed.replace(/\s/g,"")));
        if(matches.length===1)return {ids:[matches[0].id],note:""};
        if(matches.length>1)throw Error("동명이인입니다. 목록에서 과목을 확인하고 선택하세요.");
        if(c.name==="성명"&&!people.some(p=>p.name===trimmed||p.label===trimmed))return {ids:[],note:trimmed};
        throw Error("재직 명부에서 찾을 수 없어요. 교직원 관리에서 추가하거나 성명을 확인하세요.");
      }
      return referencesFromText(text,c,opts.references?.[c.type]??[]);
    }
  }
}
export function pasteRectangle(table:DynamicTable,start:Position,matrix:string[][],opts:ClipboardOptions={},local?:{type:string;value?:CellValue}[][]):DynamicTable{
  const registry=opts.registry??defaultColumnRegistry;
  if(!matrix.length||start.row<0||start.column<0||start.column>=table.columns.length||start.row>table.rows.length)throw new Error("붙여넣을 셀을 선택하세요.");
  if(matrix.some(r=>start.column+r.length>table.columns.length))throw new Error("붙여넣기 범위가 현재 열을 초과합니다. 열 순서와 개수를 확인하세요.");
  if(start.row+matrix.length>500)throw new Error("최대 500개 행까지 작성할 수 있습니다.");
  let next=table;
  while(next.rows.length<start.row+matrix.length){if(!opts.allowRows||!opts.newId)throw new Error("붙여넣기 범위에 빈 행이 부족합니다.");next=addRow(next,opts.newId());}
  const monthCol=next.columns.findIndex(c=>c.type==="month");
  // Validate all cells before committing any change; process month first for date ranges.
  for(let i=0;i<matrix.length;i++){
    const r=next.rows[start.row+i];const indices=matrix[i].map((_,j)=>j).sort((a,b)=>Number(start.column+b===monthCol)-Number(start.column+a===monthCol));
    let month=monthCol>=0?r.cells[next.columns[monthCol].id]:undefined;
    const cells={...r.cells};
    for(const j of indices){
      const c=next.columns[start.column+j],type=registry.get(c.type);
      try{
        if(!type||type.version!==c.typeVersion)throw new Error("지원되지 않는 열 유형입니다.");
        const source=local?.[i%local.length],cached=source?.[j%source.length];
        const value=cached?.type===c.type&&cached.value!==undefined?structuredClone(cached.value):convert(matrix[i][j],c,type,typeof month==="number"?month:undefined,opts);
        if(!type.valid(value,c.options)||typeof value==="string"&&value.length>15000||isReference(value)&&(value.ids.length>100||value.note.length>15000)||Array.isArray(value)&&(value.length>100||value.some(v=>v.length>300)))throw new Error("셀의 유형 또는 길이를 확인하세요.");
        cells[c.id]=value;if(start.column+j===monthCol)month=value;
      }catch(e){throw new Error((start.row+i+1)+"행 · "+c.name+": "+(e instanceof Error?e.message:"입력 오류"));}
    }
    next={...next,rows:next.rows.map((row,index)=>index===start.row+i?{...row,cells}:row)};
  }
  return next;
}
export function clearRectangle(table:DynamicTable,area:Rectangle,registry=defaultColumnRegistry):DynamicTable{
  return {...table,rows:table.rows.map((row,i)=>{
    if(i<area.top||i>area.bottom)return row;
    const cells={...row.cells};
    for(const c of table.columns.slice(area.left,area.right+1))if(registry.get(c.type)?.version===c.typeVersion)delete cells[c.id];
    return {...row,cells};
  })};
}
export function fillDown(table:DynamicTable,area:Rectangle,registry=defaultColumnRegistry):DynamicTable{
  return area.top===area.bottom?table:extendSeries(table,{...area,bottom:area.top},area,{registry},false);
}

// The source rectangle stays immutable, even when extending it in place.
export function extendSeries(table:DynamicTable,source:Rectangle,target:Rectangle,opts:ClipboardOptions={},series=true){
  const registry=opts.registry??defaultColumnRegistry;
  const height=source.bottom-source.top+1,width=source.right-source.left+1;
  const rows=table.rows.map((row,i)=>{
    if(i<target.top||i>target.bottom)return row;
    const cells={...row.cells};
    for(let j=target.left;j<=target.right;j++){
      if(i>=source.top&&i<=source.bottom&&j>=source.left&&j<=source.right)continue;
      const col=table.columns[j],from=table.columns[source.left+(j-source.left)%width];
      const first=table.rows[source.top].cells[from.id],second=table.rows[source.top+1]?.cells[from.id];
      let value=table.rows[source.top+(i-source.top)%height].cells[from.id];
      const type=registry.get(col.type);
      if(!type||type.version!==col.typeVersion)throw Error("열 유형을 확인하세요.");
      if(series&&height===2&&typeof first==="number"&&typeof second==="number"&&i>source.bottom)
        value=Number((first+(second-first)*(i-source.top)).toPrecision(14));
      if(series&&from.type==="month"&&i>source.bottom&&height===2&&typeof value==="number")value=(value-1+1200)%12+1;
      if(series&&height===2&&i>source.bottom){
        const shift=(a:string,b:string)=>new Date(Date.parse(a)+(Date.parse(b)-Date.parse(a))*(i-source.top)).toISOString().slice(0,10);
        if(from.type==="date"&&typeof first==="string"&&first&&typeof second==="string"&&second)value=shift(first,second);
        if(from.type==="range"&&first&&second&&isRange(first)&&isRange(second)&&first.start&&first.end&&second.start&&second.end)
          value={start:shift(first.start,second.start),end:shift(first.end,second.end)};
      }
      if(series&&height===1&&from.type==="date"&&typeof first==="string"&&first&&i>source.bottom){
        const date=new Date(first+"T00:00:00Z");
        date.setUTCDate(date.getUTCDate()+i-source.top);
        value=date.toISOString().slice(0,10);
      }
      if(value===undefined){delete cells[col.id];continue;}
      if(from.type!==col.type){
        const month=table.columns.find(c=>c.type==="month");
        const m=month&&cells[month.id];
        value=convert(cellText(from,value,opts.references?.[from.type],registry),col,type,typeof m==="number"?m:undefined,opts);
      }
      if(!type.valid(value,col.options))throw Error((i+1)+"행 · "+col.name+"에 채울 수 없는 값입니다.");
      cells[col.id]=structuredClone(value);
    }
    return {...row,cells};
  });
  return {...table,rows};
}

export function pasteTarget(start:Rectangle,matrix:string[][],repeat:boolean){
  const height=matrix.length,width=matrix.reduce((max,row)=>Math.max(max,row.length),0);
  if(!width)throw Error("붙여넣을 내용이 없습니다.");
  const normalized=matrix.every(row=>row.length===width)?matrix:matrix.map(row=>row.length===width?row:[...row,...Array<string>(width-row.length).fill("")]);
  const h=repeat&&start.bottom>start.top?start.bottom-start.top+1:height;
  const w=repeat&&start.right>start.left?start.right-start.left+1:width;
  if(h%height||w%width)throw Error("선택한 칸 수가 복사한 범위의 배수가 아닙니다. 시작할 한 칸을 선택하세요.");
  return {area:{top:start.top,left:start.left,bottom:start.top+h-1,right:start.left+w-1},
    values:Array.from({length:h},(_,i)=>Array.from({length:w},(_,j)=>normalized[i%height][j%width]))};
}

export function moveBlock<T>(items:T[],start:number,end:number,to:number){
  const next=items.slice();
  const moved=next.splice(start,end-start+1);
  next.splice(to,0,...moved);
  return next;
}

export function selectionCount(areas:Rectangle[]){
  const cells=new Set<number>();
  for(const a of areas)for(let i=a.top;i<=a.bottom;i++)for(let j=a.left;j<=a.right;j++)cells.add(i*60+j);
  return cells.size;
}
