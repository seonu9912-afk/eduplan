import type {IStyleData} from "@univerjs/core";
import {custom} from "./structure";
import {autonomous,type Plan,sections,summary} from "./plan";

export type Span={startRow:number;endRow:number;startColumn:number;endColumn:number};
export type GridLayout={
  markers?:(row:number,col:number)=>{marks:import("./marks").Mark[];locked:boolean}|undefined;
  rowHeight?:number;
  heads:string[][]; heights:number[]; spans:Span[]; freeze:number;
  style:(i:number,j:number)=>IStyleData;
  lists?:{row:number;col:number;length:number;choices:string[]}[];
};
export function span(startRow:number,startColumn:number,endRow=startRow,endColumn=startColumn){
  return {startRow,startColumn,endRow,endColumn};
}
const line={s:1,cl:{rgb:"#ADB8C7"}} as const;
const strong={s:8,cl:{rgb:"#75879D"}} as const;
export function paint(rgb:string,bold:boolean,left=false,top=false,skip=false,thin=false):IStyleData{
  const divider=thin?{...strong,s:1 as const}:strong;
  return {fs:11,ht:2,vt:2,bl:bold?1:0,tb:3,cl:{rgb:"#23364C"},bg:{rgb},
    bd:{t:top?divider:line,l:left?divider:line,r:line,b:line,...(skip?{bl_tr:line}:{})}};
}

export function planLayout(table:Plan):GridLayout{
  const columns=table.columns.filter(c=>!custom(c.id));
  const rows=table.rows.slice(0,table.rows.findIndex(r=>r.id==="sum-count")+1);
  const parts=sections(table);
  const idx=(key:string)=>columns.findIndex(c=>c.id===key);
  const f=idx("hf");
  const heads=Array.from({length:3},()=>columns.map(()=>""));
  const spans:Span[]=[];
  function title(i:number,j:number,text:string,end=i,right=j){
    heads[i][j]=text;
    if(end>i||right>j)spans.push(span(i,j,end,right));
  }
  title(0,0,"구분",1,2);
  for(let j=0;j<3;j++)title(2,j,columns[j].name);
  title(0,3,"기준\n시수",2);
  for(const j of [4,6]){
    title(0,j,columns[j].options.appearance!.group!,0,j+1);
    for(const k of [j,j+1])title(1,k,columns[k].name,2);
  }
  const starts=[0,2,4].map(i=>idx("h"+i));
  for(const j of starts){
    const free=j+4===f;
    title(0,j,columns[j].options.appearance!.group!,0,j+(free?6:3));
    if(free){
      title(1,j,"학기제",1,j+3);
      title(1,f,"자유학기제",1,f+2);
    }
    for(let k=j;k<j+(free?7:4);k++)title(free?2:1,k,columns[k].name,2);
  }
  rows.forEach((row,i)=>{
    const y=i+3;
    if(summary(row.id)){
      spans.push(span(y,0,y,row.id==="weeks"?7:2));
      if(["sum-effective","sum-count"].includes(row.id))spans.push(span(y,3,y,7));
      if(row.id==="weeks"||row.id==="sum-count"){
        for(let k=0;k<6;k++){const j=idx("h"+k);spans.push(span(y,j,y,j+1));}
        spans.push(span(y,f,y,f+2));
      }
    }
  });
  const boundaries=new Set([0,3,4,6,...starts,f]);
  // Keep the left caption together, but never cover a user cell in the hours area.
  const positions=table.columns.map(c=>columns.indexOf(c));
  const projected:Span[]=[];
  for(const m of spans){
    const start=positions.indexOf(m.startColumn),end=positions.indexOf(m.endColumn);
    if(m.startColumn===0){
      projected.push(span(m.startRow,start,m.endRow,end));
      continue;
    }
    for(let left=start;left<=end;left++){
      if(positions[left]<0)continue;
      let right=left;
      while(right<end&&positions[right+1]>=0)right++;
      if(right>left||m.endRow>m.startRow)projected.push(span(m.startRow,left,m.endRow,right));
      left=right;
    }
  }
  return {heads:heads.map(line=>positions.map(j=>line[j]??"")),heights:[40,26,40],spans:projected,
    freeze:positions.indexOf(2)+1,style(i,column){
    const j=positions[column];
    if(j<0)return {};
    if(i>=3&&!rows[i-3])return {};
    const row=rows[i-3],id=row?.id??"",key=columns[j].id;
    const free=j===6||j===7||j>=f&&j<=f+2;
    const total=id==="sum-total",sum=summary(id),weeks=id==="weeks";
    const skip=(parts.get(id)==="free"||id==="sum-free")&&
        (/^[hw]\d$/.test(key)||["regular","diff","delta"].includes(key))||
      id==="sum-adjusted"&&j>=3&&!(j>=f&&j<f+3)||id==="sum-effective"&&j>=f&&j<f+3;
    const computed=["regular","applied","change","diff","delta"].includes(key);
    const bg=i<3?(free?"#D5E5F8":i?"#E5E9EF":"#D5DAE2"):
      weeks?"#F1F4F8":total?"#B9CDE7":sum?"#DCE6F2":j<2?"#F1F3F6":
      key==="name"&&parts.get(id)==="subjects"&&autonomous(table,row)?"#D7F2E5":key==="delta"&&!skip&&row?.cells.delta?"#FCE4CD":computed?"#E8F0FA":free?"#EFF5FC":"#FFFFFF";
    const result=paint(bg,i<3||sum,boundaries.has(j),sum||!!row?.cells.group,skip,true);
    if(weeks&&j>=8)result.n={pattern:'0"주"'};
    if(skip)result.n={pattern:";;;"};
    return result;
  }};
}
