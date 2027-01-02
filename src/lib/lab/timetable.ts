import {fixedSheet,type DynamicTable} from "../dynamic-table";
import {paint,span,type GridLayout} from "./layout";

export const resources={
  teacher:["김하늘","이서준","박봄","최다온","정유진","한지호","강가람","윤서연","송지우","백민재","신소율","임도윤","오수현"],
  group:["1-1","1-2","2-1","2-2","3-1","3-2"],
  room:["과학실","체육관","음악실","미술실","기술실","도서관"],
  club:["글쓰기반","농구반","합창반","생태반"],
};
export const subjects=["국어","국어","수학","수학","영어","영어","사회","역사","과학","체육","음악","미술","기술"];
export const views={teacher:"교사별",group:"학급별",room:"특별실별",club:"활동반별"};
export type View=keyof typeof views;
export type Lesson=Record<View,string>&{id:string;slot:number;subject:string;fixed:boolean;pinned?:boolean;color?:string;link?:string;extra?:boolean};
export type Cell={row:number;col:number};
const days=["월","화","수","목","금","토","일"];
export type Roster=typeof resources&{periods?:number;dayCount?:number;capacity?:Record<string,number>};
const size=(r:Roster)=>(r.periods??7)*(r.dayCount??5);
export const when=(slot:number,n=7)=>days[Math.floor(slot/n)]+"요일 "+(slot%n+1)+"교시";
export function sample(){
  const result:Lesson[]=[];
  for(let slot=0;slot<35;slot++){
    if(slot%7===6&&slot!==13&&slot!==27)continue;
    resources.group.forEach((group,i)=>{
      const t=(slot*5+i*2)%13;
      const room=resources.room[t-8]??"";
      result.push({id:group+"-"+slot,slot,group,teacher:resources.teacher[t],subject:subjects[t],
        room,club:slot===19&&i<4?resources.club[i]:"",fixed:false});
    });
  }
  return result;
}
export function conflicts(items:Lesson[],capacity:Record<string,number>={}){
  const issues=new Map<string,string[]>();
  for(const axis of Object.keys(views) as View[]){
    const occupied=new Map<string,Lesson[]>();
    for(const l of items){
      if(!l[axis]||axis==="group"&&l.extra)continue;
      const key=l.slot+"-"+l[axis];
      occupied.set(key,[...occupied.get(key)??[],l]);
    }
    for(const list of occupied.values()){
      const name=list[0][axis];
      if(new Set(list.map(l=>l.link??l.id)).size<=(axis==="room"&&Object.hasOwn(capacity,name)?capacity[name]:1))continue;
      for(const l of list)issues.set(l.id,[...issues.get(l.id)??[],name]);
    }
  }
  return issues;
}
export const valid=(axis:View,c:Cell,roster:Roster=resources)=>!!roster[axis][c.row]&&c.col>=1&&c.col<=size(roster);
export const at=(items:Lesson[],axis:View,c:Cell,roster:Roster=resources)=>items.filter(l=>l[axis]===roster[axis][c.row]&&l.slot===c.col-1);
export function move(items:Lesson[],axis:View,a:Cell,b:Cell,roster:Roster=resources){
  if(!valid(axis,a,roster)||!valid(axis,b,roster))throw Error("시간표 본문에서 이동하세요.");
  const from=at(items,axis,a,roster),to=at(items,axis,b,roster);
  if(!from.length)throw Error("옮길 수업을 먼저 선택하세요.");
  if(from.length>1||to.length>1)throw Error("중복 수업을 먼저 정리하세요.");
  if(from[0].fixed||to[0]?.fixed)throw Error("고정을 해제한 뒤 이동하세요.");
  return items.map(l=>{
    const dest=l===from[0]?b:l===to[0]?a:null;
    return dest?{...l,slot:dest.col-1,[axis]:roster[axis][dest.row]}:l;
  });
}
export function lessonAt(axis:View,c:Cell,roster:Roster=resources):Lesson{
  const teacher=axis==="teacher"?roster.teacher[c.row]:roster.teacher[0];
  return {id:crypto.randomUUID(),teacher,group:roster.group[0],room:"",club:"",slot:c.col-1,
    subject:defaultSubject(teacher),fixed:false,[axis]:roster[axis][c.row]};
}
export function schedule(items:Lesson[],axis:View,width:number,height:number,roster:Roster=resources,week?:string){
  const labels=roster[axis],issues=conflicts(items,roster.capacity),n=roster.periods??7;
  const columns=[{id:"label",name:views[axis],width:119},...Array.from({length:size(roster)},(_,slot)=>({
    id:"p"+slot,name:width<48?String(slot%n+1):(slot%n+1)+"교시",width:Math.round(width/0.8)
  }))];
  const buckets=new Map(labels.map(label=>[label,Array.from({length:size(roster)},():Lesson[]=>[])]));
  for(const l of items)buckets.get(l[axis])?.[l.slot].push(l);
  const cells=labels.map(label=>buckets.get(label)!);
  const rows=labels.map((id,i)=>({id,cells:{label:id+" · "+cells[i].flat().length,...Object.fromEntries(cells[i].map((list,j)=>{
    const l=list[0];
    const text=l?(l.fixed?"◆ ":"")+l.subject+"\n"+(axis==="group"?l.teacher:l.group)+(list.length>1?" +"+(list.length-1):""):"";
    return ["p"+j,text];
  }))}}));
  const table={...fixedSheet(columns,rows),sizes:{rows:Object.fromEntries(labels.map((_,i)=>[i+2,height])),cols:{}}};
  const grid:GridLayout={freeze:1,heads:[columns.map((_,i)=>i?dayTitle(Math.floor((i-1)/n),week):views[axis]),columns.map(c=>c.name)],
    spans:[span(0,0,1,0),...days.slice(0,n===1?0:roster.dayCount??5).map((_,i)=>span(0,i*n+1,0,i*n+n))],heights:[30,26],
    style(i,j){
      const l=cells[i-2]?.[j-1]?.[0];
      const error=l&&issues.has(l.id);
      const bg=i===0?"#225BB8":i===1?"#DFEBFA":j===0?"#EDF2F8":error?"#FFDAD5":l?.color??(l?.fixed?"#FFE9B6":l?.club?"#DDF4EA":"#FFFFFF");
      const s=paint(bg,i<2||!j||!!error,(j-1)%n===0,false,false,true);
      if(!i)s.cl={rgb:"#FFFFFF"};
      if(error)s.cl={rgb:"#9B2424"};
      return {...s,fs:11};
    }};
  function apply(next:DynamicTable){
    let result=items;
    for(const [row,r] of next.rows.entries())for(let col=1;col<columns.length;col++){
      const id=columns[col].id,value=r.cells[id];
      if(value===table.rows[row].cells[id])continue;
      const list=cells[row][col-1],old=list[0];
      if(list.length>1||old?.fixed)throw Error("중복 또는 고정 수업은 수업 편집에서 확인하세요.");
      result=result.filter(l=>l!==old);
      const text=String(value??"").trim();
      if(!text)continue;
      const lesson={...old??lessonAt(axis,{row,col},roster)};
      const words=text.replace(/^◆\s*/,"").split(/\s+/);
      const group=words.find(w=>roster.group.includes(w)),teacher=words.find(w=>roster.teacher.includes(w));
      const subject=words.filter(w=>w!==teacher&&w!==group).join(" ");
      if(axis!=="group"&&!group&&!old)throw Error("수업과 학급을 입력하세요. 예) 국어 1-1");
      if(axis==="group"&&!teacher&&!old)throw Error("수업과 교사를 입력하세요. 예) 국어 김하늘");
      if(group)lesson.group=group;
      if(teacher)lesson.teacher=teacher;
      if(subject)lesson.subject=subject;
      if(!lesson.subject)throw Error("과목을 입력하세요.");
      if(lesson[axis]!==labels[row])throw Error("선택한 행과 일치하는 수업을 입력하세요.");
      result.push(lesson);
    }
    return result;
  }
  return {table,grid,issues,apply};
}


