import {readDraft} from "../draft-storage";
import {autonomous,calculate,moveTerm,owner,sections,template,type FilePlan,type Kind,type Plan} from "./plan";
import type {TableRow} from "../dynamic-table";
import {normalizePresentation} from "../dynamic-table-presentation";

type Subject={
  version?:number;
  name:string;area:string;group:string;part:string;auto:boolean;exclude?:boolean;
  inputs:Plan["basis"][string];removed?:boolean;
};
type Grade={weeks?:number[];term?:number|null;items:Record<string,Subject>};
export type Curriculum={version?:number;views:Record<string,FilePlan>;grades:Record<string,Grade>};
export const emptyCurriculum=():Curriculum=>({views:{},grades:{}});
const grades=[0,1,2];
const gradeKey=(kind:Kind,year:number,g:number)=>(kind==="annual"?year-g:year)+":"+g;
const same=(a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b);

// Template rows following the optional volunteer activity have different numeric IDs.
function templateIds(kind:Kind){
  const p=template(kind,2027),parts=sections(p);
  const ids=new Map<string,string>();
  for(const row of p.rows){
    const part=parts.get(row.id);
    if(part&&part!=="subjects")ids.set(row.id,part+"-"+row.cells.name);
  }
  return ids;
}
const stable={annual:templateIds("annual"),cohort:templateIds("cohort")};
const identity=(kind:Kind,row:TableRow)=>stable[kind].get(row.id)??row.id;
function slice(p:Plan,g:number,kind:Kind):Grade{
  const parts=sections(p),items:Grade["items"]={};
  const term=Math.floor(p.term/2)===g?p.term:null;
  const terms=[2*g,2*g+1];
  for(const row of p.rows){
    const part=parts.get(row.id);
    if(!part||part==="free"&&term===null)continue;
    const inputs:Subject["inputs"]={};
    const basis=p.basis[row.id]??{};
    for(const k of [...terms,...term===null?[]:["f"]])if(basis[k])inputs[k]=basis[k];
    items[identity(kind,row)]={
      part,inputs,name:String(row.cells.name??""),auto:part==="subjects"&&autonomous(p,row),
      area:String(owner(p,row,"area").cells.area??""),group:String(owner(p,row,"group").cells.group??""),
      exclude:p.excluded[row.id],
    };
  }
  return {items,term,weeks:terms.map(i=>Number(p.rows[0].cells["w"+i]))};
}

