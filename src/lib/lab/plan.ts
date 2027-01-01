import {fixedSheet,type TableRow,type TableColumn} from "../dynamic-table";
import {custom} from "./structure";
import type {LabTable} from "./staff";

export type Kind="annual"|"cohort";
export const labels={annual:"당해연도 편성표",cohort:"신입생 3개년 편성표"};
export const terms=Array.from({length:6},(_,i)=>(1+Math.floor(i/2))+"학년 "+(1+i%2)+"학기");
type Input={weekly:boolean;value:number};
export type Plan=LabTable & {
  supply?:import("./supply").Supply; printView?:LabTable; schoolCounts?:number[];
  term:number; basis:Record<string,Record<string,Input>>;
  autonomous?:Record<string,boolean>;
  excluded:Record<string,boolean>;
};
export type FilePlan={draft:Plan;closed:boolean;published?:Plan};
const round=(n:number)=>Math.round(n*1e8)/1e8;
const tenth=(n:number)=>Math.round(n*10)/10;
const numeric=(n:unknown)=>typeof n==="number"?n:0;
export const summary=(id:string)=>id.startsWith("sum-")||id==="weeks";
function columns(kind:Kind,year:number,term:number){
  function col(id:string,name:string,width=55,group="",type="hours"){
    return {id,name,width,type,options:{appearance:{group,merge:true}}};
  }
  const pairs=terms.flatMap((_,i)=>{
    const grade=Math.floor(i/2);
    const group=(grade+1)+"학년\n("+(year+(kind==="annual"?0:grade))+"년 적용)";
    const pair=[col("h"+i,(i%2+1)+"학기",55,group),col("w"+i,"주당\n시수",52,group)];
    if(i%2&&grade===Math.floor(term/2))
      pair.push(...["hf","delta","wf"].map((id,j)=>col(id,[(term%2+1)+"학기","조정\n시수","주당\n시수"][j],55,group,"number")));
    return pair;
  });
  return [
    col("area","영역",70,"","text"),col("group","교과군",136,"","text"),col("name","과목 / 활동",158,"","text"),
    col("base","기준\n시수",60),col("regular","편성\n시수",55,"학기제"),col("diff","20%\n증감",55,"학기제","number"),
    col("applied","편성\n시수",55,"자유학기제"),col("change","20%\n증감",55,"자유학기제","number"),...pairs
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
      if(code==="subjects")for(const key of ["base","diff","change"])span(key,start);
    }
    span("area",first);
    if(code!=="subjects")for(const key of ["base","diff","change"])span(key,first);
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
  // Keep the original identifiers of subsequent activities in older drafts.
  const placeholder=rows.find(r=>r.cells.group==="학교자율시간")!;
  rows.splice(rows.indexOf(placeholder),1);
  for(const merge of merges)merge.rowIds=merge.rowIds.filter(id=>id!==placeholder.id);
  return calculate({...fixedSheet(columns(kind,year,0),rows),presentation:{merges,styles:[]},basis:{},term:0,excluded:{}});
}
export function withSheetSpace(p:Plan):Plan{
  if(p.columns.some(c=>custom(c.id)))return p;
  const extra=Array.from({length:26},(_,i)=>({id:"custom-spare-"+i,name:""}));
  return {...p,columns:[...p.columns,...fixedSheet(extra,[]).columns]};
}
export function sections(p:LabTable){
  let part="subjects";
  const result=new Map<string,string>();
  for(const r of p.rows){
    if(r.id==="sum-count")break;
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
function captionCell(p:LabTable,id:string,key:string){
  if(!summary(id)||!custom(key))return false;
  const index=(k:string)=>p.columns.findIndex(c=>c.id===k);
  const col=index(key);
  return col>index("area")&&col<index(id==="weeks"?"change":"name");
}
export function lockedCell(p:Plan){
  const parts=sections(p);
  return (r:TableRow,c:TableColumn)=>{
    if(captionCell(p,r.id,c.id))return true;
    if(custom(c.id)||!summary(r.id)&&!parts.has(r.id))return false;
    if(r.id==="weeks")return !/^[hw]\d$/.test(c.id);
    if(summary(r.id))return true;
    const part=parts.get(r.id);
    if(c.id==="base")return owner(p,r,part==="subjects"?"group":"area")!==r;
    if(/^\w\d$/.test(c.id))return part==="free";
    return !["area","group","name","hf","delta","wf"].includes(c.id);
  };
}
export function autonomous(p:Plan,r:TableRow){
  return p.autonomous?.[r.id]??(owner(p,r,"group").cells.group==="학교자율시간");
}
export function excluded(p:Plan,r:TableRow){
  return p.excluded[r.id]??(autonomous(p,r)||/체육|예술|음악|미술|선택/.test(String(owner(p,r,"group").cells.group)));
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
    const keys=m.columnIds??[m.columnId];
    if(m.rowIds.some(id=>keys.some(key=>captionCell(next,id,key))))throw Error("제목 영역은 병합할 수 없어요.");
    const outside=keys.every(custom);
    if(!outside&&m.rowIds.some(id=>summary(id)||parts.get(id)!==parts.get(m.rowIds[0])))
      throw Error("같은 영역의 자료 행 안에서 병합하세요.");
  }
  const old=new Map(before.rows.map(r=>[r.id,r]));
  for(const r of next.rows){
    if(r.id==="weeks"){
      const cells={...r.cells};
      for(let i=0;i<6;i++)if(cells["h"+i]!==before.rows[0].cells["h"+i])cells["w"+i]=cells["h"+i];
      next={...next,rows:[{...r,cells},...next.rows.slice(1)]};
    }
    if(!parts.has(r.id))continue;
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
    if(prev.delta!==r.cells.delta){
      const delta=r.cells.delta;
      if(delta==null)delete input.f;
      else{
        const regular=input[before.term];
        const base=regular?regular.value*(regular.weekly?Number(next.rows[0].cells["w"+before.term]):1):0;
        if(typeof delta!=="number"||!Number.isFinite(delta)||round(base+delta)<0)
          throw Error("조정 후 시수는 0 이상이어야 해요.");
        input.f={weekly:false,value:round(base+delta)};
      }
    }
    basis[r.id]=input;
  }
  return calculate({...before,...next,basis});
}
// A separate table below the plan follows cell addresses, not semester IDs.
function keepNotesInPlace(p:Plan,cols:TableColumn[]):Plan{
  const end=p.rows.findIndex(r=>r.id==="sum-count");
  if(end<0||end===p.rows.length-1||cols.every((c,i)=>p.columns[i]?.id===c.id))return p;
  const notes=new Set(p.rows.slice(end+1).map(r=>r.id));
  const ids=new Map(p.columns.map((c,i)=>[c.id,cols[i]?.id]));
  const key=(id:string)=>ids.get(id)??id;
  const rows=p.rows.map(r=>notes.has(r.id)?{...r,cells:Object.fromEntries(
    Object.entries(r.cells).map(([id,value])=>[key(id),value])
  )}:r);
  const presentation=p.presentation&&{
    styles:p.presentation.styles.map(s=>notes.has(s.rowId)?{...s,columnId:key(s.columnId)}:s),
    merges:p.presentation.merges.map(m=>notes.has(m.rowIds[0])?
      {...m,columnId:key(m.columnId),columnIds:m.columnIds?.map(key)}:m),
  };
  const styles=(p as Plan & {labStyles?:Record<string,unknown>}).labStyles;
  const labStyles=styles&&Object.fromEntries(Object.entries(styles).map(([id,value])=>{
    const [row,col]=JSON.parse(id);
    return [notes.has(row)?JSON.stringify([row,key(col)]):id,value];
  }));
  return {...p,rows,presentation,...(labStyles?{labStyles}:{})};
}
export function moveTerm(p:Plan,kind:Kind,year:number,term:number){
  const cols=fixedSheet(columns(kind,year,term),[]).columns;
  // Preserve worksheet positions when the free semester moves.
  p.columns.forEach((c,i)=>{if(custom(c.id))cols.splice(i,0,c);});
  const widths:Record<number,number>={};
  cols.forEach((c,i)=>{
    const w=p.sizes?.cols[p.columns.findIndex(old=>old.id===c.id)];
    if(w)widths[i]=w;
  });
  return calculate({...keepNotesInPlace(p,cols),term,columns:cols,...(p.sizes?{sizes:{rows:p.sizes.rows,cols:widths}}:{})});
}
export function calculate(plan:Plan):Plan{
  const rows:TableRow[]=plan.rows.map(r=>({...r,cells:{...r.cells}}));
  const p={...plan,rows},parts=sections(p),t=p.term;
  const weeks=terms.map((_,i)=>{
    const n=Number(rows[0].cells["w"+i]);
    if(!Number.isInteger(n)||n<=0)throw Error("수업 주 수는 양의 정수로 입력하세요.");
    rows[0].cells["h"+i]=n;
    if(i===t)rows[0].cells.hf=n;
    return n;
  });
  if(!rows.some(r=>r.id==="sum-auto")){
    rows.splice(rows.findIndex(r=>r.id==="sum-subjects"),0,
      {id:"sum-auto",cells:{name:"학교자율시간 교과 시수 합계"}},
      {id:"sum-adjusted",cells:{name:"자유학기 교과 시수 합계"}});
  }
  rows[0].cells.area="수업 주수";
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
      if(parts.get(first.id)!=="free")first.cells.diff=round(sum(list,"regular")-Number(first.cells.base));
      first.cells.change=round(sum(list,"applied")-Number(first.cells.base));
    }
  }
  for(const r of rows.filter(r=>r.id.startsWith("sum-"))){
    const code=r.id.slice(4),c=r.cells;
    const list=code==="auto"?data.filter(x=>parts.get(x.id)==="subjects"&&autonomous(p,x)):
      code==="adjusted"?data.filter(x=>parts.get(x.id)==="subjects"):["total","effective","count"].includes(code)?data:data.filter(x=>parts.get(x.id)===code);
    const titles:Record<string,string>={total:"3개년 시수 총계",subjects:"교과 시수 합계",creative:"창의적 체험활동 시수 합계",free:"자유학기 활동 시수 합계"};
    c.name=titles[code]??c.name;
    c.area=c.name;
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
      if(code==="total")c.base=sum(data.filter(x=>parts.get(x.id)!=="free"),"base");
      if(code==="free")c.delta=null;
      if(code==="adjusted")for(const k of Object.keys(c))if(!custom(k)&&!["area","name","hf","delta","wf"].includes(k))c[k]=null;
      if(code==="free"){
        for(let i=0;i<6;i++)c["h"+i]=c["w"+i]=null;
        c.regular=null;
      }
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
        if(inGroup){for(const k of ["group","base","diff","change"])extend(anchor.id,k,match.id);match.cells.group="";}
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
