import type {Plan} from "./timetable";
import {fixedSheet,type DynamicTable} from "../dynamic-table";
import {span,paint,type GridLayout} from "./layout";
import {conditionMarks,unitMarks} from "./marks";
import {days,groups,type Model,type Semester,type Unit} from "./planner.js";
export const sections=["기본 설정","수업 배당","편성 조건","시간표 편성","시간표 확인"];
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
 const lists:NonNullable<GridLayout["lists"]>=[];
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
  const names=["교사명","과목명",...cols.map(g=>g>=6?"N+1":g%2+1+"반"),"과목계","교사계","비고"];
  freeze=2;
  heads[0]=names.map((v,i)=>i<2||i>=2+cols.length?v:"");
  heads.push(names.map((v,i)=>heads[0][i]?"":v));
  names.forEach((_,i)=>{if(heads[0][i])spans.push(span(0,i,1,i));});
  indexes.forEach(g=>{const j=2+cols.indexOf(2*g);heads[0][j]=g+1+"학년";spans.push(span(0,j,0,j+(s.extra?2:1)));});
  widths.push(90,96,...cols.map(()=>54),75,75,150);
  data=s.rows.map(r=>[r.t,r.s,...cols.map(g=>r.h[g]||""),r.h.reduce((a,b)=>a+b,0),m.units.filter(u=>u.ts.includes(r.t)).length,r.memo]);
  for(let start=0,end=0;start<s.rows.length;start=end){
   end=start+1;
   while(s.rows[start].t&&end<s.rows.length&&s.rows[end].t===s.rows[start].t)end++;
   if(end>start+1)for(const j of [0,cols.length+3])spans.push(span(start+2,j,end+1,j));
  }
  ["학급 이수","기준 시수","차이"].forEach((v,i)=>data.push([v,"",...cols.map(g=>g>=6?"":[m.classSum(g),m.amount(g>>1),m.classSum(g)-m.amount(g>>1)][i])]));
  for(const [col,choices] of [m.teachers,[...new Set(s.rows.map(r=>r.s).filter(Boolean))]].entries())
   if(s.rows.length&&choices.length)lists.push({row:0,col,length:s.rows.length,choices});
  locked=(i,j)=>i>=s.rows.length||j===cols.length+2||j===cols.length+3;
  apply=(d,_,read)=>{
   d.rows.forEach((r,i)=>{
    r.t=read(i,0);r.s=read(i,1);r.memo=read(i,cols.length+4);
    if(i>0&&s.rows[i].t&&s.rows[i-1].t===s.rows[i].t&&r.t===s.rows[i].t)r.t=d.rows[i-1].t;
    if(r.t in Object.prototype)throw Error("교사명과 과목명을 확인하세요.");
    if(r.t!==s.rows[i].t&&d.ban[s.rows[i].t]&&!d.rows.some(x=>x.t===s.rows[i].t))throw Error("교사별 조건을 먼저 초기화하세요.");
    cols.forEach((g,j)=>r.h[g]=numeric(read(i,j+2),99));
   });
   const filled=d.rows.filter(r=>r.t&&r.s);
   if(d.rows.some(r=>(!r.t||!r.s)&&r.h.some(Boolean))||new Set(filled.map(r=>JSON.stringify([r.s,r.t]))).size!==filled.length)throw Error("같은 교사와 과목이 중복됩니다.");
  };
 }else if(page===2&&tab===0){
  heads[0]=["ID",...Array.from({length:s.cols},(_,j)=>"수업 "+(j+1)),"구성 결과"];
  widths.push(78,...Array(s.cols).fill(178),185);
  data=s.rules.map(r=>[r.id,...Array.from({length:s.cols},(_,j)=>m.options[r.a[j]]??""),m.results["@"+r.id]?.text??""]);
  const choices=Object.entries(m.options).filter(([key])=>!key.startsWith("@")).map(([,v])=>v);
  s.rules.forEach((r,i)=>{
   const available=choices.slice();
   for(let col=1;col<=s.cols;col++)lists.push({row:i,col,length:1,choices:available});
   if(m.results["@"+r.id])choices.push(r.id);
  });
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
  const roomLists=s.rooms.map(([room])=>s.roomRules.filter(x=>x.room===room));
  freeze=0;
  const count=s.rooms.length+1;
  const capacity=m.slots.filter(k=>s.off.some(o=>!o[k])).length;
  data=Array.from({length:4+Math.max(35,...roomLists.map(a=>a.length+1))},()=>[]);
  for(let j=0;j<count;j++){
   const [name,c]=s.rooms[j]??["",1],list=roomLists[j]??[];
   heads[0].push("","");spans.push(span(0,j*2,0,j*2+1));widths.push(158,76);
   if(name)lists.push({row:4,col:2*j,length:data.length-4,choices:Object.values(m.options)});
   data[0].push(name,"");
   data[1].push("동시 수업 수",c);
   data[2].push("배정 시수",list.reduce((n,x)=>n+x.n,0)+" / "+capacity*c);
   data[3].push("과목·학급","시수");
   for(let i=4;i<data.length;i++)data[i].push(m.options[list[i-4]?.key]??"",list[i-4]?.n??"");
  }
  locked=(i,j)=>i===0?!!(j%2):i===1?!(j%2):i===2||i===3;
  apply=(d,engine,read)=>{
   d.roomRules=[];d.rooms=[];
   for(let j=0;j<count;j++){
    const room=read(0,2*j);
    if(!room){
     if(s.rooms[j]||data.some((_,i)=>i>=4&&(read(i,2*j)||read(i,2*j+1)))||read(1,2*j+1)!=="1")throw Error("1행에 특별실 이름을 입력하세요.");
     continue;
    }
    if(d.rooms.some(([n])=>n===room))throw Error("특별실 이름이 중복됩니다.");
    d.rooms.push([room,numeric(read(1,2*j+1),30,1)]);
    for(let i=4;i<data.length;i++){
     const k=engine.resolve(read(i,2*j)),n=read(i,2*j+1);
     if(!k){if(n)throw Error("과목·학급을 입력하세요.");continue;}
     d.roomRules.push({room,key:k,n:n?numeric(n,99,1):engine.roomUnits(k).length});
    }
   }
  };
 }else if(page===2){
  freeze=0;
  heads[0]=Array.from({length:s.cols},(_,i)=>"교과 "+(i+1));
  data=Array.from({length:Math.max(24,s.similar.length+1)},(_,i)=>s.similar[i]??[]);
  const subjects=Array.from(new Set(s.rows.map(r=>r.s)));
  heads[0].forEach((_,col)=>lists.push({row:0,col,length:data.length,choices:subjects}));
  apply=(d,_,read)=>{
   d.similar=data.slice(0,bodyHeight).map((_,i)=>Array.from(new Set(heads[0].slice(0,bodyWidth).map((_,j)=>read(i,j)).filter(Boolean))));
   for(const v of d.similar.flat())if(!s.rows.some(r=>r.s===v))throw Error("배당표에 없는 과목입니다. "+v);
  };
 }else if(page===3||page===4){
  heads[0]=[title,...m.slots.map(k=>k%20?"":days[Math.floor(k/20)]+"요일")];
  heads.push(["",...m.slots.map(k=>String(k%20+1))]);
  spans.push(span(0,0,1,0));
  if(s.periods>1)m.slots.filter(k=>k%20===0).forEach((_,d)=>spans.push(span(0,d*s.periods+1,0,(d+1)*s.periods)));
  widths.push(120,...m.slots.map(()=>55));
  data=labels.map((name,i)=>[name,...m.slots.map((k,j)=>{
   const units=bucket(i,j+1);
   if(!units.length)return tab===1?(s.off[i>>1][k]==="–"?"수업\n없음":s.off[i>>1][k]||""):"";
   return units.map(u=>{
    const detail=tab===1?u.ts:u.gs.map(g=>groups[g]);
    return [u.ss.join("/"),...detail].join("\n");
   }).join("\n");
  })]);
  locked=()=>true;
 }
 const roomSheet=page===2&&tab===1;
 const bodyWidth=heads[0].length,bodyHeight=data.length;
 const mainLock=locked;
 const outside=(i:number,j:number)=>i>=bodyHeight||j>=bodyWidth;
 locked=(i,j)=>!outside(i,j)&&mainLock(i,j);
 if(page>=1&&page<=4){
  const width=Math.max(26,bodyWidth+5),height=Math.max(50,bodyHeight+8);
  for(const h of heads)while(h.length<width)h.push("");
  while(data.length<height)data.push([]);
  for(let i=0;i<height;i++)for(let j=0;j<width;j++)if(outside(i,j))
    data[i][j]=s.notes?.[key]?.[i+","+j]??"";
 }
 const cols=heads[0].map((name,j)=>({id:"c"+j,name:heads.at(-1)?.[j]||name||String(j+1),width:widths[j]??124}));
 const table={...fixedSheet(cols,data.map((values,i)=>({id:String(i),cells:Object.fromEntries(cols.map((c,j)=>[c.id,values[j]??""]))})))};
 Object.assign(table,s.styles[key]);
 if(roomSheet)heads.length=0;
 if(page>=3&&data.length&&!s.styles[key]?.sizes)Object.assign(table,{sizes:{rows:Object.fromEntries(data.map((_,i)=>[i+2,data[i].some(v=>String(v).split("\n").length>2)?62:43])),cols:{}}});
 const grid:GridLayout={rowHeight:page>=3?60:undefined,
  markers:page<3?undefined:(i,j)=>{
   if(i<0||j<1||outside(i,j))return;
   const units=bucket(i,j),teacher=tab===0?labels[i]:undefined;
   const marks=units.flatMap(u=>unitMarks(s,u,teacher));
   if(teacher&&!units.length)marks.push(...conditionMarks(s.ban[teacher]?.[m.slots[j-1]]));
   return {marks:[...new Set(marks)],locked:units.some(u=>s.pins[u.id])};
  },heads,lists,freeze,spans,heights:heads.map(()=>29),style:(i,j)=>{
  const r=i-heads.length;
  if(outside(r,j))return r<0?{bg:{rgb:"#FFFFFF"}}:{};
  if(page===1&&heads[1][j]==="N+1"&&i>0)return paint(r<0?"#BCE6D1":r<s.rows.length?"#EDFAF2":"#DAF0E4",r<0,false,false,false,true);
  if(page===1&&heads[0][j]==="교사계")return {...paint(r<0?"#B9D5FF":"#E6F0FF",true,false,false,false,true),cl:{rgb:"#164EA7"}};
  if(roomSheet&&r<4)return paint(r===0||r===3?"#DBE3ED":"#FFFFFF",true);
  if(page>=3&&j){
   const style=paint(r<0?"#DBE3ED":"#FFFFFF",r<0);
   if(tab!==1&&j%s.periods===0&&style.bd)style.bd.r={s:1,cl:{rgb:"#5899e7"}};
   if(r>=0){
    style.fs=10;
    style.pd={t:12,b:0,l:0,r:0};
    if(tab===1&&s.off[r>>1]?.[m.slots[j-1]]==="–")style.bg={rgb:"#f1f5f9"};
    if(bucket(r,j).some(u=>unitMarks(s,u).includes("합")))style.cl={rgb:"#2563eb"};
   }
   return style;
  }
  const bg=r<0?"#DBE3ED":undefined;
  return paint(bg??(locked(r,j)&&(page<3||!j||!!data[r]?.[j])?"#EFF4FA":"#FFFFFF"),r<0,false,false,false,true);
 }};
 function update(d:Semester,engine:Model,next:DynamicTable){
  const {columns,rows,...style}=next;
  d.styles[key]=style;
  const notes=(d.notes??={})[key]??={};
  let changed=false;
  rows.forEach((row,i)=>columns.forEach(({id},j)=>{
   const v=row.cells[id]??"";
   if(v===table.rows[i]?.cells[id])return;
   if(!outside(i,j)){changed=true;return;}
   if(v==="")delete notes[i+","+j];else notes[i+","+j]=typeof v==="number"?v:String(v);
  }));
  if(changed)apply(d,engine,(i,j)=>String(rows[i]?.cells[columns[j]?.id]??"").trim());
 }
 return {key,title,table,grid,outside,locked,update,bucket,related};
}
export function managementPlan(s:Semester,m:Model):Plan{
 const {duration,start,rest,noon,lunch,periods,nd,weekdays,off,times}=s;
 const slot=(k:number)=>Math.floor(k/20)*periods+k%20;
 const items:Plan["items"]=[];
 for(const u of m.units){
  const extraLabel=u.gs.map(g=>groups[g]).join(", ");
  u.src.forEach(([i,g],index)=>{
   const r=s.rows[i];
   items.push({id:u.id+"-"+i+"-"+g,slot:slot(s.plan[u.id]),group:g<6?groups[g]:extraLabel,extra:g>=6,
    subject:r.s+(g>=6?" (N+1)":""),teacher:r.t,club:u.club,room:u.rooms[index]??"",
    link:u.src.length>1?u.id:undefined,pinned:!!s.pins[u.id],color:u.color,fixed:!!s.pins[u.id]||u.src.length>1});
  });
 }
 groups.forEach((group,g)=>{
  for(const k of m.slots){
   const name=s.off[g>>1][k];
   if(name&&name!=="–")items.push({id:"common-"+g+"-"+k,slot:slot(k),subject:name,group,teacher:"",club:"",room:"",fixed:true});
  }
 });
 if(m.units.some(u=>u.rooms.length>u.src.length))throw Error("한 수업에 지정된 복수 특별실을 관리 화면에서 모두 표시할 수 없습니다.");
 return {items,ban:s.ban,bell:{duration,start,rest,noon,lunch,periods,nd,weekdays,off,times},roster:{periods,dayCount:nd,capacity:Object.fromEntries(s.rooms),teacher:m.teachers,group:groups,room:s.rooms.map(x=>x[0]),club:Array.from(new Set(items.map(l=>l.club).filter(Boolean)))}};
}

