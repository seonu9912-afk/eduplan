import {fixedSheet,type DynamicTable,type TableRow} from "../dynamic-table";
import {hours,sections,type Plan} from "./plan";
import {paint,span,type GridLayout} from "./layout";
import type {LabTable} from "./staff";

type Numbers=Record<string,number>;
type Link={from:string;to:string;hours:number;take?:number;give?:number};
type Semester={capacity?:number;lesson:Numbers;creative:Numbers;incoming:Numbers;outgoing:Numbers;links:Link[]};
export type Supply={classes:Numbers;staff:Numbers;subjects:Record<string,string>;terms:Semester[]};
export function emptySupply():Supply{
  return {classes:{},staff:{},subjects:{},terms:[0,1].map(()=>({lesson:{},creative:{},incoming:{},outgoing:{},links:[]}))};
}
const numeric=(value:unknown)=>Number(value)||0;
const detail=(id:string)=>/^(give|take)-/.test(id);
const precision=(n:number)=>Math.round(n*1e8)/1e8;
function slots(data:Semester){
  const occupied=new Set<string>();
  let capacity=Math.max(2,data.capacity??2);
  const links=data.links.map(link=>{
    const value={...link};
    for(const side of ["take","give"] as const){
      const prefix=side+":"+(side==="take"?link.to:link.from)+":";
      let i=link[side]??0;
      while(occupied.has(prefix+i))i++;
      occupied.add(prefix+i);
      value[side]=i;
      capacity=Math.max(capacity,i+1);
    }
    return value;
  });
  return {links,capacity};
}
export function resizeSupport(s:Supply,term:number,row:string,direction:number,count=1){
  const match=/^(take|give)-(\d+)$/.exec(row);
  if(!match)throw Error("지원받을 교과 또는 지원할 교과의 입력 행을 선택하세요.");
  const side=match[1] as "take"|"give",at=Number(match[2])+(direction>0?1:0);
  const result=structuredClone(s),data=result.terms[term];
  const {capacity,links}=slots(data);
  const size=capacity+(direction?count:-1);
  if(size<2||size>200)throw Error("지원 입력 행은 2~200개까지 사용할 수 있어요.");
  // Both sides share capacity. Compact the opposite list without removing unrelated lessons.
  const kept=links.filter(l=>direction||l[side]!==at);
  const other=side==="take"?"give":"take";
  const index=new Map<string,number>();
  for(const l of kept){
    if(l[side]!>=at)l[side]=l[side]!+(direction?count:-1);
    if(!direction){
      const id=side==="take"?l.from:l.to;
      l[other]=index.get(id)??0;
      index.set(id,l[other]!+1);
      if(l[other]!>=size)throw Error("반대쪽에 사용 중인 지원 행이 있어 삭제할 수 없어요.");
    }
  }
  data.links=kept;data.capacity=size;
  return result;
}
export function supplyView(annual:Plan,info:number[],s:Supply,term:number,prior?:LabTable){
  const parts=sections(annual),data=s.terms[term];
  const {capacity,links:placed}=slots(data);
  const classes=[0,1,2].map(i=>s.classes[i]??info[i]??0);
  const names=new Map<string,string>();
  const base:Numbers={};
  for(const r of annual.rows){
    if(parts.get(r.id)!=="subjects")continue;
    const label=String(r.cells.name??"").trim();
    if(!label)continue;
    names.set(r.id,label);
    base[r.id]=precision(classes.reduce((total,n,i)=>{
      const t=i*2+term;
      return total+n*hours(annual,r,t,true)/Number(annual.rows[0].cells["w"+t]);
    },0));
  }
  // Retain inputs tied to retired subjects instead of shifting them to another column.
  for(const [id,label] of Object.entries(s.subjects)){
    if(!names.has(id)&&(s.staff[id]!=null||s.terms.some(t=>t.links.some(l=>l.from===id||l.to===id)||
      [t.lesson,t.creative,t.incoming,t.outgoing].some(m=>m[id]!=null))))names.set(id,label+" (이전)");
  }
  const ids=[...names.keys()],labels=ids.map(id=>names.get(id)!);
  labels.forEach((name,i)=>{if(labels.indexOf(name)!==i)labels[i]=name+" · "+(i+1);});
  const columns=[{id:"area",name:"구분",width:85},{id:"item",name:"항목",width:140},
    ...ids.flatMap((id,i)=>[{id,name:labels[i],width:80},{id:"n:"+id,name:"시수",type:"hours",width:40}]),
    {id:"total",name:"합계",width:85}];
  const rows:TableRow[]=[];
  const spans:GridLayout["spans"]=[span(0,0,0,1)];
  const heads=[columns.map(c=>c.name)];
  const lists:NonNullable<GridLayout["lists"]>=[];
  const links=(id:string,take:boolean)=>placed.filter(l=>(take?l.to:l.from)===id);
  const amount=(id:string,take:boolean)=>links(id,take).reduce((a,b)=>a+b.hours,0);
  const lesson=(id:string)=>data.lesson[id]??base[id]??0;
  const sub=(id:string)=>precision(lesson(id)+numeric(data.creative[id]));
  const net=(id:string)=>precision(sub(id)-amount(id,true)+amount(id,false)-numeric(data.incoming[id])+numeric(data.outgoing[id]));
  ids.forEach((_,i)=>spans.push(span(0,2+i*2,0,3+i*2)));
  function line(key:string,area:string,item:string,get:(id:string)=>number|null){
    const cells:TableRow["cells"]={area,item};
    const y=rows.length+1;
    let total=0;
    ids.forEach((id,i)=>{
      cells[id]=get(id)??null;
      total+=numeric(cells[id]);
      spans.push(span(y,2+i*2,y,3+i*2));
    });
    cells.total=precision(total);
    rows.push({id:key,cells});
  }
  function support(take:boolean){
    const key=take?"take":"give";
    const start=rows.length;
    const length=capacity;
    for(let k=0;k<length;k++){
      const cells:TableRow["cells"]={item:take?"지원받을 교과":"지원할 교과"};
      ids.forEach((id,i)=>{
        const l=links(id,take).find(link=>link[key]===k);
        cells[id]=l?labels[ids.indexOf(take?l.from:l.to)]:"";
        cells["n:"+id]=l?.hours??null;
        if(!k)lists.push({row:start,col:2+i*2,length,choices:labels.filter((_,j)=>j!==i)});
      });
      rows.push({id:key+"-"+k,cells});
    }
    spans.push(span(start+1,1,start+length,1));
    line(key,"",take?"지원받을 시수 (−)":"지원할 시수 (+)",id=>amount(id,take));
  }
  line("staff","교원 정원 (명)","",id=>s.staff[id]);
  spans.push(span(1,0,1,1));
  line("lesson","기본 시수","교과 수업시수",lesson);
  line("creative","","창체 시수",id=>data.creative[id]);
  line("subtotal","","기본 시수 소계",sub);
  spans.push(span(2,0,4,0));
  support(true);support(false);
  rows[4].cells.area="교내 지원";
  spans.push(span(5,0,rows.length,0));
  line("incoming","타교 지원","지원받을 시수 (−)",id=>data.incoming[id]);
  line("outgoing","","지원할 시수 (+)",id=>data.outgoing[id]);
  spans.push(span(rows.length-1,0,rows.length,0));
  line("net","산출 결과","총 담당 시수",net);
  const average=(n:number,count:number)=>count?Math.round(n/count*10)/10:null;
  line("average","","1인당 평균시수",id=>average(net(id),s.staff[id]));
  spans.push(span(rows.length-1,0,rows.length,0));
  const avg=rows.at(-1)!.cells;
  avg.total=average(numeric(rows.at(-2)!.cells.total),numeric(rows[0].cells.total));
  for(const id of [...ids,"total"])if(avg[id]==null)avg[id]="—";
  const table={...prior,...fixedSheet(columns,rows),presentation:{merges:[],styles:prior?.presentation?.styles??[]}};
  const locked=(r:TableRow,c:{id:string})=>!ids.includes(c.id)&&!(detail(r.id)&&c.id.startsWith("n:"))||
    !detail(r.id)&&!["staff","lesson","creative","incoming","outgoing"].includes(r.id);
  const grid:GridLayout={heads,spans,heights:[44],freeze:2,lists,style(i,j){
    const row=rows[i-1],col=columns[j];
    if(i>rows.length)return {};
    if(!row)return paint("#D5DAE2",true,false);
    const end=["net","average"].includes(row.id);
    const sum=["take","give","subtotal"].includes(row.id);
    const edited=row.id==="lesson"&&data.lesson[col.id]!=null;
    const style=paint(end?"#BDCEE5":sum?"#DCE6F2":j<2?"#F1F3F6":locked(row,col)?"#E8F0FA":
      row.id==="lesson"?"#F2F6FC":"#FFFFFF",end||sum,j%2===0,!!row.cells.area,false,true);
    if(edited)style.n={pattern:Number.isInteger(data.lesson[col.id])?'0" ◥"':'0.0#######" ◥"'};
    if(row.id==="average")style.n={pattern:"0.0"};
    return style;
  }};
  function apply(next:DynamicTable){
    const result=structuredClone(s),target=result.terms[term];
    target.links=placed.slice();target.capacity=capacity;
    const cleared=new Set<Link>();
    const changed=new Map<Link,Link>();
    names.forEach((name,id)=>{if(base[id]!=null)result.subjects[id]=name;});
    for(const [i,r] of rows.entries()){
      const cells=next.rows[i].cells;
      for(const id of ids){
        const n="n:"+id;
        if(cells[id]===r.cells[id]&&cells[n]===r.cells[n])continue;
        const parse=(v:unknown)=>{
          const num=Number(v);
          if(!Number.isFinite(num)||num<0||r.id==="staff"&&!Number.isInteger(num))throw Error("정원은 정수, 시수는 0 이상의 숫자로 입력하세요.");
          return num;
        };
        if(detail(r.id)){
          const take=r.id.startsWith("take");
          const slot=Number(r.id.split("-")[1]);
          const old=links(id,take).find(l=>l[take?"take":"give"]===slot);
          const name=String(cells[id]??"").trim();
          if(!name||old&&cells[n]==null&&r.cells[n]!=null){
            if(old)cleared.add(old);
            else if(cells[n]!=null)throw Error("지원 교과를 먼저 선택하세요.");
            continue;
          }
          const other=ids[labels.indexOf(name)];
          if(!other||other===id)throw Error("목록에서 다른 교과를 선택하세요.");
          const link:Link={...old,[take?"take":"give"]:slot,from:take?other:id,to:take?id:other,hours:parse(cells[n]??0)};
          if(old)changed.set(old,link);else target.links.push(link);
        }else{
          const map=r.id==="staff"?result.staff:target[r.id as "lesson"|"creative"|"incoming"|"outgoing"];
          if(String(cells[id]??"").trim()==="")delete map[id];else map[id]=parse(cells[id]);
        }
      }
    }
    target.links=target.links.flatMap((link,i)=>{
      const old=placed[i];
      return cleared.has(old)?[]:[changed.get(old)??link];
    });
    if(new Set(target.links.map(l=>JSON.stringify([l.from,l.to]))).size!==target.links.length)
      throw Error("같은 교과의 지원 시수는 기존 행에서 수정하세요.");
    const nextSlots=slots(target);
    if(nextSlots.capacity>capacity)throw Error("지원 행이 부족해요. 홈에서 행을 먼저 삽입하세요.");
    target.links=nextSlots.links;
    return result;
  }
  return {table,grid,locked,apply,base,classes,ids};
}
