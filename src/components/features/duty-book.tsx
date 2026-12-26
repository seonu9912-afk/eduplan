"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { DynamicTableEditor } from "@/components/ui/dynamic-table";
import { confirmDialog } from "@/components/ui/feedback-dialog";
import { Notice } from "@/components/common";
import { type DynamicTable, fixedSheet } from "@/lib/dynamic-table";
import { planningDomains } from "@/lib/planning-completion";
import { type StaffAppointment } from "@/lib/staffing";
import { manageDuties } from "@/app/operations-actions";

const snapshot = z.object({
  revision: z.number().int(),
  startsOn: z.string().nullable(),
  scheduled: z.string().nullable(),
  identities: z.record(z.string(), z.uuid()),
  positions: z.array(z.object({
    id: z.uuid(), department: z.string(), title: z.string(),
    people: z.array(z.uuid()), permissions: z.array(z.string()),
  })),
});
const domainLabels = new Map(Object.entries(planningDomains).map(([id, label]) => [label as string, id]));

function buildSheet(data: z.infer<typeof snapshot>, people: Map<string, string>) {
  const names = new Map(Array.from(people, ([name, id]) => [id, name]));
  return fixedSheet([
    { id: "department", name: "부서" },
    { id: "title", name: "담당 업무", width: 240 },
    { id: "people", name: "담당자", type: "select", width: 230,
      options: { multiple: true, choices: [...people.keys()] } },
    { id: "permissions", name: "업무 권한", type: "select", width: 210,
      options: { multiple: true, choices: [...domainLabels.keys()] } },
  ], data.positions.length ? data.positions.map(({ id, department, title, people, permissions }) => ({
    id, cells: { department, title,
      people: people.map(key => names.get(key) ?? "재확인 필요 " + key),
      permissions: permissions.map(key => planningDomains[key as keyof typeof planningDomains]) },
  })) : [{ id: crypto.randomUUID(), cells: {} }]);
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

export function DutyBook({ workspace, staff, subjects, onDirty }: {
  workspace: string; staff: StaffAppointment[]; subjects: Map<string,string>; onDirty: (dirty:boolean) => void;
}) {
  const [model, setModel] = useState<{ revision:number; table:DynamicTable; people:Map<string,string>; scheduled:string|null }>();
  const [date, setDate] = useState("");
  const [busy, setBusy] = useState(false);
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
    setBusy(true);
    try {
      const people = model?.people ?? new Map<string,string>();
      if (!model) {
        const active = staff.filter(p => p.status==="재직");
        const labels = active.map(p => p.display_name+"("+(subjects.get(p.primary_subject_id ?? "") ?? "교과 미지정")+")");
        active.forEach((p, i) => {
          const label = labels.indexOf(labels[i])===labels.lastIndexOf(labels[i]) ? labels[i] : labels[i]+" · "+p.id;
          people.set(label, p.id);
        });
      }
      if (mode==="cancel" && !await confirmDialog("예정된 적용을 취소할까요? 최신 작성본은 초안으로 남고 현재 적용 중인 권한은 유지됩니다.")) return;
      if (mode==="draft") attempted.current=model?.table;
      const entries = model && mode!=="cancel" ? model.table.rows.map(({id, cells}) => ({
        id, department:String(cells.department ?? "").trim(), title:String(cells.title ?? "").trim(),
        people:selections(cells.people,people), permissions:selections(cells.permissions,domainLabels),
      })) : null;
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
      const response = await manageDuties({workspaceId:workspace, expected:model?.revision ?? 0,
        entries, cancelBooking:mode==="cancel", applyOn:mode==="confirm" ? date || "today" : null});
      if (!response.ok) throw Error(response.error);
      const data = snapshot.parse(response.data);
      const current = new Map(staff.filter(p=>p.status==="재직"&&p.teacher_id).map(p=>[p.teacher_id,p.id]));
      for(const position of data.positions) {
        position.people = [...new Set(position.people.map(id=>current.get(data.identities[id]) ?? id))];
      }
      setModel({revision:data.revision, scheduled:data.scheduled, people,
        table:mode==="draft" && model ? model.table : buildSheet(data,people)});
      setDirty(false);
      setNotice({error:false,message:data.startsOn ? data.startsOn+" 적용 확정본" : data.revision ? "임시 저장본" : "새 업무분장"});
      onDirty(false);
    } catch (error) {
      setNotice({error:true,message:error instanceof Error ? error.message : "저장하지 못했습니다. 입력을 유지합니다."});
    } finally { setBusy(false); }
  }
  return <section className="panel">
    <h2>업무분장표</h2>
    {notice.message && <Notice {...notice}/>}
    {!model ? <Button disabled={busy} onClick={()=>run("open")}>업무분장표 열기</Button> : <>
      <p>업무 자리별로 담당자와 권한을 여러 개 선택할 수 있습니다. 담당자를 비우면 미배정으로 유지합니다.</p>
      <DynamicTableEditor mode={busy?"read":"write"} documentCells keyboardNavigation allowRows allowFormatting={false}
        historyKey={workspace} table={model.table} onChange={table=>{
          setModel({...model,table});setDirty(true);onDirty(true);setNotice({error:false,message:"저장 전 변경 사항이 있습니다."});
        }}/>
      <div className="heading-actions">
        <Button variant="outline" disabled={busy} onClick={()=>run("draft")}>임시 저장</Button>
        <label>적용일 (비우면 즉시) <input type="date" value={date} disabled={busy} onChange={e=>setDate(e.target.value)}/></label>
        {model.scheduled && <Button variant="outline" disabled={busy||dirty} onClick={()=>run("cancel")}>{model.scheduled} 적용 예약 취소</Button>}
        <Button disabled={busy||!!model.scheduled} onClick={()=>run("confirm")}>업무분장 확정</Button>
      </div>
    </>}
  </section>;
}
