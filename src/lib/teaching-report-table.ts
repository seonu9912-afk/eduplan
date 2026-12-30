import {educationCellLabels} from "./education-row-links";
import {cellText,type ReferenceOption,type DynamicTable} from "./dynamic-table";
import {headerRuns,type HeaderRun} from "./dynamic-column-appearance";
import {presentationIndex,stylePalette,type CellStyle} from "./dynamic-table-presentation";

export type ReportCellFormat={span?:number;colSpan?:number;covered?:boolean;style?:CellStyle;wrap?:boolean};
export type ReportTableLayout={groups:HeaderRun[];cells:ReportCellFormat[][]};

export function dynamicTeachingReportTable(table:DynamicTable,references:readonly ReferenceOption[],crossCurricular:ReadonlyMap<string,readonly string[]>=new Map()){
  if(!table.educationLinks&&!table.presentation&&!table.columns.some(c=>c.options.appearance)){
    return {kind:"table" as const,headers:table.columns.map(c=>c.name),widths:table.columns.map(c=>c.width),
      rows:table.rows.map(row=>table.columns.map(col=>cellText(col,row.cells[col.id],references)))};
  }
  const columns=table.columns.filter(c=>c.options.appearance?.print!==false);
  const calendar=columns.find(c=>c.type==="calendar")?.id;
  const layout=presentationIndex(table,(rowId,columnId)=>[...(columnId===calendar?crossCurricular.get(rowId)??[]:[]),...educationCellLabels(table,rowId,columnId)]);
  const cells=table.rows.map(row=>columns.map(column=>{
    const span=layout.span(row.id,column.id);
    const colSpan=layout.colSpan(row.id,column.id);
    return {
      ...(span>1?{span}:{}),
      ...(colSpan>1?{colSpan}:{}),
      ...(layout.isCovered(row.id,column.id)?{covered:true}:{}),
      style:{...column.options.appearance?.style,...layout.style(row.id,column.id)},
      ...(column.options.appearance?.wrap===false?{wrap:false}:{}),
    };
  }));
  return {kind:"table" as const,headers:columns.map(c=>c.name),widths:columns.map(c=>c.width),
    rows:table.rows.map(row=>columns.map(col=>{
      const summed=layout.isSummed(row.id,col.id);
      const sumVal=summed?layout.sumValue(row.id,col.id):null;
      const value=summed&&sumVal!=null?String(sumVal):cellText(col,row.cells[col.id],references);
      const topics=col.id===calendar?crossCurricular.get(row.id)??[]:[];
      return [value,...topics.map(topic=>"범교과: "+topic),...educationCellLabels(table,row.id,col.id)].filter(Boolean).join("\n");
    })),
    layout:{groups:headerRuns(columns),cells}};
}

export function reportCellText(value:string,style?:CellStyle) {
  return style?.bullet ? value.split("\n").map(line=>line?"• "+line:line).join("\n") : value;
}

export function reportCellCss(format?:ReportCellFormat) {
  const style=format?.style;
  return {
    ...(style?.bold?{fontWeight:700}:{}),
    ...(style?.underline?{textDecoration:"underline"}:{}),
    ...(style?.color?{color:stylePalette[style.color]}:{}),
    ...(style?.h?{textAlign:style.h}:{}),
    ...(style?.v?{verticalAlign:style.v}:{}),
    ...(format?.wrap===false?{whiteSpace:"pre" as const,overflow:"hidden" as const,textOverflow:"ellipsis" as const}:{}),
  };
}
