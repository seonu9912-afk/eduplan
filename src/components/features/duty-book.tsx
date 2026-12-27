"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { DynamicTableEditor } from "@/components/ui/dynamic-table";
import { confirmDialog } from "@/components/ui/feedback-dialog";
import { Notice } from "@/components/common";
import { PageToolbar, ToolbarGroup } from "@/components/ui/page-toolbar";
import { dynamicDraftTableSchema } from "@/lib/dynamic-teaching-draft";
import { normalizePresentation } from "@/lib/dynamic-table-presentation";
import type { Context } from "@/lib/models";
import type { TeacherDirectory } from "@/lib/staffing";
import { type DynamicTable, fixedSheet, defaultColumnRegistry } from "@/lib/dynamic-table";
import { planningDomains } from "@/lib/planning-completion";
import { type StaffAppointment } from "@/lib/staffing";
import type { manageDuties } from "@/app/operations-actions";

const snapshot = z.object({
  revision: z.number().int(),
  startsOn: z.string().nullable(),
  scheduled: z.string().nullable(),
  identities: z.record(z.string(), z.uuid()),
  positions: z.array(z.object({
    sheet:dynamicDraftTableSchema.optional(),
    id: z.uuid(), department: z.string(), title: z.string(),
    people: z.array(z.uuid()), permissions: z.array(z.string()),
  })),
});
const domainLabels = new Map(Object.entries(planningDomains).map(([id, label]) => [label as string, id]));

const core = ["department","title","people","permissions","roles"];
const registry = new Map([...defaultColumnRegistry].filter(([,type])=>type.editor!=="reference"));

// Store presentation and user-defined columns once. Built-in assignments are
// always reconstructed from the validated IDs, never from saved display text.
function layout(table:DynamicTable) {
  return normalizePresentation({...table,retiredRows:[],
    columns:table.columns.map(c=>core.includes(c.id)?{...c,options:{appearance:c.options.appearance}}:c),
    rows:table.rows.map(r=>({id:r.id,cells:Object.fromEntries(Object.entries(r.cells).filter(([id])=>!core.includes(id)))}))});
}

function buildSheet(data: z.infer<typeof snapshot>, people: Map<string, string>) {
  const names = new Map(Array.from(people, ([name, id]) => [id, name]));
  const base=fixedSheet([
    { id: "department", name: "부서", options:{allowCustom:true,choices:[...new Set(data.positions.map(p=>p.department).filter(Boolean))]} },
    { id: "title", name: "담당 업무", width: 200 },
    { id: "people", name: "담당자", type: "select", width: 185,
      options: { multiple: true, choices: [...people.keys()] } },
    { id: "permissions", name: "업무 권한", type: "select", width: 160,
      options: { multiple: true, choices: [...domainLabels.keys()] } },
    {id:"roles",name:"담임·부장",width:165},
  ], data.positions.length ? data.positions.map(({ id, department, title, people, permissions }) => ({
    id, cells: { department, title,
      people: people.map(key => names.get(key) ?? "재확인 필요 " + key),
      permissions: permissions.map(key => planningDomains[key as keyof typeof planningDomains]) },
  })) : [{ id: crypto.randomUUID(), cells: {} }]);
  const extra=data.positions[0]?.sheet;
  if(!extra)return base;
  const columns:DynamicTable["columns"]=extra.columns.map(column=>{
    const original=base.columns.find(c=>c.id===column.id);
    return original?{...original,options:{...original.options,appearance:column.options.appearance}}:column;
  });
  for(const c of base.columns)if(!columns.some(column=>column.id===c.id))columns.push(c);
  const values=new Map(extra.rows.map(r=>[r.id,r.cells]));
  return normalizePresentation({...base,columns,presentation:extra.presentation,retiredColumns:extra.retiredColumns,
    rows:base.rows.map(r=>({...r,cells:{...values.get(r.id),...r.cells}}))});
}

function selections(value: unknown, choices: Map<string, string>) {
  if (value == null) return [];
  if (!Array.isArray(value)) throw Error("선택값을 확인하세요.");
  return value.map(name => {
    const id = choices.get(name);
    if (!id) throw Error("변경된 명부 또는 업무 권한을 다시 선택하세요.");
    return id;
  });
}

