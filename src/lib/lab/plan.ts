import {fixedSheet,type TableRow,type TableColumn} from "../dynamic-table";
import type {LabTable} from "./staff";

export type Kind="annual"|"cohort";
export const labels={annual:"당해연도 편성표",cohort:"신입생 3개년 편성표"};
export const terms=Array.from({length:6},(_,i)=>(1+Math.floor(i/2))+"학년 "+(1+i%2)+"학기");
type Input={weekly:boolean;value:number};
export type Plan=LabTable & {
  term:number; basis:Record<string,Record<string,Input>>;
  excluded:Record<string,boolean>;
};
export type FilePlan={draft:Plan;closed:boolean;published?:Plan};
const round=(n:number)=>Math.round(n*1e8)/1e8;
const tenth=(n:number)=>Math.round(n*10)/10;
const numeric=(n:unknown)=>typeof n==="number"?n:0;
export const summary=(id:string)=>id.startsWith("sum-")||id==="weeks";
function columns(kind:Kind,year:number,term:number){
  function col(id:string,name:string,width:number,group="",type="hours"){
    return {id,name,width,type,options:{appearance:{group,merge:["area","group"].includes(id)}}};
  }
  const pairs=terms.flatMap((label,i)=>{
    const group=(year+(kind==="annual"?0:Math.floor(i/2)))+" · "+label;
    return [col("h"+i,"시수",98,group),col("w"+i,"주당",98,group)];
  });
  return [
    col("area","영역",145,"","text"),col("group","교과군",193,"","text"),col("name","과목 / 활동",182,"","text"),
    col("base","기준시수",110),col("regular","편성",94,"일반 학기제"),col("diff","증감",90,"일반 학기제","number"),
    col("applied","편성",94,"자유학기 반영"),col("change","증감",90,"자유학기 반영","number"),
    ...pairs.slice(0,4),...["hf","delta","wf"].map((id,i)=>col(id,["시수","조정","주당"][i],100,"자유학기 · "+terms[term],"number")),
    ...pairs.slice(4)
  ];
}
export function template(kind:Kind,year:number):Plan{
  const rows:TableRow[]=[{id:"weeks",cells:{name:"수업 주 수",...Object.fromEntries(terms.map((_,i)=>["w"+i,16]))}}];
  const merges:{rowIds:string[];columnId:string;mode:"normal"}[]=[];
  function span(columnId:string,start:number){
    if(rows.length>start+1)merges.push({mode:"normal",columnId,rowIds:rows.slice(start).map(r=>r.id)});
  }
  function section(code:string,area:string,groups:[string,number|null,string[]][]){
    const first=rows.length;
    for(const [group,base,names] of groups){
      const start=rows.length;
      for(const name of names){
        const top=rows.length===start;
        rows.push({id:"item-"+rows.length,cells:{area:rows.length===first?area:"",group:top?group:"",name,base:top?base:null}});
      }
      span("group",start);
    }
    span("area",first);
    rows.push({id:"sum-"+code,cells:{name:area+" 소계"}});
  }
  section("subjects","교과(군)",[
    ["국어",442,["국어"]],["사회(역사 포함)/도덕",510,["사회","역사","도덕"]],["수학",374,["수학"]],
    ["과학/기술·가정/정보",680,["과학","기술·가정","정보"]],["체육",272,["체육"]],
    ["예술",272,["음악","미술"]],["영어",340,["영어"]],["선택",170,[""]],["학교자율시간",null,[""]]
  ]);
  section("creative","창의적 체험활동",[
    ["자율·자치활동",306,["자율·자치활동"]],["동아리활동",null,["동아리 활동","학교스포츠클럽"]],
    ...(kind==="annual"?[["봉사활동",null,["봉사활동"]] as [string,null,string[]]]:[]),["진로활동",null,["진로활동"]]
  ]);
  section("free","자유학기 활동",[["주제선택활동",102,["주제선택활동"]],["진로탐색활동",null,["진로탐색활동"]]]);
  rows.push({id:"sum-total",cells:{name:"시수 총계"}},{id:"sum-effective",cells:{name:"학기당 수업 시수"}},{id:"sum-count",cells:{name:"학기당 과목 수"}});
  return calculate({...fixedSheet(columns(kind,year,0),rows),presentation:{merges,styles:[]},basis:{},term:0,excluded:{}});
}
export function sections(p:LabTable){
  let part="subjects";
  const result=new Map<string,string>();
  for(const r of p.rows){
    if(!summary(r.id))result.set(r.id,part);
    if(r.id==="sum-subjects")part="creative";
    if(r.id==="sum-creative")part="free";
  }
  return result;
}
export function owner(p:LabTable,r:TableRow,key:string){
  const m=p.presentation?.merges.find(m=>m.columnId===key&&m.rowIds.includes(r.id));
  return m?p.rows.find(row=>row.id===m.rowIds[0])!:r;
}
export function lockedCell(p:Plan){
  const parts=sections(p);
  return (r:TableRow,c:TableColumn)=>{
    if(r.id==="weeks")return !/^w\d$/.test(c.id);
    if(summary(r.id))return true;
    const part=parts.get(r.id);
    if(c.id==="base")return owner(p,r,part==="subjects"?"group":"area")!==r;
    if(/^\w\d$/.test(c.id))return part==="free";
    return !["area","group","name","hf","wf"].includes(c.id);
  };
}
export function excluded(p:Plan,r:TableRow){
  return p.excluded[r.id]??/체육|예술|음악|미술|선택|학교자율시간/.test(String(owner(p,r,"group").cells.group));
}
export function hours(p:Plan,r:TableRow,i:number,actual=false){
  const input=p.basis[r.id];
  const src=(actual&&i===p.term?input?.f:undefined)??input?.[i];
  return src?round(src.value*(src.weekly?Number(p.rows[0].cells["w"+i]):1)):0;
}
export function editPlan(before:Plan,next:LabTable){
  const basis={...before.basis};
  const parts=sections(next);
  for(const m of next.presentation?.merges??[]){
    if(!["area","group"].includes(m.columnId)||m.rowIds.some(id=>!parts.has(id)||parts.get(id)!==parts.get(m.rowIds[0])))
      throw Error("같은 영역 안에서 교과군이나 영역을 세로로 병합하세요.");
  }
  const old=new Map(before.rows.map(r=>[r.id,r]));
  for(const r of next.rows){
    if(summary(r.id))continue;
    const prev=old.get(r.id)?.cells??{};
    const input={...basis[r.id]};
    for(const key of ["0","1","2","3","4","5","f"]){
      const h="h"+key,w="w"+key;
      if(prev[h]===r.cells[h]&&prev[w]===r.cells[w])continue;
      const weekly=prev[h]===r.cells[h]||r.cells[h]==null&&typeof r.cells[w]==="number"&&prev[w]!==r.cells[w];
      const value=r.cells[weekly?w:h];
      if(value==null)delete input[key];
      else if(typeof value==="number"&&value>=0)input[key]={weekly,value};
      else throw Error("시수는 0 이상의 숫자로 입력하세요.");
    }
    basis[r.id]=input;
  }
  return calculate({...before,...next,basis});
}
export function moveTerm(p:Plan,kind:Kind,year:number,term:number){
  return calculate({...p,term,columns:fixedSheet(columns(kind,year,term),[]).columns});
}
export function calculate(plan:Plan):Plan{
  const rows:TableRow[]=plan.rows.map(r=>({...r,cells:{...r.cells}}));
  const p={...plan,rows},parts=sections(p),t=p.term;
  const weeks=terms.map((_,i)=>{
    const n=Number(rows[0].cells["w"+i]);
    if(!Number.isInteger(n)||n<=0)throw Error("수업 주 수는 양의 정수로 입력하세요.");
    rows[0].cells["h"+i]="주 수";
    return n;
  });
  const data=rows.filter(r=>parts.has(r.id));
  const groups=new Map<TableRow,TableRow[]>();
  const sum=(list:TableRow[],key:string)=>round(list.reduce((a,r)=>a+numeric(r.cells[key]),0));
  for(const r of data){
    const c=r.cells,free=parts.get(r.id)==="free";
    const first=owner(p,r,parts.get(r.id)==="subjects"?"group":"area");
    if(!groups.has(first))groups.set(first,[]);
    groups.get(first)!.push(r);
    delete c.diff;delete c.change;
    if(first!==r)c.base=null;
    let regular=0;
    weeks.forEach((w,i)=>{
      const n=hours(p,r,i),show=!free&&!!p.basis[r.id]?.[i];
      c["h"+i]=show?n:null;c["w"+i]=show?tenth(n/w):null;
      if(show)regular+=n;
    });
    const actual=hours(p,r,t,true);
    const show=p.basis[r.id]?.f||p.basis[r.id]?.[t];
    c.hf=show?actual:null;c.wf=show?tenth(actual/weeks[t]):null;
    c.delta=show?round(actual-numeric(c["h"+t])):null;
    c.regular=regular?round(regular):null;
    c.applied=regular||show?round(regular+numeric(c.delta)):null;
  }
  for(const [first,list] of groups){
    if(first.cells.base!=null){
      first.cells.diff=round(sum(list,"regular")-Number(first.cells.base));
      first.cells.change=round(sum(list,"applied")-Number(first.cells.base));
    }
  }
  for(const r of rows.filter(r=>r.id.startsWith("sum-"))){
    const code=r.id.slice(4),c=r.cells;
    const list=["total","effective","count"].includes(code)?data:data.filter(x=>parts.get(x.id)===code);
    weeks.forEach((w,i)=>{
      const applied=i===t&&code==="effective";
      const n=sum(list,applied?"hf":"h"+i);
      if(code==="count"){
        const subjects=list.filter(x=>parts.get(x.id)==="subjects"&&hours(p,x,i,true)>0&&String(x.cells.name??"").trim());
        const count=(skip:boolean)=>new Set(subjects.filter(x=>excluded(p,x)===skip).map(x=>String(x.cells.name).trim())).size;
        c["h"+i]=count(false)+"(+"+count(true)+")";
      }else{c["h"+i]=n;c["w"+i]=tenth(n/w);}
    });
    if(code!=="count"&&code!=="effective"){
      for(const k of ["base","regular","applied","delta","hf"])c[k]=sum(list,k);
      c.wf=tenth(numeric(c.hf)/weeks[t]);
    }
  }
  return p;
}

