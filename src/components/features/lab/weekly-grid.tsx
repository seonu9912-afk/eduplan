import type {ReactNode} from "react";
import {days,schoolDays,type Semester,type Model,type Unit} from "@/lib/lab/planner.js";
import {Lock} from "lucide-react";
import {colors,descriptions,names,unitMarks,type Mark} from "@/lib/lab/marks";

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
export function Markers({marks,compact,locked}:{marks:Mark[];compact?:boolean;locked?:boolean}){
 return <>{marks.length>0&&<span className="lesson-marks" data-compact={compact}>{marks.map(k=><span key={k} style={{backgroundColor:colors[k]}} title={descriptions[k]} aria-label={descriptions[k]}>{compact?k:names[k]}</span>)}</span>}
  {locked&&<Lock className="lesson-lock" aria-label="수업 고정" size={12}/>}</>;
}
export function Tags({s,u,show,teacher}:{s:Semester;u:Unit;m:Model;show?:(u:Unit)=>void;teacher?:string}){
 const marks=unitMarks(s,u,teacher),locked=!!s.pins[u.id];
 if(!marks.length&&!locked)return null;
 const body=<Markers marks={marks} locked={locked}/>;
 return show?<button type="button" className="lab-tag-link" onClick={()=>show(u)}>{body}</button>:body;
}