// A single versioned write stores the local layout and shared grade edits atomically.
// Only changed entries are published so an untouched grade never replaces another year's work.
export function commitView(book:Curriculum,kind:Kind,year:number,before:Plan,file:FilePlan):Curriculum{
  const next={...book.grades},version=(book.version??0)+1;
  for(const g of grades){
    const key=gradeKey(kind,year,g),prev=slice(before,g,kind),after=slice(file.draft,g,kind);
    const existing=next[key];
    const grade={...existing,items:{...existing?.items}};
    if(!same(prev.weeks,after.weeks))grade.weeks=after.weeks;
    if(prev.term!==after.term)grade.term=after.term;
    for(const [id,item] of Object.entries(after.items)){
      if(same(item,prev.items[id]))continue;
      if(!prev.items[id]&&!item.name&&!Object.keys(item.inputs).length)continue;
      grade.items[id]={...item,version};
    }
    for(const [id,item] of Object.entries(prev.items)){
      if(!after.items[id]&&!(item.part==="free"&&after.term===null))
        grade.items[id]={...item,inputs:{},removed:true,version};
    }
    if(Object.keys(grade.items).length||grade.weeks||grade.term!==undefined)next[key]=grade;
  }
  return {version,grades:next,views:{...book.views,[kind+":"+year]:file}};
}
function addSubject(p:Plan,id:string,item:Subject,parts:Map<string,string>){
  if(p.rows.length>=500)throw Error("연결한 과목을 포함하면 500행을 초과해요.");
  const row:TableRow={id,cells:{area:item.area,group:item.group,name:item.name}};
  const peers=p.rows.filter(r=>parts.get(r.id)===item.part&&owner(p,r,"area").cells.area===item.area);
  const group=peers.filter(r=>owner(p,r,"group").cells.group===item.group).at(-1);
  const anchor=group??peers.at(-1);
  if(anchor){
    const join=(key:string)=>{
      const list=p.presentation?.merges;
      const m=list?.find(m=>m.columnId===key&&m.rowIds.includes(anchor.id));
      if(m)m.rowIds.splice(m.rowIds.indexOf(anchor.id)+1,0,id);
      else list?.push({mode:"normal",columnId:key,rowIds:[anchor.id,id]});
    };
    join("area");row.cells.area="";
    if(group){for(const k of ["group","base","diff","change"])join(k);row.cells.group="";}
  }
  const at=anchor?p.rows.indexOf(anchor)+1:p.rows.findIndex(r=>r.id==="sum-"+item.part);
  p.rows.splice(at,0,row);
  parts.set(row.id,item.part);
  return row;
}
export function linkedView(book:Curriculum,kind:Kind,year:number,source?:Plan){
  const data=grades.map(g=>book.grades[gradeKey(kind,year,g)]);
  const initial=source??template(kind,year);
  const terms=data.flatMap(d=>d?.term==null?[]:[d.term]);
  const term=terms.includes(initial.term)?initial.term:terms[0]??initial.term;
  const p=structuredClone(moveTerm(initial,kind,year,term));
  const parts=sections(p),rows=new Map<string,TableRow>();
  for(const row of p.rows){
    const part=parts.get(row.id);
    if(part)rows.set(identity(kind,row),row);
  }
  p.autonomous??={};
  const removed=new Set<string>(),versions=new Map<string,number>();
  for(const [g,d] of data.entries()){
    if(!d)continue;
    d.weeks?.forEach((n,i)=>{p.rows[0].cells["w"+(2*g+i)]=n;});
    for(const [id,item] of Object.entries(d.items)){
      if(item.part==="free"&&g!==Math.floor(term/2))continue;
      let row=rows.get(id);
      if(!row){
        if(item.removed)continue;
        row=addSubject(p,id,item,parts);rows.set(id,row);
      }
      const basis=p.basis[row.id]??={};
      for(const key of [2*g,2*g+1,...g===Math.floor(term/2)?["f"]:[]]){
        if(item.inputs[key])basis[key]=item.inputs[key];else delete basis[key];
      }
      if((versions.get(id)??-1)>(item.version??0))continue;
      versions.set(id,item.version??0);
      if(item.removed){removed.add(row.id);continue;}
      removed.delete(row.id);
      row.cells.name=item.name;
      if(owner(p,row,"group")===row)row.cells.group=item.group;
      if(owner(p,row,"area")===row)row.cells.area=item.area;
      p.autonomous[row.id]=item.auto;
      if(item.exclude==null)delete p.excluded[row.id];else p.excluded[row.id]=item.exclude;
    }
  }
  // Keep a shared subject while another grade still needs its row.
  for(const id of removed){
    if(Object.keys(p.basis[id]??{}).length)continue;
    for(const m of p.presentation?.merges??[]){
      if(m.rowIds[0]===id&&m.rowIds.length>1){
        const target=p.rows.find(r=>r.id===m.rowIds[1]);
        const old=p.rows.find(r=>r.id===id);
        if(target&&old)target.cells[m.columnId]=old.cells[m.columnId];
      }
      m.rowIds=m.rowIds.filter(k=>k!==id);
    }
    p.rows=p.rows.filter(r=>r.id!==id);
  }
  return calculate({...p,...normalizePresentation(p)});
}
export async function loadCurriculum(prefix:string,userId:string,kind:Kind,year:number){
  const key=prefix+"linked";
  const saved=await readDraft<Curriculum>(key,userId);
  let book=saved?.document??emptyCurriculum();
  const other=kind==="annual"?"cohort":"annual";
  const candidates:[Kind,number][]=[...grades.map(g=>[other,kind==="annual"?year-g:year+g] as [Kind,number]),[kind,year]];
  for(const [k,y] of candidates){
    const id=k+":"+y;
    if(book.views[id])continue;
    const legacy=await readDraft<FilePlan>(prefix+id,userId);
    if(!legacy)continue;
    const imported=commitView(emptyCurriculum(),k,y,template(k,y),legacy.document);
    const merged={...book.grades};
    for(const [grade,legacyGrade] of Object.entries(imported.grades)){
      const shared=merged[grade];
      merged[grade]={...legacyGrade,...shared,items:{...legacyGrade.items,...shared?.items}};
    }
    book={version:book.version??1,views:{...book.views,...imported.views},grades:merged};
  }
  return {saved,book};
}
