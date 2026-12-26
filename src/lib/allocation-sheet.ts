import { fixedSheet, type DynamicTable, type TableRow } from "./dynamic-table";
import type { TimetableDocument } from "./timetable-bridge";

export type PendingActivity = { id:string; teacherId:string; subjectId:string; short:string; hours:number };
type AuthoringPlan = Pick<TimetableDocument,"teachers"|"subjects"|"classes">;
type Item = { id:string; label:string };

function directory(items:Item[]) {
  const names = new Map<string,string>();
  for(const item of items) {
    const name=items.some(p=>p.id!==item.id&&p.label===item.label) ? item.label+" · "+item.id : item.label;
    if(names.has(name))throw Error("중복된 이름과 식별자가 있습니다.");
    names.set(name,item.id);
  }
  return names;
}

export function allocations(plan: AuthoringPlan) {
  const teachers=directory(plan.teachers), subjects=directory(plan.subjects);
  const classes=plan.classes.map(c=>({id:"class-"+c.id,name:c.label,type:"hours",width:68}));
  const calculated={total:(row:TableRow)=> classes.reduce((sum,c)=>sum+Number(row.cells[c.id]??0), Number(row.cells.extra??0))};
  const sheet=(rows:TableRow[])=>fixedSheet([
    {id:"teacher",name:"교사명",type:"select",options:{choices:[...teachers.keys()]}},
    {id:"subject",name:"정식 과목명",type:"select",options:{choices:[...subjects.keys()]}},
    {id:"short",name:"단축 과목명"},...classes,
    {id:"extra",name:"N+1",type:"hours",width:75},{id:"total",name:"계",width:75,type:"hours"},
  ],rows,calculated);
  function decode(table:DynamicTable){
    const pending:PendingActivity[]=[];
    const regular: (PendingActivity & {scopeId:string; rowId:string})[]=[];
    const read=(value: unknown)=>Array.isArray(value)?String(value[0]??""):"";
    for(const [index,{id,cells}] of table.rows.entries()){
      const teacherId=teachers.get(read(cells.teacher)),subjectId=subjects.get(read(cells.subject));
      const short=String(cells.short??"").trim();
      if(!cells.total&&!teacherId&&!subjectId&&!short)continue;
      if(!teacherId||!subjectId||short.length>30||!cells.total)throw Error((index+1)+"행의 교사, 과목, 단축명과 시수를 확인하세요.");
      for(const col of [...classes,{id:"extra"}]){
        const hours=Number(cells[col.id]??0);
        if(!Number.isInteger(hours)||hours<0||hours>40)throw Error("시수는 0~40 사이 정수로 입력하세요.");
        if(!hours)continue;
        const base={teacherId,subjectId,hours,short};
        if(col.id==="extra")pending.push({...base,id});
        else regular.push({...base,id:id+"-"+col.id,rowId:id,scopeId:col.id.slice(6)});
      }
    }
    return {pending,regular};
  }
  return {calculated,sheet,decode};
}

export function composeActivities(items:PendingActivity[], classIds:string[], bundleId:string) {
  const classes=[...new Set(classIds)];
  if (!classes.length || items.length<=classes.length || new Set(items.map(x=>x.id)).size!==items.length)
    throw Error("대상 학급보다 많은 활동반 배당을 선택하세요.");
  if(new Set(items.map(x=>x.hours)).size!==1 || new Set(items.map(x=>x.teacherId)).size!==items.length)
    throw Error("활동반 시수와 동시 수업 담당 교사를 확인하세요.");
  const groups=items.map((item,i)=>({id:bundleId+"-"+i,label:"N+"+(items.length-classes.length)+" · "+(i+1)+"반",classIds:classes}));
  const groupSplits=Object.fromEntries(groups.map(g=>[g.id,{bundleId,exclusive:true,coverage:"full" as const}]));
  const lessons=items.map((item,i)=>({...item,id:groups[i].id,allocationId:item.id,scope:"group" as const,
    scopeId:groups[i].id,syncKey:bundleId,block:1,room:"",fixedDay:0,fixedPeriod:0}));
  return {groups,groupSplits,lessons};
}

type Demand = NonNullable<TimetableDocument["timetableConfig"]>["lessons"][number];

/** A joint class is one demand with multiple teachers, not parallel room reservations. */
export function composeJoint(rows: Demand[], id: string, label: string) {
  const first=rows[0];
  if(rows.length<2 || new Set(rows.map(r=>r.id)).size!==rows.length ||
    new Set(rows.map(r=>r.scopeId)).size!==rows.length)
    throw Error("서로 다른 학급의 배당을 두 개 이상 선택하세요.");
  if(rows.some(r=>r.scope!=="class" || !r.teacherId || r.subjectId!==first.subjectId ||
    r.hours!==first.hours || !r.hours || r.block!==first.block || r.room!==first.room ||
    r.fixedDay!==first.fixedDay || r.fixedPeriod!==first.fixedPeriod || r.syncKey ||
    r.leadPolicy || r.additionalTeachers?.length || JSON.stringify(r.blocks)!==JSON.stringify(first.blocks)))
    throw Error("교과·시수·특별실·연속·고정 조건이 동일한 일반 배당을 선택하세요.");
  const teachers=[...new Set(rows.map(r=>r.teacherId))];
  const group={id,label,classIds:rows.map(r=>r.scopeId),jointSources:rows.map(r=>({...r}))};
  const lesson = {...first,id,scope:"group" as const,scopeId:id,
    additionalTeachers:teachers.slice(1).map(teacherId=>({
      teacherId,role:"co" as const,occupies:true,credit:1,absence:"replace" as const,
    }))};
  return {group,lesson};
}
