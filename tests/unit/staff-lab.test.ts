import {insertRow,removeRows,editColumn} from "../../src/lib/lab/structure";
import {mergeTableCells,unmergeCells} from "../../src/lib/dynamic-table-presentation";
import {upgrade} from "../../src/lib/lab/staff";
import {dept} from "../../src/lib/lab/changes";
import { expect, it } from "vitest";
import { closeDuties,applyDue,decisions,personId,schoolYear,linkRooms,changes } from "../../src/lib/lab/changes";
import { cellText } from "../../src/lib/dynamic-table";
import { convert } from "../../src/lib/dynamic-table-clipboard";
import { assignmentTable, directory, example, registry, review, sortRows, effectiveRights, selectionSummary } from "../../src/lib/lab/staff";

it("keeps assignments by row ID, including after rename, reorder and JSON restore", () => {
  const book = example();
  expect(review(book)).toEqual([]);
  const people = directory(book.staff);
  const col = assignmentTable(book.work,people).columns[3];
  expect(col.options.choices).toHaveLength(8);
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
  book.rooms.rows[6].cells={...book.rooms.rows[6].cells,person:{ids:["T003"],note:""}};
  expect(review(book)).toHaveLength(2);
});

it("accepts a unique name and refuses ambiguous or inactive matches",()=>{
  const book=example(),people=directory(book.staff),col=book.work.columns[3];
  const resolve=(name:string)=>convert(name,col,registry.get(col.type)!,undefined,{references:{"lab-person":people}});
  expect(resolve("김하늘")).toEqual({ids:["T001"],note:""});
  expect(resolve("이서진(음악)")).toEqual({ids:["T007"],note:""});
  expect(()=>resolve("이서진")).toThrow("동명이인");
  expect(resolve("신수연")).toEqual({ids:["T008"],note:""});
  expect(resolve("전입자")).toEqual({ids:[],note:"전입자"});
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
  book.work.rows[0].cells.rights=["시간표"];
  book.accounts={T001:{email:"teacher1@example.com",linked:true}};
  expect(effectiveRights(book,"T001")).toEqual([]);
  const first=closeDuties(book,"2020-03-01",{},[],{});
  expect(effectiveRights(first,"T001")).toEqual(["시간표"]);
  const edit=structuredClone(first.work);
  edit.rows[1].cells.person=edit.rows[0].cells.person;
  edit.rows[1].cells.rights=["시간표","교육과정"];
  const pending=closeDuties(linkRooms(first,edit),"2099-04-01",{T002:"휴직"},[],{});
  expect(effectiveRights(pending,"T001")).toEqual(["시간표"]);
  const active=applyDue(pending,"2099-04-01");
  expect(effectiveRights(active,"T001")).toEqual(["시간표","교육과정"]);
  expect(active.history![0].staff.rows[1].cells.state).toEqual(["재직"]);
});
it("proposes same-subject handoffs inside the school year only",()=>{
  const book=closeDuties(example(),"2020-03-01",{},[],{});
  const work=structuredClone(book.work);
  work.rows[0].cells.person={ids:[],note:"전입자"};
  const next=linkRooms(book,work);
  const incoming=[{id:"new",cells:{name:"전입자",subject:"국어",state:["재직"]}}];
  expect(changes(next).incoming).toEqual(["전입자"]);
  expect(schoolYear("2021-02-28")).toBe(2020);
  expect(decisions(next,"2021-02-28",{T001:"휴직"},incoming)[0].to).toBe("new");
  expect(decisions(next,"2021-03-01",{T001:"휴직"},incoming)).toEqual([]);
  const closed=closeDuties(next,"2021-02-28",{T001:"휴직"},incoming,{T001:"new"});
  expect(closed.work.rows[0].cells.home).toEqual(["1-1"]);
  expect(closed.staff.rows[0].cells.state).toEqual(["휴직"]);
  expect(closed.rooms.rows.some(r=>personId(r)==="T001")).toBe(false);
  const restore=structuredClone(closed.work);
  restore.rows[0].cells.person={ids:["T001"],note:""};
  const back=linkRooms(closed,restore);
  expect(changes(back).returning.map(r=>r.id)).toEqual(["T001"]);
  const returned=closeDuties(back,"2021-03-01",{new:"전출"},[],{});
  expect(returned.staff.rows[0].cells.state).toEqual(["재직"]);
  expect(returned.history![1].staff.rows[0].cells.state).toEqual(["휴직"]);
});

it("ignores empty cells when showing selection statistics",()=>{
  const {staff}=example();
  staff.rows[0].cells.extra0="2";staff.rows[2].cells.extra0="6";
  expect(selectionSummary(staff,{row:0,end:7,col:6,right:6})).toBe("개수 2 · 합계 8 · 평균 4");
});

it("resolves the department for every merged row before and after closing",()=>{
  for(const first of [true,false]){
    const book=example(),area={top:0,bottom:1,left:0,right:0};
    book.work.rows[1].cells.dept="";
    if(!first)book.work.rows[0].cells.dept="";
    book.work=mergeTableCells(book.work,area);
    book.work.rows[0].cells.dept="교무지원부";
    book.work=insertRow(book.work,1);
    const closed=closeDuties(book,"2021-03-01",{},[],{});
    const work=closed.history![0].work;
    expect(work.rows.slice(0,3).map(r=>dept(work,r))).toEqual(Array(3).fill("교무지원부"));
    expect(dept(unmergeCells(work,{...area,bottom:2}),work.rows[2])).toBe("");
    const shortened=removeRows(work,0,0);
    expect(dept(shortened,shortened.rows[1])).toBe("교무지원부");
  }
});
it("retains optional columns and dimensions by ID when reopening",()=>{
  const book=example();
  book.work.sizes={rows:{2:66},cols:{3:231}};
  book.work=editColumn(book.work,0,"insert","연번");
  book.work=editColumn(book.work,4,"right");
  const work=upgrade(JSON.parse(JSON.stringify(book))).work;
  expect(work.columns[0].name).toBe("연번");
  expect(work.columns[5].id).toBe("person");
  expect(work.sizes?.cols[5]).toBe(231);
  expect(()=>editColumn(work,5,"remove")).toThrow();
  expect(editColumn(work,0,"remove").columns[0].id).toBe("dept");
});
