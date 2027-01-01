import type {Plan} from "./timetable";
import {fixedSheet,type DynamicTable} from "../dynamic-table";
import {span,paint,type GridLayout} from "./layout";
import {days,groups,type Model,type Semester,type Unit} from "./planner.js";
export const sections=["기본 설정","수업 배당","편성 조건","시간표 편성","시간표 확인","편성 점검"];
export const sheets=[[],["전체","1학년","2학년","3학년"],["수업 구성","특별실 관리","교과별 조건"],["교사별","학급별","특별실별","구성별"],["교사별","학급별","특별실별","구성별"],[]];
export function numeric(text:string,max=40,min=0){
 const n=Number(text);
 if(!/^\d*$/.test(text)||n<min||n>max)throw Error(min+"~"+max+" 사이의 정수를 입력하세요.");
 return n;
}
export function workbook(s:Semester,m:Model,page:number,tab:number){
 const key=page+"-"+tab+(page===1&&s.extra?"-extra":""), title=sheets[page][tab];
 const heads:string[][]=[[]],spans:GridLayout["spans"]=[],widths:number[]=[];
 type Value=string|number;
 let data:Value[][]=[],freeze=1;
 let locked=(i:number,j:number)=>i<0||j<0;
 let apply: (draft:Semester,engine:Model,read:(i:number,j:number)=>string)=>void=()=>{};
 const labels=[m.teachers,groups,s.rooms.map(x=>x[0]),Object.keys(m.results).map(x=>x.slice(1))][tab]??[];
 function related(u:Unit,i:number){
  return [u.ts,u.gs.map(g=>groups[g]),u.rooms,[u.club]][tab]?.includes(labels[i]);
 }
 const occupied=new Map<number,Unit[]>();
 for(const u of m.units){
  const k=s.plan[u.id];if(k==null)continue;
  occupied.set(k,[...occupied.get(k)??[],u]);
 }
 const bucket=(i:number,j:number)=>(occupied.get(m.slots[j-1])??[]).filter(u=>related(u,i));
 if(page===1){
  const indexes=[0,1,2].filter(g=>!tab||tab===g+1);
  const cols=indexes.flatMap(g=>[2*g,2*g+1,...s.extra?[6+g]:[]]);
  const names=["교과군","교사명","과목명",...cols.map(g=>g>=6?"N+1":g%2+1+"반"),"배당계","교사계","비고"];
  freeze=3;
  heads[0]=names.map((v,i)=>i<3||i>=3+cols.length?v:"");
  heads.push(names.map((v,i)=>heads[0][i]?"":v));
  names.forEach((_,i)=>{if(heads[0][i])spans.push(span(0,i,1,i));});
  indexes.forEach(g=>{const j=3+cols.indexOf(2*g);heads[0][j]=g+1+"학년";spans.push(span(0,j,0,j+(s.extra?2:1)));});
  widths.push(94,94,106,...cols.map(()=>54),75,75,150);
  data=s.rows.map(r=>[r.area??"",r.t,r.s,...cols.map(g=>r.h[g]||""),r.h.reduce((a,b)=>a+b,0),m.units.filter(u=>u.ts.includes(r.t)).length,r.memo]);
  ["학급 이수","기준 시수","차이"].forEach((v,i)=>data.push(["",v,"",...cols.map(g=>g>=6?"":[m.classSum(g),m.amount(g>>1),m.classSum(g)-m.amount(g>>1)][i])]));
  locked=(i,j)=>i>=s.rows.length||j===cols.length+3||j===cols.length+4;
  apply=(d,_,read)=>{
   d.rows.forEach((r,i)=>{
    r.area=read(i,0);r.t=read(i,1);r.s=read(i,2);r.memo=read(i,cols.length+5);
    if(r.t in Object.prototype||!r.t||!r.s)throw Error("교사명과 과목명을 확인하세요.");
    if(r.t!==s.rows[i].t&&d.ban[s.rows[i].t])throw Error("교사별 조건을 먼저 초기화하세요.");
    cols.forEach((g,j)=>r.h[g]=numeric(read(i,j+3),99));
   });
   if(new Set(d.rows.map(r=>JSON.stringify([r.s,r.t]))).size!==d.rows.length)throw Error("같은 교사와 과목이 중복됩니다.");
  };
 }else if(page===2&&tab===0){
  heads[0]=["ID",...Array.from({length:s.cols},(_,j)=>"수업 "+(j+1)),"구성 결과"];
  widths.push(78,...Array(s.cols).fill(178),185);
  data=s.rules.map(r=>[r.id,...Array.from({length:s.cols},(_,j)=>m.options[r.a[j]]??""),m.results["@"+r.id]?.text??""]);
  locked=(_,j)=>j===s.cols+1;
  apply=(d,engine,read)=>{
   const ids=d.rules.map((_,i)=>read(i,0));
   const renamed=new Map(s.rules.map((r,i)=>["@"+r.id,"@"+ids[i]]));
   const rename=(k:string)=>renamed.get(k)??k;
   d.rules.forEach((r,i)=>{
    if(!/^[가-힣A-Za-z0-9_-]+$/.test(ids[i]))throw Error("수업 ID를 확인하세요.");
    r.id=ids[i];r.a=Array.from({length:d.cols},(_,j)=>rename(engine.resolve(read(i,j+1))));
   });
   d.roomRules.forEach(r=>r.key=rename(r.key));
  };
 }else if(page===2&&tab===1){
  const lists=s.rooms.map(([room])=>s.roomRules.filter(x=>x.room===room));
  heads.push([]);
  freeze=0;
  s.rooms.forEach(([name,c],j)=>{
   heads[0].push(name+" · 동시 "+c+" · "+lists[j].reduce((a,x)=>a+x.n,0)+"시수","");
   heads[1].push("과목·학급","시수");spans.push(span(0,j*2,0,j*2+1));widths.push(180,62);
  });
  data=Array.from({length:Math.max(35,...lists.map(a=>a.length+1))},(_,i)=>lists.flatMap(a=>[m.options[a[i]?.key]??"",a[i]?.n??""]));
  apply=(d,engine,read)=>{
   d.roomRules=[];
   d.rooms.forEach(([room],j)=>data.forEach((_,i)=>{
    const k=engine.resolve(read(i,2*j));if(!k)return;
    const n=read(i,2*j+1);
    d.roomRules.push({room,key:k,n:n?numeric(n,99,1):engine.roomUnits(k).length});
   }));
  };
 }else if(page===2){
  freeze=0;
  heads[0]=Array.from({length:s.cols},(_,i)=>"교과 "+(i+1));
  data=Array.from({length:Math.max(24,s.similar.length+1)},(_,i)=>s.similar[i]??[]);
  apply=(d,_,read)=>{
   d.similar=data.map((_,i)=>Array.from(new Set(heads[0].map((_,j)=>read(i,j)).filter(Boolean))));
   for(const v of d.similar.flat())if(!s.rows.some(r=>r.s===v))throw Error("배당표에 없는 과목입니다. "+v);
  };
 }else if(page===3||page===4){
  heads[0]=[title,...m.slots.map(k=>k%20?"":days[Math.floor(k/20)]+"요일")];
  heads.push(["",...m.slots.map(k=>String(k%20+1))]);
  spans.push(span(0,0,1,0));
  if(s.periods>1)days.slice(0,s.nd).forEach((_,d)=>spans.push(span(0,d*s.periods+1,0,(d+1)*s.periods)));
  widths.push(120,...m.slots.map(()=>61));
  data=labels.map((name,i)=>[name,...m.slots.map((k,j)=>bucket(i,j+1).map(u=>(s.pins[u.id]?"◆":"")+u.ss.join("/")+"\n"+(tab===1?u.ts:u.gs.map(g=>groups[g])).join(",")).join(" / ")||(tab===1?s.off[i>>1][k]:tab===0?["","불가","기피"][s.ban[name]?.[k]]:"")||"")]);
  locked=()=>true;
 }
 const cols=heads[0].map((name,j)=>({id:"c"+j,name:heads.at(-1)?.[j]||name||String(j+1),width:widths[j]??124}));
 const table={...fixedSheet(cols,data.map((values,i)=>({id:String(i),cells:Object.fromEntries(cols.map((c,j)=>[c.id,values[j]??""]))})))};
 Object.assign(table,s.styles[key]);
 if(page>=3&&data.length&&!s.styles[key]?.sizes)Object.assign(table,{sizes:{rows:Object.fromEntries(data.map((_,i)=>[i+2,43])),cols:{}}});
 const grid:GridLayout={heads,freeze,spans,heights:heads.map(()=>29),style:(i,j)=>{
  const r=i-heads.length;
  if(r>=data.length)return {};
  const bg=r<0?"#DBE3ED":(page===3||page===4)&&j?bucket(r,j)[0]?.color:undefined;
  return paint(bg??(locked(r,j)?"#EFF4FA":"#FFFFFF"),r<0,false,false,false,true);
 }};
 function update(d:Semester,engine:Model,next:DynamicTable){
  const {columns,rows,...style}=next;
  d.styles[key]=style;
  apply(d,engine,(i,j)=>String(rows[i]?.cells[columns[j]?.id]??"").trim());
 }
 return {key,title,table,grid,locked,update,bucket,related};
}
export function managementPlan(s:Semester,m:Model):Plan{
 if(s.periods>7||s.nd>5)throw Error("시간표 관리는 현재 월~금 7교시까지만 지원합니다. 편성안은 그대로 유지됩니다.");
 const slot=(k:number)=>Math.floor(k/20)*7+k%20;
 const items:Plan["items"]=[];
 for(const u of m.units){
  const first=u.gs[0];
  u.src.forEach(([i,g],index)=>{
   const r=s.rows[i];
   items.push({id:u.id+"-"+i+"-"+g,slot:slot(s.plan[u.id]),group:g<6?groups[g]:groups[first],
    subject:r.s+(g>=6?" (N+1)":""),teacher:r.t,club:u.club,room:u.rooms[index]??"",
    link:u.src.length>1?u.id:undefined,color:u.color,fixed:!!s.pins[u.id]||u.src.length>1});
  });
 }
 groups.forEach((group,g)=>{
  for(const k of m.slots){
   const name=s.off[g>>1][k];
   if(name&&name!=="–")items.push({id:"common-"+g+"-"+k,slot:slot(k),subject:name,group,teacher:"",club:"",room:"",fixed:true});
  }
 });
 if(m.units.some(u=>u.rooms.length>u.src.length))throw Error("한 수업에 지정된 복수 특별실을 관리 화면에서 모두 표시할 수 없습니다.");
 return {items,roster:{teacher:m.teachers,group:groups,room:s.rooms.map(x=>x[0]),club:Array.from(new Set(items.map(l=>l.club).filter(Boolean)))}};
}
