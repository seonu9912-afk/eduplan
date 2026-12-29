import { z } from "zod";
import { cellStyleSchema } from "./dynamic-table-presentation";
import type { TableColumn } from "./dynamic-table";

export const columnAppearanceSchema=z.object({
  style:cellStyleSchema.omit({underline:true}).optional(), wrap:z.boolean().optional(), merge:z.boolean().optional(),
  group:z.string().trim().max(80).optional(), print:z.boolean().optional(),
}).strict();
export type ColumnAppearance=z.infer<typeof columnAppearanceSchema>;
export type HeaderRun={label:string;start:number;span:number};
export function headerRuns(columns:readonly TableColumn[]):HeaderRun[]{
  if(!columns.some(c=>c.options.appearance?.group))return [];
  const runs:HeaderRun[]=[];
  columns.forEach((column,start)=>{
    const label=column.options.appearance?.group??"";
    if(runs.at(-1)?.label===label)runs[runs.length-1].span++;
    else runs.push({label,start,span:1});
  });
  return runs;
}

/** Assign one header to a contiguous column range, leaving cells and other options unchanged. */
export function setColumnGroup(columns:readonly TableColumn[],start:number,end:number,label:string):TableColumn[]{
 if(!Number.isInteger(start)||!Number.isInteger(end)||start<0||end<start||end>=columns.length)throw Error("연속된 열 범위를 선택하세요.");
 const group=label.trim();
 if(group.length>80)throw Error("상위 헤더는 80자 이내로 입력하세요.");
 return columns.map((column,i)=>i<start||i>end?column:{...column,options:{...column.options,appearance:{...column.options.appearance,group}}});
}
