import {days,groups,type Model,type Semester,type Unit} from "./planner.js";
import {fixedSheet} from "../dynamic-table";
import {paint,type GridLayout} from "./layout";

export const reviewModes={teacher:"교사별",group:"학급별",room:"특별실별",club:"구성별"};
export type ReviewMode=keyof typeof reviewModes;
export type ReviewCell={text:string;color?:string;ids:string[]};
export type ReviewTable={name:string;title:string;cells:Map<number,ReviewCell>};

export function reviewTables(s:Semester,m:Model,mode:ReviewMode):ReviewTable[]{
 const names={teacher:m.teachers,group:groups,room:s.rooms.map(([name])=>name),club:[...new Set(m.units.map(u=>u.club).filter(Boolean))]}[mode];
 const byName=new Map(names.map(name=>[name,[] as Unit[]]));
 for(const u of m.units){
  const targets=mode==="teacher"?u.ts:mode==="group"?u.gs.map(g=>groups[g]):mode==="room"?u.rooms:[u.club];
  for(const t of targets)byName.get(t)?.push(u);
 }
 return names.map((name,index)=>{
  const cells=new Map<number,ReviewCell>();
  const grade=index>>1;
  for(const k of m.slots){
   const off=mode==="group"?s.off[grade][k]:s.off.every(o=>o[k]==="–")?"–":"";
   if(off)cells.set(k,{text:off,ids:[]});
  }
  const units=byName.get(name)!;
  let count=Array.from(cells.values()).filter(c=>c.text!=="–").length;
  for(const u of units){
   const k=s.plan[u.id];if(k==null)continue;
   const parts=new Set<string>();
   for(const [r,g] of u.src){
    const {s:subject,t}=s.rows[r];
    if(mode==="teacher"&&t!==name||mode==="group"&&g!==index&&g<6)continue;
    parts.add([subject,mode!=="group"&&m.gg(g),mode!=="teacher"&&t].filter(Boolean).join(" "));
   }
   const display=[...parts,mode!=="room"&&u.rooms.join(", ")].filter(Boolean).join("\n");
   const prev=cells.get(k);
   cells.set(k,{text:prev?prev.text+"\n"+display:display,color:prev?.color??u.color,ids:[...prev?.ids??[],u.id]});
   count++;
  }
  const subjects=mode==="teacher"?s.rows.filter(r=>r.t===name).map(r=>r.s).join(", "):mode==="club"?m.results["@"+name]?.text:"";
  return {name,title:[name,subjects,"주 "+count+"시수"].filter(Boolean).join(" · "),cells};
 });
}

export function reviewSheet(s:Semester,{title,cells}:ReviewTable){
 const heads=["교시",...days.slice(0,s.nd)];
 const cols=heads.map((name,i)=>({id:"c"+i,name,width:i?160:65}));
 const rows=Array.from({length:s.periods},(_,p)=>({id:String(p),cells:Object.fromEntries(cols.map(({id},i)=>[id,i?cells.get((i-1)*20+p)?.text??"":p+1]))}));
 const sizes={cols:{},rows:Object.fromEntries(rows.map((r,i)=>[i+1,Math.max(60,...Object.values(r.cells).map(v=>String(v).split("\n").length*24+12))]))};
 const grid:GridLayout={heads:[heads],freeze:1,heights:[32],spans:[],style:(i,j)=>({
  ...paint(!i||!j?"#DBE3ED":cells.get((j-1)*20+i-1)?.color??"#FFFFFF",!i||!j),tb:3
 })};
 return {table:{...fixedSheet(cols,rows),sizes},grid,label:title};
}
