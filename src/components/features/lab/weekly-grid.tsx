import type {ReactNode} from "react";
import {days,schoolDays,type Semester,type Model,type Unit} from "@/lib/lab/planner.js";
import {unitLabels} from "@/lib/lab/review";

type Props={s:Pick<Semester,"nd"|"weekdays"|"periods"|"noon">;title:string;time?:boolean;heading?:(i:number)=>ReactNode;period?:(p:number)=>ReactNode;noon?:(p:number)=>boolean;children:(p:number,active:number[])=>ReactNode};
export function WeeklyGrid({s,title,time,heading,period,noon,children}:Props){
 const active=schoolDays(s);
 return <div className="lab-matrix"><table aria-label={title} className="lab-slot-grid">
  <thead><tr><th>교시</th>{time&&<th className="lab-clock">수업 시간</th>}
   {active.map(i=><th key={i}>{heading?.(i)??days[i]}</th>)}</tr></thead>
  <tbody>{Array.from({length:s.periods},(_,p)=><tr key={p} className={(noon?.(p)??s.noon.every(n=>n===p+1))?"lab-noon":""}>
   <th>{period?.(p)??p+1}</th>{children(p,active)}
  </tr>)}</tbody>
 </table></div>;
}
export function Tags({s,u,m,show}:{s:Semester;u:Unit;m:Model;show?:(u:Unit)=>void}){
 const tags=unitLabels(s,u);
 if(!tags.length)return null;
 const body=tags.map(tag=><span key={tag} data-tag={tag}>{tag}</span>);
 return show?<button type="button" className="lab-tags" title={m.desc(u)} onClick={()=>show(u)}>{body}</button>:<span className="lab-tags">{body}</span>;
}
