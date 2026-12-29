import { z } from "zod";
import type { DynamicTable, TableColumn } from "./dynamic-table";

const memo = /^memo:[0-9a-f-]{36}$/i;
const term = /^[1-6]:[12]:(total|weekly|freeTotal|freeWeekly|freeAdjustment)$/;
const key = z.string().refine(id=>memo.test(id)||term.test(id)||
  ["area","subject","group","standard","normal","delta","free","freeDelta"].includes(id));
const unique=(ids:string[])=>new Set(ids).size===ids.length;
const color=z.string().regex(/^#[0-9a-f]{6}$/i);
const special=z.string().regex(/^(band|header|total-\d{1,2}|count)$/);
const edge=z.object({s:z.number().int().min(0).max(13),cl:z.object({rgb:color})});
const format=z.object({
  row:z.union([special,z.uuid()]), column:key,
  font:z.string().trim().max(80).regex(/^[\p{L}\p{N} .,_-]+$/u).optional(),
  size:z.number().min(1).max(400).optional(),
  border:z.object({t:edge.optional(),b:edge.optional(),l:edge.optional(),r:edge.optional()}).optional(),
  vertical:z.number().int().min(0).max(3).optional(), bg:color.optional(), ink:color.optional(),
  bold:z.boolean().optional(), italic:z.boolean().optional(), underline:z.boolean().optional(),
  align:z.number().int().min(0).max(4).optional(), wrap:z.boolean().optional(),
}).strict();
export type GridFormat=z.infer<typeof format>;

export function partner(id:string){
  const names:Record<string,string>={weekly:"total",total:"weekly",freeTotal:"freeWeekly",freeWeekly:"freeTotal"};
  const [grade,semester,field]=id.split(":");
  return term.test(id)&&names[field] ? [grade,semester,names[field]].join(":") : undefined;
}

// Only allow curriculum data and bounded formatting through the existing versioned save.
// Workbook resources, formulas and engine-specific command payloads stay on the client.
export const curriculumLayoutSchema=z.object({
  order:z.array(key).max(100).refine(unique),
  removed:z.array(z.string().regex(term)).max(24).refine(unique),
  extras:z.array(z.object({
    id:z.string().regex(memo),name:z.string().trim().min(1).max(100),
    cells:z.record(z.uuid(),z.union([z.string().max(2000),z.number().finite(),z.boolean()])),
  }).strict()).max(30),
  widths:z.record(key,z.number().finite().min(24).max(1200)),
  heights:z.record(z.uuid(),z.number().finite().min(12).max(600)),
  titles:z.record(key,z.string().trim().min(1).max(100)).optional(),
  bands:z.record(key,z.string().trim().min(1).max(100)).optional(),
  hidden:z.array(key).max(100).optional(),
  hiddenRows:z.array(z.uuid()).max(500).optional(),
  merges:z.array(z.object({
    rows:z.array(z.uuid()).min(1).max(500).refine(unique),
    columns:z.array(key).min(1).max(100).refine(unique),
    mode:z.enum(["normal","sum"]).optional(),
  }).strict()).max(500).optional(),
  formats:z.array(format).max(3000),
}).strict().refine(x=>unique(x.extras.map(c=>c.id))&&
  x.removed.every(id=>!!partner(id)&&!x.removed.includes(partner(id)!)&&!x.order.includes(id))&&
  x.extras.every(c=>x.order.includes(c.id))&&
  x.order.every(id=>!memo.test(id)||x.extras.some(c=>c.id===id)),
  "같은 학기의 총시수와 주당 시수 중 한 열은 남겨 주세요.")
  .refine(x=>JSON.stringify(x).length<=500000,"메모와 서식의 저장 한도를 초과했습니다.");
export type CurriculumLayout=z.infer<typeof curriculumLayoutSchema>;

export function layoutOf(source?:CurriculumLayout):CurriculumLayout{
  return source??{order:[],removed:[],extras:[],widths:{},heights:{},formats:[]};
}

export function visibleColumns(table:DynamicTable, layout:CurriculumLayout):TableColumn[]{
  const columns=[...table.columns,...layout.extras.map(({id,name})=>({
    id,name,type:"text",width:146,typeVersion:1,options:{},
  }))].filter(c=>!layout.removed.includes(c.id));
  const rank=new Map(layout.order.map((id,i)=>[id,i]));
  return columns.sort((a,b)=>(rank.get(a.id)??Infinity)-(rank.get(b.id)??Infinity))
    .map(c=>({...c,width:layout.widths[c.id]??c.width}));
}

export function arrangeColumns(layout:CurriculumLayout, current:string[], next:(string|null)[], newId:()=>string){
  let extras=[...layout.extras];
  const removed=[...layout.removed];
  for(const id of current.filter(id=>!next.includes(id))){
    if(memo.test(id))extras=extras.filter(c=>c.id!==id);
    else if(partner(id)&&next.includes(partner(id)!))removed.push(id);
    else throw Error(partner(id)?"같은 학기의 총시수와 주당 시수 중 한 열은 남겨 주세요.":"편성에 필요한 기본 열은 삭제할 수 없습니다.");
  }
  const order=next.map(id=>{
    if(id!==null){
      if(!current.includes(id))throw Error("열 연결을 확인하세요.");
      return id;
    }
    const extra={id:"memo:"+newId(),name:"메모 "+(extras.length+1),cells:{}};
    extras.push(extra);
    return extra.id;
  });
  // A free-semester toggle can temporarily omit fields. Keep their relative position.
  for(const [i,id] of layout.order.entries())if(!current.includes(id)&&!order.includes(id))order.splice(i,0,id);
  return curriculumLayoutSchema.parse({...layout,order,removed,extras,
    widths:Object.fromEntries(Object.entries(layout.widths).filter(([id])=>order.includes(id))),
    hidden:layout.hidden?.filter(id=>order.includes(id)),
    merges:layout.merges?.filter(m=>m.columns.every(id=>order.includes(id)||removed.includes(id))),
    formats:layout.formats.filter(f=>order.includes(f.column)||removed.includes(f.column))});
}

export function restoreColumns(layout:CurriculumLayout,current:string[]){
  const order=layout.order.length?[...layout.order]:[...current];
  for(const id of layout.removed){
    const i=order.indexOf(partner(id)!);
    order.splice(i<0?order.length:i+Number(/weekly$/i.test(id)),0,id);
  }
  return {...layout,order,removed:[]};
}

export function remapLayout(layout:CurriculumLayout|undefined,map:(id:string)=>string|null){
  if(!layout)return;
  function rename<T>(values:Record<string,T>){
    return Object.fromEntries(Object.entries(values).flatMap(([id,v])=>{
      const next=map(id);
      return next?[[next,v]]:[];
    }));
  }
  return {...layout,heights:rename(layout.heights),
    hiddenRows:layout.hiddenRows?.flatMap(id=>map(id)??[]),
    merges:layout.merges?.flatMap(m=>{
      const rows=m.rows.flatMap(id=>map(id)??[]);
      return rows.length*m.columns.length>1?[{...m,rows}]:[];
    }),
    extras:layout.extras.map(c=>({...c,cells:rename(c.cells)})),
    formats:layout.formats.flatMap(f=>{const row=special.safeParse(f.row).success?f.row:map(f.row);return row?[{...f,row}]:[];})};
}