export function importGrade(target:Plan,source:Plan,grade:number){
  const start=grade*2;
  const containsTerm=Math.floor(source.term/2)===grade;
  const rows:TableRow[]=target.rows.map(r=>({...r,cells:{...r.cells}}));
  const merges=(target.presentation?.merges??[]).map(m=>({...m,rowIds:m.rowIds.slice()}));
  const basis={...target.basis},excludedMap={...target.excluded};
  const src=sections(source),dest=sections(target);
  const used=new Set<string>();
  for(const i of [start,start+1])rows[0].cells["w"+i]=source.rows[0].cells["w"+i];
  const key=(p:Plan,r:TableRow)=>JSON.stringify(["area","group","name"].map(k=>String(owner(p,r,k).cells[k]??"").trim()));
  const term=containsTerm?source.term:target.term;
  const view={...target,rows,presentation:{styles:target.presentation?.styles??[],merges}};
  function extend(id:string,columnId:string,added:string){
    const m=merges.find(span=>span.columnId===columnId&&span.rowIds.includes(id));
    if(m)m.rowIds.splice(m.rowIds.indexOf(id)+1,0,added);
    else merges.push({mode:"normal",columnId,rowIds:[id,added]});
  }
  for(const row of source.rows){
    const part=src.get(row.id);
    if(!part||!row.cells.name||part==="free"&&!containsTerm)continue;
    let match=target.rows.find(r=>dest.get(r.id)===part&&!used.has(r.id)&&key(target,r)===key(source,row));
    if(!match){
      if(![start,start+1].some(i=>source.basis[row.id]?.[i])&&!(containsTerm&&source.basis[row.id]?.f))continue;
      if(rows.length>=500)throw Error("500행을 초과해 불러올 수 없어요.");
      match={id:crypto.randomUUID(),cells:{area:owner(source,row,"area").cells.area,group:owner(source,row,"group").cells.group,name:row.cells.name}};
      const sameArea=rows.filter(r=>dest.get(r.id)===part&&owner(view,r,"area").cells.area===match!.cells.area);
      const inGroup=sameArea.filter(r=>owner(view,r,"group").cells.group===match!.cells.group).at(-1);
      const anchor=inGroup??sameArea.at(-1);
      if(anchor){
        extend(anchor.id,"area",match.id);
        match.cells.area="";
        if(inGroup){extend(anchor.id,"group",match.id);match.cells.group="";}
      }
      rows.splice(anchor?rows.indexOf(anchor)+1:rows.findIndex(r=>r.id==="sum-"+part),0,match);
      dest.set(match.id,part);
      excludedMap[match.id]=excluded(source,row);
    }
    used.add(match.id);
    const input={...basis[match.id]};
    for(const k of [String(start),String(start+1),...(containsTerm?["f"]:[])]){
      const v=source.basis[row.id]?.[k];
      if(v)input[k]=v;else delete input[k];
    }
    basis[match.id]=input;
  }
  return calculate({...view,term,rows,basis,excluded:excludedMap});
}
