import {
  columnTypes, createColumnRegistry, fixedSheet, isReference, type DynamicTable, type TableRow,
} from "../dynamic-table";

export const tabs = [
  { value: "staff", label: "교직원 명부" },
  { value: "work", label: "업무분장" },
  { value: "rooms", label: "담임 배정" },
] as const;
export type Tab = (typeof tabs)[number]["value"];
export type LabBook = Record<Tab, DynamicTable>;
export const states = ["재직", "휴직", "퇴사"];
const person = columnTypes.find(type => type.editor === "reference")!;
export const registry = createColumnRegistry([...columnTypes, {
  ...person, id: "lab-person", label: "교직원",
  valid: v => isReference(v) && v.ids.length <= 1 && !v.note.trim(),
}]);

const choice = (choices: string[]) => ({ type: "select", options: { choices } });
const assigned = (id: string) => ({ ids: [id], note: "" });
export function example(): LabBook {
  const staff = [
    ["김하늘","국어","교무지원부","부장"],
    ["윤가람","수학","교무지원부","기획"],
    ["이서진","영어","교육과정부","부장"],
    ["정다온","역사","교육과정부","담당"],
    ["박지안","체육","학생생활부","부장"],
    ["최은재","과학","학생생활부","담당"],
    ["이서진","음악","교육연구부","담당"],
    ["신수연","미술","교육연구부","담당"],
  ].map(([name, subject, dept, role], i) => ({
    id: "T00" + (i + 1),
    cells: { name, subject, dept, role, position: "교사", state: [i === 7 ? "휴직" : "재직"] },
  }));
  const dept = { id: "dept", name: "부서", width: 168 };
  const member = { id: "person", type: "lab-person", width: 245 };
  const note = { id: "note", name: "비고", width: 240 };
  return {
    staff: fixedSheet([
      { id: "name", name: "성명" }, { id: "position", name: "직위" },
      { id: "subject", name: "담당교과" }, dept, { id: "role", name: "직책" },
      { id: "state", name: "상태", ...choice(states) }, note,
    ], staff),
    work: fixedSheet([
      dept, { id: "task", name: "업무명", width: 180 }, { ...member, name: "담당자" },
      { id: "role", name: "역할", ...choice(["주담당","공동담당","지원"]) },
      { id: "detail", name: "세부 업무", width: 320 }, note,
    ], ["교무 총괄","교무 기획","교육과정 편성","시간표","생활교육","기숙사 운영","수업 연구"]
      .map((task,i) => ({ id:"job"+i, cells: {
        dept: staff[i].cells.dept, task, person: assigned(staff[i].id), role:["주담당"],
      }}))),
    rooms: fixedSheet([
      { id:"grade", name:"학년", ...choice(["1학년","2학년","3학년"]) },
      { id:"room", name:"반", ...choice(Array.from({length:15},(_,i)=>i+1+"반")) },
      { ...member, name:"담임교사" },
      { id:"role", name:"구분", ...choice(["담임","공동담임","부담임"]) }, note,
    ], staff.slice(0,6).map(({id},i)=>({ id:"room"+i, cells:{
      grade:[Math.floor(i/2)+1+"학년"], room:[i%2+1+"반"], person:assigned(id), role:["담임"],
    }}))),
  };
}

function text(row: TableRow, key: string) {
  return String(row.cells[key] ?? "").trim();
}
export function directory(table: DynamicTable) {
  return table.rows.filter(row=>text(row,"name")).map(row=>{
    const subject = text(row,"subject");
    return {
      id: row.id, active: text(row,"state")==="재직",
      label: text(row,"name") + (subject ? " ("+subject+")" : "") + " · " + row.id.slice(0,8),
    };
  });
}

// Only offer active staff. Stored references survive row moves, renaming and leave.
export function assignmentTable(table: DynamicTable, people: ReturnType<typeof directory>) {
  const choices = people.filter(p=>p.active).map(p=>p.label);
  return {...table, columns:table.columns.map(c=>c.type==="lab-person"
    ? {...c, options:{...c.options, choices}} : c)};
}
export function review(book: LabBook) {
  const issues: { tab: Tab; message: string }[] = [];
  const staff = new Map(book.staff.rows.map(row=>[row.id,row]));
  const homerooms = new Set<string>();
  for (const {value:tab,label} of tabs) {
    book[tab].rows.forEach((row,i)=>{
      const warn = (message:string) => issues.push({tab,message:label+" "+(i+1)+"번째 행 · "+message});
      if (tab==="staff") {
        if (!text(row,"name") || !states.includes(text(row,"state"))) warn("성명과 상태를 확인하세요.");
        return;
      }
      const ref = row.cells.person;
      const member = isReference(ref) && ref.ids.length ? staff.get(ref.ids[0]) : undefined;
      if (!member || !text(member,"name")) warn("담당자를 지정하세요.");
      else if (text(member,"state")!=="재직") warn(text(member,"name")+" 재직 상태 확인");
      if (tab==="work" && !text(row,"task")) warn("업무명을 입력하세요.");
      if (tab==="rooms") {
        const key = text(row,"grade")+" "+text(row,"room");
        if (!text(row,"grade") || !text(row,"room") || !text(row,"role")) warn("학년·반·구분을 확인하세요.");
        else if (text(row,"role")==="담임") {
          if (homerooms.has(key)) warn(key+" 담임 중복 · 공동담임 여부 확인");
          homerooms.add(key);
        }
      }
    });
  }
  return issues;
}
