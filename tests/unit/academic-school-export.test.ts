import {describe,it,expect} from "vitest";
import {Workbook} from "exceljs";
import JSZip from "jszip";
import { timetableDocumentSchema } from "../../src/lib/timetable-bridge";
import {defaultAnnual,calculateAcademic} from "../../src/lib/academic";
import {buildSchoolTables} from "../../src/lib/academic-school-report";
import {exportSchoolExcel,exportSchoolHwpx} from "../../src/lib/academic-school-export";
import {recoveryPreviewContext} from "../../src/app/recovery-preview/fixture";
const fixture=()=>{
 const context=recoveryPreviewContext(), plan=defaultAnnual(context.grades);
 const data={...context,classes:[{id:"a",grade:1,class_number:1},{id:"b",grade:1,class_number:2}]};
 plan.allocations=[{id:"common",eventId:context.events[0].id,date:"2027-03-04",title:"진로체험",department:"교무",start:1,end:2,areas:{"1":"진로"}},{id:"class",eventId:context.events[0].id,classId:"a",date:"2027-03-04",title:"진로체험",department:"교무",start:1,end:1,areas:{"1":"교과"}}];
 return {plan,data,options:{paper:"A3" as const,semester:1,grade:1,selected:["weekly","creative","monthly"] as const}};
};

function withPublishedTimetable(data: ReturnType<typeof fixture>["data"]) {
  const document = timetableDocumentSchema.parse({
    year: 2027,
    status: "confirmed",
    classes: data.classes.map(c => ({ id: c.id, grade: c.grade, label: "1-" + c.class_number })),
    subjects: [{ id: "club", label: "동아리", kind: "creative_club" }],
    teachers: [], groups: [], rooms: [], dayRules: [], overrides: [],
    weekly: [{ id: "slot", scope: "class", scopeId: "a", weekday: 1, period: 1, subjectId: "club", teacherId: "", room: "" }],
  });
  return { ...data, operations: { effectiveTimetables: [{ id: "version", starts_on: "2027-03-01", document }] } };
}

describe("school academic exports",()=>{
 it("uses actual class-specific counts and semester totals",()=>{
  const {plan,data,options}=fixture();
  const report=calculateAcademic(2027,plan,data.grades,data.semesters,data.classes,true,undefined,"calendar");
  const tables=buildSchoolTables(2027,plan,data,options,"테스트중","초안");
  const weekly=tables.find(t=>t.kind==="weekly")!;
  const total=weekly.rows.at(-1)!;const subject=weekly.headers.indexOf("교과\n1학년"),career=weekly.headers.indexOf("진로\n1학년");
  expect(total[career]).toBe("1~2");
  const values=report.classTotals.filter(r=>r.grade===1&&r.semester===1).map(r=>r.counts["교과"]).sort((a,b)=>a-b);
  expect(total[subject]).toBe(values[0]+"~"+values[1]);
  expect(tables.filter(t=>t.kind==="creative").map(t=>t.rows.at(-1)?.[8])).toEqual([1,2]);
  expect(tables.every(t=>t.rows.every(r=>r.length===t.headers.length))).toBe(true);
 });
 it("does not import creative periods from the published timetable",()=>{
  const {plan,data,options}=fixture();
  const linked = withPublishedTimetable(data);
  const baseline=buildSchoolTables(2027,plan,{...data,operations:undefined},options,"테스트중","초안");
  expect(buildSchoolTables(2027,plan,linked,options,"테스트중","초안")).toEqual(baseline);
  expect(baseline.every(t=>t.note.includes("학사일정 기준"))).toBe(true);
 });
 it("keeps exported class totals and curriculum targets independent of the published timetable", async () => {
   const { plan, data, options } = fixture();
   const readHours = async (context: typeof data | ReturnType<typeof withPublishedTimetable>) => {
     const bytes = await exportSchoolExcel(2027, plan, context, { ...options, selected: ["hours"] }, "테스트중", "초안");
     const book = new Workbook();
     await book.xlsx.load(bytes.buffer as ArrayBuffer);
     return book.getWorksheet("시수 확보 현황")!;
   };
   const baseline = await readHours(data);
   const linked = await readHours(withPublishedTimetable(data));
   expect(linked.getSheetValues()).toEqual(baseline.getSheetValues());
   expect(linked.getCell("A1").text).toContain("학사일정 기준");
   expect(linked.getCell("H3").value).toBe("1~2");
   for (const [row, creative] of [[4, 1], [5, 2]]) {
     const cell = (column: string) => linked.getCell(column + row).value;
     expect(cell("H")).toBe(creative);
     expect(cell("E")).toBe(Number(cell("D")) - creative);
     expect(cell("F")).toBe(520);
     expect(cell("I")).toBe(55);
     expect(cell("K")).toBe(0);
   }
 });
 it("generates selected editable Excel and HWPX packages",async()=>{
  const {plan,data,options}=fixture();
  const excel=await exportSchoolExcel(2027,plan,data,options,"테스트중","초안");
  const book=new Workbook();await book.xlsx.load(excel.buffer as ArrayBuffer);
  expect(book.getWorksheet("1학기 주별 현황")).toBeDefined();
  expect(book.getWorksheet("연간 학사력")).toBeUndefined();
  const hwpx=await exportSchoolHwpx(2027,plan,data,{...options,selected:["creative"]},"테스트중","초안");
  const zip=await JSZip.loadAsync(hwpx);
  expect(await zip.file("mimetype")?.async("string")).toBe("application/hwp+zip");
  const xml=await zip.file("Contents/section0.xml")?.async("string");
  expect(xml).toContain("hp:tbl");expect(xml).toContain("진로체험");
 });
});