// Allocation references encode row positions, including inside sorted block IDs.
export function allocationRows(d:Semester,index:number,count:number,remove=false){
 if(index<0||count<1||count>500)throw Error("배당 행을 선택하세요.");
 index=Math.min(index,d.rows.length);
 if(remove&&index+count>d.rows.length)throw Error("배당 행만 선택하세요.");
 const shift=(r:number)=>r<index?r:remove?r<index+count?-1:r-count:r+count;
 function ref(key:string){
  if(!key||key.startsWith("@"))return key;
  const [r,c]=key.split(":"),next=shift(+r);
  return next<0?"":next+":"+c;
 }
 const block=(id:string)=>{
  const [src,...rest]=id.split("-"),keys=src.split("_").map(ref);
  return keys.includes("")?"":[keys.sort().join("_"),...rest].join("-");
 };
 for(const r of d.rules)r.a=r.a.map(ref);
 d.roomRules=d.roomRules.filter(r=>!!(r.key=ref(r.key)));
 function moved<T>(map:Record<string,T>){
  return Object.fromEntries(Object.entries(map).map(([k,v])=>[block(k),v] as const).filter(([k])=>k));
 }
 d.plan=moved(d.plan);d.pins=moved(d.pins);d.manual=moved(d.manual);d.flexRoom=moved(d.flexRoom??{});
 d.ok=Object.fromEntries(Object.entries(d.ok).flatMap(([key,v])=>{
  const w=JSON.parse(key);w[2]=block(w[2]);return w[2]?[[JSON.stringify(w),v]]:[];
 }));
 const deleted=d.rows.splice(index,remove?count:0,...Array.from({length:remove?0:count},()=>({t:"",s:"",h:Array(9).fill(0),memo:""})));
 for(const r of deleted)if(!d.rows.some(x=>x.t===r.t))delete d.ban[r.t];
 for(const [key,notes] of Object.entries(d.notes??{}))if(key.startsWith("1-")){
  d.notes![key]=Object.fromEntries(Object.entries(notes).flatMap(([k,v])=>{
   const [r,c]=k.split(","),next=shift(+r);return next<0?[]:[[next+","+c,v]];
  }));
 }
}
