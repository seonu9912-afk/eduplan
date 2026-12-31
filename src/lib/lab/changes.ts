import {isReference,type TableRow} from "../dynamic-table";
import {emptyRow,type LabBook,type LabTable,type Edition} from "./staff";

export const personId=(r:TableRow)=>isReference(r.cells.person)?r.cells.person.ids[0]:"";
export const val=(r:TableRow,k:string)=>String(r.cells[k]??"").trim();
export const today=()=>new Date(Date.now()+9*3600000).toISOString().slice(0,10);
export const schoolYear=(date:string)=>Number(date.slice(0,4))-(date.slice(5,7)<"03"?1:0);
const home=(r:TableRow)=>val(r,"grade").replace("학년","")+"-"+val(r,"room").replace("반","");
const names=(r:TableRow)=>Array.isArray(r.cells.home)?r.cells.home:[];
export function projectHomes(book:LabBook):LabBook{
  const map=new Map<string,string[]>();
  for(const r of book.rooms.rows){
    const id=personId(r);
    if(!id||!val(r,"grade")||!val(r,"room"))continue;
    map.set(id,[...new Set([...(map.get(id)??[]),home(r)])]);
  }
  return {...book,work:{...book.work,rows:book.work.rows.map(r=>({...r,cells:{...r.cells,home:personId(r)?map.get(personId(r))??[]:names(r)}}))}};
}
export function linkRooms(book:LabBook,work:LabTable):LabBook{
  const before=new Map(book.work.rows.map(r=>[r.id,r]));
  const active=new Set(work.rows.map(personId));
  const wanted=new Map<string,Set<string>>();
  for(const r of book.work.rows){
    const id=personId(r);
    if(id&&!active.has(id))wanted.set(id,new Set());
  }
  for(const r of work.rows){
    const prior=before.get(r.id),id=personId(r);
    if(!id||prior&&personId(prior)===id&&String(names(prior))===String(names(r)))continue;
    const requested=wanted.get(id)??new Set<string>();
    for(const key of names(r))requested.add(key);
    if(!prior||personId(prior)!==id){
      for(const other of work.rows)if(personId(other)===id&&other.id!==r.id)
        for(const k of names(other))requested.add(k);
      if(!requested.size)continue;
    }
    wanted.set(id,requested);
  }
  if(!wanted.size)return {...book,work};
  const retiredRows=book.rooms.retiredRows.slice();
  const rows=book.rooms.rows.filter(item=>{
    const targets=wanted.get(personId(item));
    if(!targets||targets.has(home(item))||!val(item,"grade")||!val(item,"room"))return true;
    retiredRows.push(item);
    return false;
  });
  for(const [id,targets] of wanted)for(const k of targets){
    if(rows.some(item=>personId(item)===id&&home(item)===k))continue;
    const [g,n]=k.split("-");
    const index=retiredRows.findIndex(item=>personId(item)===id&&home(item)===k);
    if(index>=0)rows.push(...retiredRows.splice(index,1));
    else rows.push({id:crypto.randomUUID(),cells:{grade:[g+"학년"],room:[n+"반"],person:{ids:[id],note:""}}});
  }
  return projectHomes({...book,work,rooms:{...book.rooms,rows,retiredRows}});
}
export function dept(table:LabTable,r:TableRow){
  const span=table.presentation?.merges.find(m=>m.columnId==="dept"&&m.rowIds.includes(r.id));
  return val(span?table.rows.find(x=>x.id===span.rowIds[0])??r:r,"dept");
}
export function changes(book:LabBook){
  const used=new Set(book.work.rows.map(personId));
  const incoming=new Set<string>();
  for(const r of book.work.rows){
    const v=r.cells.person;
    if(isReference(v)&&v.note.trim())incoming.add(v.note.trim());
  }
  return {
    absent:book.staff.rows.filter(r=>val(r,"name")&&val(r,"state")==="재직"&&!used.has(r.id)),
    returning:book.staff.rows.filter(r=>val(r,"state")==="휴직"&&used.has(r.id)),
    incoming:Array.from(incoming),
  };
}
export function decisions(book:LabBook,date:string,departures:Record<string,string>,incoming:TableRow[]){
  const prior=book.history?.filter(h=>h.date<=date).at(-1);
  if(!prior||schoolYear(prior.date)!==schoolYear(date))return [];
  const removed=changes(book).absent.filter(r=>["휴직","전출","퇴직"].includes(departures[r.id]));
  const candidates=[...changes(book).returning,...incoming];
  return removed.map(row=>{
    const subject=val(row,"subject");
    const matching=candidates.filter(r=>subject&&val(r,"subject")===subject);
    const unique=matching.length===1&&removed.filter(r=>val(r,"subject")===subject).length===1;
    return {row,to:unique?matching[0].id:""};
  });
}
export function closeDuties(book:LabBook,date:string,departures:Record<string,string>,incoming:TableRow[],transfers:Record<string,string>):LabBook{
  const diff=changes(book);
  if(!date||date<(book.history?.at(-1)?.date??""))throw Error("마지막 마감일 이후의 적용일을 선택하세요.");
  if(diff.absent.some(r=>!departures[r.id]))throw Error("인사 변동을 선택하세요.");
  if(new Set(Object.values(transfers)).size!==Object.keys(transfers).length)throw Error("인수자는 한 번씩만 지정할 수 있어요.");
  const work={...book.work,rows:book.work.rows.map(r=>{
    const v=r.cells.person;
    if(!isReference(v)||!v.note.trim())return r;
    const teacher=incoming.find(t=>val(t,"name")===v.note.trim());
    if(!teacher)throw Error("전입 교직원을 확인하세요.");
    return {...r,cells:{...r.cells,person:{ids:[teacher.id],note:""}}};
  })};
  const staff={...book.staff,rows:[...book.staff.rows.map(r=>{
    const state=departures[r.id]||(diff.returning.includes(r)?"재직":"");
    return state?{...r,cells:{...r.cells,state:[state]}}:r;
  }),...incoming]};
  if(staff.rows.length>500)throw Error("교직원 명부는 500행까지 지원합니다.");
  const linked=linkRooms(book,work);
  const active=new Set(staff.rows.filter(r=>val(r,"state")==="재직").map(r=>r.id));
  const invalid=linked.rooms.rows.some(r=>!emptyRow(linked.rooms,r)&&!active.has(personId(r)));
  if(invalid)throw Error("담임 배정에서 재직하지 않는 교직원이나 빈 성명을 확인하세요.");
  const entry:Edition={date,staff,work:linked.work,rooms:linked.rooms,transfers,
    departments:[...new Set(work.rows.map(r=>dept(work,r)).filter(Boolean))]};
  return applyDue({...book,work:linked.work,rooms:linked.rooms,closedWork:true,history:[...book.history??[],entry],
    scheduled:date,publishedStaff:book.publishedStaff??book.staff},today());
}
export function applyDue(book:LabBook,date:string):LabBook{
  if(!book.scheduled||book.scheduled>date)return book;
  const entry=book.history?.at(-1);
  if(!entry)return book;
  return {...book,scheduled:undefined,staff:entry.staff,publishedStaff:entry.staff,work:entry.work,rooms:entry.rooms};
}
export function issues(book:LabBook){
  const warnings:string[]=[];
  const heads=new Map<string,number>();
  for(const r of book.work.rows){
    if(emptyRow(book.work,r))continue;
    const name=dept(book.work,r);
    if(name)heads.set(name,(heads.get(name)??0)+(r.cells.head===true?1:0));
  }
  for(const [name,n] of heads)if(n!==1)warnings.push(name+" · 부서장 "+n+"명");
  return warnings;
}
