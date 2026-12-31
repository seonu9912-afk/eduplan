import { expect, it } from "vitest";
import { cellText } from "../../src/lib/dynamic-table";
import { convert } from "../../src/lib/dynamic-table-clipboard";
import { assignmentTable, directory, example, registry, review, sortRows, effectiveRights, selectionSummary } from "../../src/lib/lab/staff";

it("keeps assignments by row ID, including after rename, reorder and JSON restore", () => {
  const book = example();
  expect(review(book)).toEqual([]);
  const people = directory(book.staff);
  const col = assignmentTable(book.work,people).columns[2];
  expect(col.options.choices).toHaveLength(7);
  expect(people[2].label).not.toBe(people[6].label);
  const type = registry.get(col.type)!;
  const selected = convert(people[6].label,col,type,undefined,{references:{"lab-person":people}});
  expect(selected).toEqual({ids:["T007"],note:""});
  book.work.rows[0].cells.person = selected;
  book.staff.rows[6].cells.name = "새이름";
  book.staff.rows.reverse();
  const copy:typeof book = JSON.parse(JSON.stringify(book));
  expect(cellText(col,copy.work.rows[0].cells.person,directory(copy.staff),registry)).toContain("새이름");
});
it("flags leave, orphaned assignments and duplicate primary homerooms", () => {
  const book = example();
  book.staff.rows[0].cells.state=["휴직"];
  expect(review(book)).toHaveLength(2);
  book.staff.rows.shift();
  expect(review(book)).toHaveLength(2);
  book.rooms.rows.push({...book.rooms.rows[1],id:"another"});
  expect(review(book)).toHaveLength(3);
  book.rooms.rows[6].cells={...book.rooms.rows[6].cells,role:["공동담임"]};
  expect(review(book)).toHaveLength(2);
});

it("accepts a unique name and refuses ambiguous or inactive matches",()=>{
  const book=example(),people=directory(book.staff),col=book.work.columns[2];
  const resolve=(name:string)=>convert(name,col,registry.get(col.type)!,undefined,{references:{"lab-person":people}});
  expect(resolve("김하늘")).toEqual({ids:["T001"],note:""});
  expect(resolve("이서진(음악)")).toEqual({ids:["T007"],note:""});
  expect(()=>resolve("이서진")).toThrow("동명이인");
  expect(()=>resolve("신수연")).toThrow();
  expect(people[0].label).not.toContain("T001");
});
it("sorts full records and puts blank rows last in either direction",()=>{
  const book=example();
  book.staff.rows.splice(1,0,{id:"blank",cells:{}});
  for(const d of [1,-1]){
    const next=sortRows(book.staff,[],{row:-1,end:127,col:0},d);
    expect(next.rows.at(-1)?.id).toBe("blank");
    expect(next.rows.find(r=>r.cells.name==="김하늘")?.id).toBe("T001");
  }
});

it("combines only linked active staff grants and follows reassignments",()=>{
  const book=example();
  book.work.rows[0].cells.rights=["시간표 관리"];
  expect(effectiveRights(book,"T001")).toEqual([]);
  book.accounts={T001:{email:"teacher1@example.com",linked:true}};
  expect(effectiveRights(book,"T001")).toEqual(["시간표 관리"]);
  book.work.rows[1].cells.person=book.work.rows[0].cells.person;
  book.work.rows[1].cells.rights=["시간표 관리","수업배당 관리"];
  expect(effectiveRights(book,"T001")).toEqual(["시간표 관리","수업배당 관리"]);
  book.work.rows[1].cells.person={ids:["T002"],note:""};
  expect(effectiveRights(book,"T001")).toEqual(["시간표 관리"]);
  book.staff.rows[0].cells.state=["휴직"];
  expect(effectiveRights(book,"T001")).toEqual([]);
});
it("ignores empty cells when showing selection statistics",()=>{
  const {staff}=example();
  staff.rows[0].cells.extra0="2";staff.rows[2].cells.extra0="6";
  expect(selectionSummary(staff,{row:0,end:7,col:6,right:6})).toBe("개수 2 · 합계 8 · 평균 4");
});
