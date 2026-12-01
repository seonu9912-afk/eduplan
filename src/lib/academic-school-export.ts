import { buildAcademicWorkbook, serializeAcademicWorkbook, type ExportData } from "./academic-workbook";
import { buildSchoolTables, schoolTablesToHwpx, type SchoolExportOptions } from "./academic-school-report";
import type { AnnualPlan, calculateAcademic } from "./academic";
import type { PaperSize } from "exceljs";
export async function exportSchoolExcel(year:number,plan:AnnualPlan,data:ExportData,options:SchoolExportOptions,schoolName:string,label:string,linkedReport?:ReturnType<typeof calculateAcademic>){
 const book=await buildAcademicWorkbook(year,plan,data,options,label,linkedReport);
 for(const [kind,name] of [["annual","연간 학사력"],["events","행사 목록"],["hours","시수 확보 현황"]] as const)if(!options.selected.includes(kind)){const sheet=book.getWorksheet(name);if(sheet)book.removeWorksheet(sheet.id);}
 for(const t of buildSchoolTables(year,plan,data,options,schoolName,label,linkedReport)){
  const sheet=book.addWorksheet(t.name,{pageSetup:{paperSize:(options.paper==="A3"?8:9) as PaperSize,orientation:t.orientation,fitToPage:true,fitToWidth:1,fitToHeight:t.kind==="monthly"?1:0,printTitlesRow:"1:3"}});
  sheet.addRow([t.title]);sheet.mergeCells(1,1,1,t.headers.length);
  sheet.addRow([t.note]);sheet.mergeCells(2,1,2,t.headers.length);
  const grouped=!!t.weeklyGrades?.length;
  if(grouped){const grades=t.weeklyGrades!;sheet.addRow(t.headers.map((h,i)=>i<9||i===t.headers.length-1?h:(i-9)%grades.length===0?h.split("\n")[0]:""));sheet.addRow(t.headers.map((h,i)=>i<9||i===t.headers.length-1?"":h.split("\n")[1]));for(let c=1;c<=9;c++)sheet.mergeCells(3,c,4,c);sheet.mergeCells(3,t.headers.length,4,t.headers.length);for(let c=10;c<t.headers.length;c+=grades.length)if(grades.length>1)sheet.mergeCells(3,c,3,c+grades.length-1);}
  else sheet.addRow(t.headers);
  sheet.addRows(t.rows);
  sheet.views=[{state:"frozen",ySplit:grouped?4:3}];sheet.pageSetup.printTitlesRow=grouped?"1:4":"1:3";
  t.widths.forEach((w,i)=>sheet.getColumn(i+1).width=w);
  sheet.getRow(1).font={bold:true,size:15,color:{argb:"FF173E82"}};sheet.getRow(1).height=27;
  sheet.getRow(2).font={size:10,color:{argb:"FF52667F"}};sheet.getRow(2).height=30;sheet.getRow(2).alignment={wrapText:true,vertical:"middle"};
  for(let r=3;r<=sheet.rowCount;r++){
    const row=sheet.getRow(r);const header=r===3||grouped&&r===4;const total=row.getCell(1).value==="학기 합계"||row.getCell(1).value==="학기 계";
    let lines=1;
    for(let c=1;c<=t.headers.length;c++){
     const cell=row.getCell(c);cell.font={name:"맑은 고딕",size:10,bold:header||total,color:{argb:"FF24354B"}};
     cell.alignment={vertical:t.kind==="monthly"&&!header?"top":"middle",horizontal:header||total?"center":(t.kind==="monthly"||c===t.headers.length||t.kind==="creative"&&c===4?"left":"center"),wrapText:true};
     cell.border={top:{style:"thin",color:{argb:"FFDCE4EF"}},bottom:{style:"thin",color:{argb:"FFDCE4EF"}},left:{style:"thin",color:{argb:"FFDCE4EF"}},right:{style:"thin",color:{argb:"FFDCE4EF"}}};
     if(header||total)cell.fill={type:"pattern",pattern:"solid",fgColor:{argb:"FFE8EFF9"}};
     lines=Math.max(lines,String(cell.value??"").split("\n").reduce((n,s)=>n+Math.max(1,Math.ceil(s.length/Math.max(5,t.widths[c-1]/1.5))),0));
    }
    row.height=Math.min(409,Math.max(t.kind==="monthly"&&!header?75:23,lines*14+6));
  }
 }
 if(!book.worksheets.length)throw Error("출력할 자료가 없습니다.");
 return serializeAcademicWorkbook(book,options.paper);
}
export async function exportSchoolHwpx(year:number,plan:AnnualPlan,data:ExportData,options:SchoolExportOptions,schoolName:string,label:string,linkedReport?:ReturnType<typeof calculateAcademic>){
 const tables=buildSchoolTables(year,plan,data,options,schoolName,label,linkedReport);
 if(!tables.length)throw Error("한글 출력 자료를 선택해 주세요.");
 const {exportTeachingHwpx}=await import("./teaching-hwpx");
 return exportTeachingHwpx(schoolTablesToHwpx(tables,year+"학년도 "+schoolName+" 학사일정 및 창의적 체험활동 계획"));
}
