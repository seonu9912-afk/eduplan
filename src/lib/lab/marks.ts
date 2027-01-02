import type {Lesson} from "./timetable";
import type {Semester,Unit} from "./planner.js";
export const colors={합:"#2563eb",동:"#0b877c",복:"#7c3aed",금:"#ce2931",기:"#b85d03"};
export const names={합:"합반",동:"동시",복:"복수",금:"금지",기:"기피"};
export const descriptions={합:"합반",동:"동시 수업",복:"복수 교사",금:"배정 금지",기:"배정 기피"};
export type Mark=keyof typeof names;
function classify(pairs:[string,string][],extra:boolean):Mark[]{
 const marks:Mark[]=[];
 const teachers=new Set(pairs.map(([t])=>t)),groups=new Set(pairs.map(([,g])=>g));
 if(teachers.size<pairs.length)marks.push("합");
 if(extra||teachers.size>1&&groups.size>1)marks.push("동");
 if(groups.size<pairs.length)marks.push("복");
 return marks;
}
function conditions(values:number[]):Mark[]{
 const a:Mark[]=[];
 if(values.includes(1))a.push("금");
 if(values.includes(2))a.push("기");
 return a;
}
export function unitMarks(s:Semester,u:Unit,teacher?:string){
 return [...classify(u.src.filter(([,g])=>g<6).map(([i,g])=>[s.rows[i].t,String(g)]),u.src.some(([,g])=>g>=6)&&!!u.gs.length),
 ...conditions((teacher?[teacher]:u.ts).map(t=>s.ban[t]?.[s.plan[u.id]]))];
}
export function lessonMarks(list:Lesson[],links:Map<string,Lesson[]>,teachers:string[],condition:(name:string)=>number){
 const marks=list.flatMap(l=>{
  const all=l.link&&links.get(l.link);
  return all?classify(all.filter(a=>!a.extra).map(a=>[a.teacher,a.group]),all.some(a=>a.extra)):[];
 });
 return [...new Set([...marks,...conditions(teachers.map(condition))])];
}
export function conditionMarks(value:number){return conditions([value]);}