export function DutyBook({context,staff,directory,subjects,onDirty,manage,onStaff,onRefresh,onOpenDirectory}: {
  context:Context; directory:TeacherDirectory[]; manage:typeof manageDuties;
  onStaff:(person:StaffAppointment|null)=>void; onRefresh:()=>void; onOpenDirectory:()=>void;
  staff: StaffAppointment[]; subjects: Map<string,string>; onDirty: (dirty:boolean) => void;
}) {
  const workspace=context.workspace.id;
  const admin=context.role==="admin";
  const active=directory.filter(p=>p.active);
  const [model, setModel] = useState<{ revision:number; table:DynamicTable; people:Map<string,string>; scheduled:string|null }>();
  const [date, setDate] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading,setLoading] = useState(true);
  const [saving,setSaving] = useState(false);
  const open=useEffectEvent(()=>{void run("open")});
  useEffect(()=>{const id=setTimeout(open,0);return ()=>clearTimeout(id)},[]);
  const [notice, setNotice] = useState({ error:false, message:"" });

  const [dirty,setDirty] = useState(false);
  const attempted = useRef<DynamicTable | undefined>(undefined);
  const autoSave = useEffectEvent(() => {
    if (model && attempted.current !== model.table) void run("draft");
  });
  useEffect(() => {
    if (!dirty || busy) return;
    const timer = window.setTimeout(autoSave,1500);
    return () => window.clearTimeout(timer);
  },[dirty,busy,model]);

  async function run(mode:"open"|"draft"|"confirm"|"cancel") {
    if (busy) return;
    if(mode==="draft")setSaving(true);
    setBusy(true);
    try {
      const people = model?.people ?? new Map<string,string>();
      if (!model) {

        const labels = active.map(p => p.display_name+"("+(subjects.get(p.primary_subject_id ?? "") ?? "교과 미지정")+")");
        active.forEach((p, i) => {
          const label = labels.indexOf(labels[i])===labels.lastIndexOf(labels[i]) ? labels[i] : labels[i]+" · "+p.id;
          people.set(label, p.id);
        });
      }
      if (mode==="cancel" && !await confirmDialog("예정된 적용을 취소할까요? 최신 작성본은 초안으로 남고 현재 적용 중인 권한은 유지됩니다.")) return;
      if (mode==="draft") attempted.current=model?.table;
      const entries = model && mode!=="cancel" ? model.table.rows.map(({id, cells},index) => ({
        ...(index===0?{sheet:layout(model.table)}:{}),
        id, department:String(cells.department ?? "").trim(), title:String(cells.title ?? "").trim(),
        people:selections(cells.people,people), permissions:selections(cells.permissions,domainLabels),
      })) : null;
      if(mode==="confirm"&&entries?.some(row=>!row.title))throw Error("담당 업무가 없는 행을 채우거나 삭제한 후 확정하세요.");
      const assigned = new Set(entries?.flatMap(position=>position.people));
      const unassigned = staff.filter(person=>person.status==="재직" && !assigned.has(person.id));
      if (mode==="confirm" && unassigned.length && !await confirmDialog({
        title:"미배정 교직원 "+unassigned.length+"명을 확인해 주세요",
        description:unassigned.map(p=>p.display_name).join(", ")+" · 모두 근무 상태를 유지합니다. 변경이 필요하면 취소 후 명부에서 수정하세요.",
        confirmLabel:"근무 상태 유지",
      })) return;
      if (mode==="confirm" && !(await confirmDialog({
        title: "업무분장을 확정할까요?",
        description: (date || "지금") + "부터 이 표의 업무 권한이 기존 업무분장 권한을 대체합니다. 미배정 인원의 근무 상태와 별도 부여 권한은 유지합니다.",
        confirmLabel:"확정",
      }))) return;
      const response = admin ? await manage({workspaceId:workspace, expected:model?.revision ?? 0,
        entries, cancelBooking:mode==="cancel", applyOn:mode==="confirm" ? date || "today" : null}) : {ok:true as const,data:{revision:0,positions:[],identities:{},scheduled:null,startsOn:null}};
      if (!response.ok) throw Error(response.error);
      const data = snapshot.parse(response.data);
      if(data.revision===0){
        data.positions=active.map(person=>({id:crypto.randomUUID(),department:person.department,
          title:person.duties,people:[person.id],permissions:[]}));
      }
      const current = new Map(staff.filter(p=>p.status==="재직"&&p.teacher_id).map(p=>[p.teacher_id,p.id]));
      for(const position of data.positions) {
        position.people = [...new Set(position.people.map(id=>current.get(data.identities[id]) ?? id))];
      }
      if(mode==="draft"&&model){
        setModel(latest=>latest?{...latest,revision:data.revision,scheduled:data.scheduled}:latest);
        if(latestTable.current!==model.table)return;
      }else{
        const table=buildSheet(data,people);
        latestTable.current=table;
        setModel({revision:data.revision,scheduled:data.scheduled,people,table});
      }
      if(mode==="confirm"||mode==="cancel")onRefresh();
      setDirty(false);
      setNotice({error:false,message:!admin?"명부 기준 · 조회 전용":data.startsOn ? data.startsOn+" 적용 확정본" : data.revision ? "임시 저장됨" : "명부 기준 · 확정 전"});
      onDirty(false);
    } catch (error) {
      setNotice({error:true,message:error instanceof Error ? error.message : "저장하지 못했습니다. 입력을 유지합니다."});
    } finally { setBusy(false);setSaving(false);setLoading(false); }
  }
  const latestTable=useRef<DynamicTable|null>(null);
  const roles=(value:unknown)=>{
    if(!Array.isArray(value))return [];
    return value.flatMap(label=>{
      const person=active.find(p=>p.id===model?.people.get(label));
      if(!person)return [];
      const cls=context.classes.find(c=>c.id===person.homeroom_class_id);
      const labelText=[cls?cls.grade+"-"+cls.class_number:person.homeroom_class_id?"학급 확인":"",person.is_department_head?"부장":""].filter(Boolean).join(" · ");
      return [{id:person.id,text:(value.length>1?person.display_name+" ":"")+(labelText||"비담임")}];
    });
  };
  return <section className="staff-duty-sheet" aria-label="업무분장표">
    <PageToolbar className="no-print">
      <ToolbarGroup><h2 className="ep-page-toolbar-title">업무분장표</h2>
        <span className="muted-small" role="status">{loading?"불러오는 중…":saving?"저장 중…":!notice.error&&notice.message}</span>
      </ToolbarGroup>
      <ToolbarGroup className="heading-actions">
        <Button variant="outline" size="sm" onClick={onOpenDirectory}>교직원 명부 보기</Button>
        <Button variant="outline" size="sm" onClick={()=>window.print()}>인쇄</Button>
        {admin&&model&&<>
          <Button variant="outline" size="sm" disabled={busy} onClick={()=>run("draft")}>임시 저장</Button>
          <Button size="sm" disabled={busy||!!model.scheduled} onClick={()=>run("confirm")}>업무분장 확정</Button>
        </>}
      </ToolbarGroup>
    </PageToolbar>
    {notice.error&&<Notice {...notice}/>}
    {!model ? !loading&&<Button disabled={busy} onClick={()=>run("open")}>다시 불러오기</Button> : <>
      <DynamicTableEditor mode={admin&&(!busy||saving)?"write":"read"} frameless allowRows
        registry={registry} protectedColumns={core} allowColumnSettings allowArchive={false}
        calculated={{roles:r=>roles(r.cells.people).map(item=>item.text).join(", ")}}
        renderDisplay={({column,row})=>column.id==="roles"?roles(row.cells.people).map(item=>{
          const person=staff.find(p=>p.id===item.id);
          return admin&&person?<button type="button" key={item.id} className="op-linked" aria-label={person.display_name+" 담임·부장 수정"} onClick={()=>onStaff(person)}>{item.text}</button>:<span key={item.id}>{item.text} </span>;
        }):undefined}
        onDeleteRows={async (rows,remove)=>{
          if(!await confirmDialog("선택한 업무 자리 "+rows.length+"개를 삭제할까요? 교직원 명부와 현재 적용 중인 권한은 유지됩니다."))return;
          if(latestTable.current===model.table)remove();
        }}
        historyKey={workspace} table={model.table} onChange={change}/>
      {admin&&<div className="heading-actions no-print">
        <label>적용일 (비우면 즉시) <input type="date" value={date} disabled={busy} onChange={e=>setDate(e.target.value)}/></label>
        {model.scheduled && <Button variant="outline" disabled={busy||dirty} onClick={()=>run("cancel")}>{model.scheduled} 적용 예약 취소</Button>}
        <span className="muted-small">담임·부장 셀에서 명부를 수정하면 즉시 반영됩니다.</span>
      </div>}
    </>}
  </section>;

  function change(table:DynamicTable){
    if(!model)return;
    latestTable.current=table;
    setModel({...model,table});setDirty(true);onDirty(true);
    setNotice({error:false,message:"저장 예정"});
  }
}