export type Bell=Pick<import("./planner.js").Semester,"duration"|"start"|"rest"|"noon"|"lunch"|"periods"|"nd"|"weekdays"|"off"|"times">;
export type Plan={ban?:Record<string,Record<number,number>>;items:Lesson[];roster:Roster;bell?:Bell};
export type Week={original:Plan;items:Lesson[]};
export type Batch={excluded?:string[];date:string;at:string;original:Plan;items:Lesson[]};
export type Book={semester?:import("./planner.js").Semester;linkedWeeks?:Record<string,string[]>;noons?:Record<string,number>;batches?:Batch[];excluded?:Record<string,string[]>;plan:Plan;published?:Plan;weeks:Record<string,Week>;bells?:Record<string,string>;targets?:Record<string,number>;
 range?:[string,string];confirmed?:Record<string,boolean>};
export function defaultSubject(teacher:string){
  return subjects[resources.teacher.indexOf(teacher)]??"";
}
export function shift(date:string,days:number){
  const d=new Date(date+"T00:00:00Z");
  d.setUTCDate(d.getUTCDate()+days);
  return d.toISOString().slice(0,10);
}
export function monday(date:string){
  return shift(date,-((new Date(date+"T00:00:00Z").getUTCDay()+6)%7));
}
function dayTitle(day:number,week?:string){
  return days[day]+"요일"+(week?" · "+shift(week,day).slice(5).replace("-","/"):"");
}
export function currentPlan(book:Book,week?:string):Plan|undefined{
  if(!week)return book.plan;
  const record=book.weeks[week];
  const plan=record?{...record.original,items:record.items}:book.published;
  // Plans published before teacher conditions were snapshotted use the semester settings.
  return plan&&!plan.ban&&book.semester?.ban?{...plan,ban:book.semester.ban}:plan;
}
export function revise(book:Book,plan:Plan,week?:string):Book{
  if(!week)return {...book,plan};
  const original=book.weeks[week]?.original??book.published;
  if(!original)throw Error("편성에서 기본 시간표를 먼저 적용하세요.");
  const weeks={...book.weeks};
  if(differences(original.items,plan.items).length)weeks[week]={original,items:plan.items};
  else delete weeks[week];
  return {...book,weeks};
}
export function differences(base:Lesson[],next:Lesson[]){
  const before=new Map(base.map(l=>[l.id,l])),after=new Map(next.map(l=>[l.id,l]));
  return Array.from(new Set([...before.keys(),...after.keys()])).flatMap(id=>{
    const a=before.get(id),b=after.get(id);
    if(a&&b&&(Object.keys({...a,...b}) as (keyof Lesson)[]).every(k=>a[k]===b[k]))return [];
    const type=!a?"보강":!b?"결강":a.teacher!==b.teacher?"대강":a.slot!==b.slot?"이동":"변경";
    return [{id,type,a,b}];
  });
}
