import {
  columnTypes, createColumnRegistry, fixedSheet, isReference, type DynamicTable, type TableRow, cellText,
} from "../dynamic-table";

export const tabs = [
  { value: "staff", label: "교직원 명부" },
  { value: "work", label: "업무분장" },
  { value: "rooms", label: "담임 배정" },
] as const;
export type Tab = (typeof tabs)[number]["value"];
export type Sizes={rows:Record<number,number>;cols:Record<number,number>};
export type LabTable=DynamicTable & {sizes?:Sizes};
export type LabBook = Record<Tab, LabTable> & {accounts?:Record<string,{email:string;linked:boolean}>};
export const rights=["교직원 관리","학사일정 관리","교육과정 편성","수업배당 관리","시간표 관리","교수학습 및 평가 관리"];
const spare=Array.from({length:26},(_,i)=>({id:"extra"+i,name:"",width:140}));
export const emptyRow=(table:DynamicTable,row:TableRow)=>!table.columns.some(c=>{
  const v=row.cells[c.id];
  return isReference(v)?v.ids.length>0||!!v.note:!!String(v??"").trim();
});
export const states = ["재직", "휴직", "퇴사"];
const person = columnTypes.find(type => type.editor === "reference")!;
export const registry = createColumnRegistry([...columnTypes, {
  ...person, id: "lab-person", label: "교직원",
  display:(v,refs)=>isReference(v)?v.ids.map(id=>refs?.find(r=>r.id===id)?.label??"명부 확인").join(", "):"",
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
    dept,role,cells: { name, subject, email:"teacher"+(i+1)+"@example.com", position: "교사", state: [i === 7 ? "휴직" : "재직"] },
  }));
  const dept = { id: "dept", name: "부서", width: 168 };
  const member = { id: "person", type: "lab-person", width: 245 };
  const note = { id: "note", name: "비고", width: 240 };
  return {
    staff: fixedSheet([
      { id: "name", name: "성명" }, { id: "position", name: "직위" },
      { id: "subject", name: "담당교과" }, { id:"email",name:"이메일",width:285 },
      { id: "state", name: "상태", ...choice(states) }, note,...spare,
    ], staff.map(({id,cells})=>({id,cells}))),
    work: fixedSheet([
      dept, { id: "task", name: "직책", width: 145 }, { ...member, name: "성명" },
      { id: "detail", name: "담당 업무", width: 440 },
      { id:"rights",name:"권한",type:"select",options:{multiple:true,choices:rights},width:220 }, ...spare,
    ], ["교무 총괄","교무 기획","교육과정 편성","시간표","생활교육","기숙사 운영","수업 연구"]
      .map((task,i) => ({ id:"job"+i, cells: {
        dept: staff[i].dept, task:staff[i].role, detail:task, person: assigned(staff[i].id),
      }}))),
    rooms: fixedSheet([
      { id:"grade", name:"학년", ...choice(["1학년","2학년","3학년"]) },
      { id:"room", name:"반", ...choice(Array.from({length:15},(_,i)=>i+1+"반")) },
      { ...member, name:"담임교사" },
      { id:"role", name:"구분", ...choice(["담임","공동담임","부담임"]) }, note,...spare,
    ], staff.slice(0,6).map(({id},i)=>({ id:"room"+i, cells:{
      grade:[Math.floor(i/2)+1+"학년"], room:[i%2+1+"반"], person:assigned(id), role:["담임"],
    }}))),
  };
}

