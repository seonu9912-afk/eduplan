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
export type Lesson=Record<View,string>&{id:string;slot:number;subject:string;fixed:boolean;color?:string};
export type Cell={row:number;col:number};
const days=["월","화","수","목","금"];
export const when=(slot:number)=>days[Math.floor(slot/7)]+"요일 "+(slot%7+1)+"교시";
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
export function conflicts(items:Lesson[]){
  const issues=new Map<string,string[]>();
  for(const axis of Object.keys(views) as View[]){
    const occupied=new Map<string,Lesson>();
    for(const lesson of items){
      if(!lesson[axis])continue;
      const key=lesson.slot+"-"+lesson[axis],other=occupied.get(key);
      if(other)for(const id of [lesson.id,other.id]){
        const list=issues.get(id)??[];
        if(!list.includes(lesson[axis]))list.push(lesson[axis]);
        issues.set(id,list);
      }
      occupied.set(key,lesson);
    }
  }
  return issues;
}
export const valid=(axis:View,c:Cell)=>!!resources[axis][c.row]&&c.col>=1&&c.col<=35;
export const at=(items:Lesson[],axis:View,c:Cell)=>items.filter(l=>l[axis]===resources[axis][c.row]&&l.slot===c.col-1);
export function move(items:Lesson[],axis:View,a:Cell,b:Cell){
  if(!valid(axis,a)||!valid(axis,b))throw Error("시간표 본문에서 이동하세요.");
  const from=at(items,axis,a),to=at(items,axis,b);
  if(!from.length)throw Error("옮길 수업을 먼저 선택하세요.");
  if(from.length>1||to.length>1)throw Error("중복 수업을 먼저 정리하세요.");
  if(from[0].fixed||to[0]?.fixed)throw Error("고정을 해제한 뒤 이동하세요.");
  return items.map(l=>{
    const dest=l===from[0]?b:l===to[0]?a:null;
    return dest?{...l,slot:dest.col-1,[axis]:resources[axis][dest.row]}:l;
  });
}
export function lessonAt(axis:View,c:Cell):Lesson{
  const teacher=axis==="teacher"?resources.teacher[c.row]:resources.teacher[0];
  return {id:crypto.randomUUID(),teacher,group:resources.group[0],room:"",club:"",slot:c.col-1,
    subject:subjects[resources.teacher.indexOf(teacher)],fixed:false,[axis]:resources[axis][c.row]};
}
export function schedule(items:Lesson[],axis:View,width:number,height:number){
  const labels=resources[axis],issues=conflicts(items);
  const columns=[{id:"label",name:views[axis],width:138},...Array.from({length:35},(_,slot)=>({
    id:"p"+slot,name:(slot%7+1)+"교시",width:Math.round(width/0.8)
  }))];
  const cells=labels.map(label=>Array.from({length:35},(_,slot)=>items.filter(l=>l[axis]===label&&l.slot===slot)));
  const rows=labels.map((id,i)=>({id,cells:{label:id+" · "+cells[i].flat().length,...Object.fromEntries(cells[i].map((list,j)=>{
    const l=list[0];
    const text=l?(l.fixed?"◆ ":"")+l.subject+"\n"+(axis==="group"?l.teacher:l.group)+(list.length>1?" +"+(list.length-1):""):"";
    return ["p"+j,text];
  }))}}));
  const table={...fixedSheet(columns,rows),sizes:{rows:Object.fromEntries(labels.map((_,i)=>[i+2,height])),cols:{}}};
  const grid:GridLayout={freeze:1,heads:[columns.map((_,i)=>i?days[Math.floor((i-1)/7)]+"요일":views[axis]),columns.map(c=>c.name)],
    spans:[span(0,0,1,0),...days.map((_,i)=>span(0,i*7+1,0,i*7+7))],heights:[30,26],
    style(i,j){
      const l=cells[i-2]?.[j-1]?.[0];
      const error=l&&issues.has(l.id);
      const bg=i===0?"#225BB8":i===1?"#DFEBFA":j===0?"#EDF2F8":error?"#FFDAD5":l?.color??(l?.fixed?"#FFE9B6":l?.club?"#DDF4EA":"#FFFFFF");
      const s=paint(bg,i<2||!j||!!error,(j-1)%7===0,false,false,true);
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
      const lesson={...old??lessonAt(axis,{row,col})};
      const words=text.split(/\s+/);
      const group=words.find(w=>resources.group.includes(w)),teacher=words.find(w=>resources.teacher.includes(w));
      const subject=words.filter(w=>w!==teacher&&w!==group).join(" ");
      if(axis!=="group"&&!group&&!old)throw Error("수업과 학급을 입력하세요. 예) 국어 1-1");
      if(axis==="group"&&!teacher&&!old)throw Error("수업과 교사를 입력하세요. 예) 국어 김하늘");
      if(group)lesson.group=group;
      if(teacher)lesson.teacher=teacher;
      if(subject)lesson.subject=subject;
      if(lesson[axis]!==labels[row])throw Error("선택한 행과 일치하는 수업을 입력하세요.");
      result.push(lesson);
    }
    return result;
  }
  return {table,grid,issues,apply};
}
