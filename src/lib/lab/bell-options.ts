export type Limits={
 startMin:string;startMax:string;end:string;lunchMin:string;lunchMax:string;
 duration:number;rest:number;lunch:number;split:boolean;shortRest:boolean;shortLunch:boolean;
};
export const minutes=(v:string)=>Number(v.slice(0,2))*60+Number(v.slice(3));
export const clock=(v:number)=>[Math.floor(v/60),v%60].map(n=>String(n).padStart(2,"0")).join(":");
export type Option={start:number;am:number;pm:number;rest:number;lunch:number;noon:number;end:number};
export function intervals(o:Option,count:number){
 let t=o.start;
 return Array.from({length:count},(_,i)=>{
  const begin=t,end=t+(i<o.noon?o.am:o.pm);
  t=end+(i+1===o.noon?o.lunch:o.rest);
  return clock(begin)+"~"+clock(end);
 });
}
// Noon replaces the recess. Derive the latest feasible start instead of enumerating the entire day.
export function bellOptions(c:Limits,count:number,usual:string){
 const [lo,hi,early,late,deadline]=[c.startMin,c.startMax,c.lunchMin,c.lunchMax,c.end].map(minutes);
 const best:{value:Option;score:number[]}[]=[];
 if(count<2||count>20||lo>hi||early>late||[lo,hi,early,late,deadline,c.rest,c.duration,c.lunch].some(v=>!Number.isFinite(v)||v<0||v%5)||c.rest<5||c.lunch<30||c.duration<20||c.duration>180||c.lunch>180||c.rest>180)return [];
 for(let noon=1;noon<count;noon++)
 for(let rest=c.rest;rest>=(c.shortRest?5:c.rest);rest-=5)
 for(let am=c.duration;am>=20;am-=5){
  const before=noon*am+(noon-1)*rest;
  const first=Math.max(lo,early-before);
  if(first>hi||first+before>late)continue;
  for(let pm=c.split?c.duration:am;pm>=(c.split?20:am);pm-=5){
   const teaching=noon*am+(count-noon)*pm;
   const total=teaching+(count-2)*rest;
   const lunch=Math.min(c.lunch,deadline-first-total);
   if(lunch<(c.shortLunch?30:c.lunch))continue;
   const start=Math.min(hi,late-before,deadline-total-lunch);
   const end=start+total+lunch;
   const score=[-teaching,Math.abs(am-pm),c.lunch-lunch,c.rest-rest,deadline-end,Math.abs(start-minutes(usual))];
   const index=best.findIndex(b=>{const i=score.findIndex((v,j)=>v!==b.score[j]);return i>=0&&score[i]<b.score[i];});
   best.splice(index<0?best.length:index,0,{score,value:{am,pm,start,end,noon,rest,lunch}});
   if(best.length>3)best.pop();
  }
 }
 return best.map(b=>b.value);
}