function text(row: TableRow, key: string) {
  return String(row.cells[key] ?? "").trim();
}
export function directory(table: DynamicTable) {
  const people=table.rows.filter(row=>text(row,"name")).map(row=>{
    const name=text(row,"name"), subject=text(row,"subject");
    return {id:row.id,name,active:text(row,"state")==="재직",label:name+(subject?" ("+subject+")":"")};
  });
  return people.map(p=>people.some(q=>q!==p&&q.label===p.label)
    ? {...p,label:p.label+" · 명부 "+(table.rows.findIndex(r=>r.id===p.id)+2)+"행"}:p);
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
      if(emptyRow(book[tab],row))return;
      const warn = (message:string) => issues.push({tab,message:label+" "+(i+1)+"번째 행 · "+message});
      if (tab==="staff") {
        if (!text(row,"name") || !states.includes(text(row,"state"))) warn("성명과 상태를 확인하세요.");
        return;
      }
      const ref = row.cells.person;
      const member = isReference(ref) && ref.ids.length ? staff.get(ref.ids[0]) : undefined;
      if (!member || !text(member,"name")) warn("담당자를 지정하세요.");
      else if (text(member,"state")!=="재직") warn(text(member,"name")+" 재직 상태 확인");
      if (tab==="work" && !text(row,"task")) warn("직책을 입력하세요.");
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


// Preserve old cells by ID (including hidden legacy fields) when opening a v1 draft.
export function upgrade(book:LabBook){
  const template=example();
  const next={...book};
  for(const {value} of tabs)next[value]={...book[value],columns:template[value].columns};
  return next;
}

export function sortRows(table:LabTable,people:ReturnType<typeof directory>,pos:{row:number;end:number;col:number},direction:number){
  const rows=table.rows.slice(), column=table.columns[pos.col];
  let first=Math.max(0,pos.row),last=Math.min(rows.length-1,pos.end);
  if(pos.row===pos.end){first=0;last=rows.length-1;}
  if(!column||last<first)return table;
  const spans=new Map<number,number>();
  for(const m of table.presentation?.merges??[]){
    const start=rows.findIndex(r=>r.id===m.rowIds[0]),end=start+m.rowIds.length-1;
    if(end<first||start>last)continue;
    if(start<first||end>last)throw Error("병합된 부서를 모두 포함해 선택하세요.");
    spans.set(start,Math.max(end,spans.get(start)??start));
  }
  const groups:TableRow[][]=[];
  for(let i=first;i<=last;){
    let end=i;
    for(let j=i;j<=end;j++)end=Math.max(end,spans.get(j)??j);
    groups.push(rows.slice(i,end+1));i=end+1;
  }
  const label=(group:TableRow[])=>group.map(r=>cellText(column,r.cells[column.id],people,registry).trim()).find(Boolean)??"";
  const collator=new Intl.Collator("ko",{numeric:true});
  groups.sort((a,b)=>{
    const x=label(a),y=label(b);
    return Number(a.every(r=>emptyRow(table,r)))-Number(b.every(r=>emptyRow(table,r)))||
      Number(!x)-Number(!y)||direction*collator.compare(x,y);
  });
  rows.splice(first,last-first+1,...groups.flat());
  return {...table,rows};
}

export function effectiveRights(book:LabBook,id:string){
  const member=book.staff.rows.find(r=>r.id===id),account=book.accounts?.[id];
  if(!member||text(member,"state")!=="재직"||!account?.linked||account.email!==text(member,"email").toLowerCase()||
    book.staff.rows.some(r=>r.id!==id&&text(r,"email").toLowerCase()===account.email))return [];
  const grants=new Set<string>();
  for(const row of book.work.rows){
    const person=row.cells.person;
    if(isReference(person)&&person.ids.includes(id)&&Array.isArray(row.cells.rights))
      for(const grant of row.cells.rights)if(rights.includes(grant))grants.add(grant);
  }
  return Array.from(grants);
}
export function selectionSummary(table:DynamicTable,pos:{row:number;end:number;col:number;right:number}){
  if(pos.end===pos.row&&pos.col===pos.right)return "";
  let count=0,n=0,sum=0;
  const cols=table.columns.slice(pos.col,pos.right+1);
  for(const row of table.rows.slice(Math.max(0,pos.row),pos.end+1)){
    for(const col of cols){
      const val=row.cells[col.id];
      if(isReference(val)?!val.ids.length:!String(val??"").trim())continue;
      count++;
      if((typeof val==="string"||typeof val==="number")&&Number.isFinite(Number(val))){
        n++;sum+=Number(val);
      }
    }
  }
  return count?"개수 "+count+(n?" · 합계 "+sum.toLocaleString("ko")+" · 평균 "+(sum/n).toLocaleString("ko"):""):"";
}
