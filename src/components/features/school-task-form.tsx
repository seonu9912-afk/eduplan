"use client";

import { useEffect, useId, useState } from "react";
import { SearchField } from "@/components/ui/search-field";
import { Button } from "@/components/ui/button";
import { Field, InlineNotice, useMutation } from "@/components/common";
import { Disclosure } from "@/components/ui/disclosure";
import { dateLabel } from "@/lib/domain";
import {
  taskAudience,
  type SchoolTask,
  type SchoolTaskList,
  type TaskSource,
  type TaskTarget,
  type TaskTeacher,
} from "@/lib/school-tasks";
import type { SaveTaskPayload } from "@/lib/task-client-store";
import { personalTaskGroups, saveSchoolTask } from "@/app/school-task-actions";
import type { Result } from "@/lib/models";
import { ResourceLinkEditor } from "./resource-links";

const emptyTarget: TaskTarget = { all: false, homerooms: false, departments: [], grades: [], teachers: [] };

type PersonalGroup = {id:string; name:string; members:string[]};

export function TaskAudiencePicker({ directory, value, onChange, workspace }: {
  directory: TaskTeacher[]; value: TaskTarget; onChange: (value: TaskTarget) => void; workspace?:string;
}) {
  const [query,setQuery] = useState("");
  const [groups,setGroups] = useState<PersonalGroup[]>([]);
  const [editing,setEditing] = useState<PersonalGroup>();
  const [message,setMessage] = useState("");
  const [busy,setBusy] = useState(false);
  useEffect(()=>{
    if (!workspace) return;
    let current=true;
    personalTaskGroups(workspace).then(data=>{
      if (current && data) setGroups(data);
    }).catch(()=>{ if(current) setMessage("내 그룹을 불러오지 못했습니다."); });
    return ()=>{ current=false; };
  },[workspace]);
  const audience = taskAudience(directory,value);
  const selected = new Set(audience.map(person=>person.teacher_id));
  const matches = (text:string)=>text.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase());
  const departments = (t: TaskTeacher)=>t.departments ?? [t.department];
  const names = directory.filter(t=>matches([t.display_name,...departments(t)].join(" ")));
  const options: [string,TaskTeacher[]][] = [
    ["전체 교원",directory],
    ["부장교사",directory.filter(t=>t.is_department_head)],
    ["담임교사",directory.filter(t=>t.grade !== null)],
  ];
  for (const dept of [...new Set(directory.flatMap(departments).filter(Boolean))].sort())
    options.push([dept,directory.filter(t=>departments(t).includes(dept))]);
  for (const grade of [...new Set(directory.flatMap(t=>t.grade ? [t.grade] : []))].sort())
    options.push([grade+"학년 담임",directory.filter(t=>t.grade===grade)]);
  const option = (label:string, people:TaskTeacher[], key:string) => {
    const ids = people.map(t=>t.teacher_id);
    return <label key={key}><input type="checkbox" disabled={!ids.length}
      checked={!!ids.length && ids.every(id=>selected.has(id))}
      onChange={event=>{
        const next=new Set(selected);
        for (const id of ids) {
          if (event.target.checked) next.add(id);
          else next.delete(id);
        }
        onChange({...emptyTarget,teachers:[...next]});
      }}/>{label}</label>;
  };
  async function save(group:PersonalGroup, remove=false) {
    if (!workspace || busy) return;
    setBusy(true);
    try {
      const updated=await personalTaskGroups(workspace,{...group, members:[...selected], remove});
      if (!updated) return setMessage("그룹명과 선택 인원을 확인해 주세요.");
      setGroups(updated);
      setEditing(undefined);
      setMessage(remove ? "그룹을 삭제했습니다." : "현재 선택을 저장했습니다.");
    } catch { setMessage("그룹을 변경하지 못했습니다."); }
    finally { setBusy(false); }
  }
  return <fieldset className="task-audience">
    <legend>배포 대상</legend>
    <SearchField compact aria-label="이름 및 그룹 검색" placeholder="이름 및 그룹 검색" value={query} onValueChange={setQuery}/>
    {workspace && <>
      <strong>내 그룹</strong>
      <div className="task-target-options">
        {groups.filter(g=>matches(g.name)).map(group=>{
          const members=directory.filter(t=>group.members.includes(t.teacher_id));
          return <div key={group.id}>
            {option(group.name,members,group.id)}
            <Button type="button" size="sm" variant="ghost" onClick={()=>{
              setEditing(group);
              onChange({...emptyTarget,teachers:members.map(t=>t.teacher_id)});
            }}>편집</Button>
          </div>;
        })}
      </div>
      {editing ? <div>
        <input maxLength={50} aria-label="그룹명" placeholder="그룹명" value={editing.name}
          onChange={event=>setEditing({...editing,name:event.target.value})}/>
        <Button type="button" size="sm" disabled={busy||!selected.size||!editing.name.trim()} onClick={()=>save(editing)}>선택 인원 저장</Button>
        {editing.id && <Button type="button" size="sm" variant="outline" disabled={busy} onClick={()=>save(editing,true)}>그룹 삭제</Button>}
        <Button type="button" size="sm" variant="ghost" onClick={()=>setEditing(undefined)}>취소</Button>
      </div> : <Button type="button" size="sm" variant="outline" onClick={()=>setEditing({id:"",name:"",members:[]})}>내 그룹 추가</Button>}
      {message && <p role="status">{message}</p>}
    </>}
    <strong>기본 그룹</strong>
    <div className="task-target-options">
      {options.filter(([label])=>matches(label)).map(([label,people],i)=>option(label,people,label+i))}
    </div>
    <Disclosure compact label={"개별 교직원 선택 · "+names.length+"명"}>
      <div className="task-teacher-options task-target-options">
        {names.map(t=>option([t.display_name,...departments(t)].filter(Boolean).join(" · "),[t],t.teacher_id))}
      </div>
    </Disclosure>
    <div className="task-audience-preview" aria-live="polite">
      <strong>수신자 미리보기 · {audience.length}명</strong>
      {!!audience.length && <ul>{audience.map(person =>
        <li key={person.teacher_id}>{[person.display_name,...departments(person)].filter(Boolean).join(" · ")}</li>)}</ul>}
    </div>
  </fieldset>;
}

export function SchoolTaskForm({
  workspace,
  year,
  kind,
  directory,
  authorDepartment,
  item,
  initialSource,
  initialListId,
  lists = [],
  sources,
  onSaveTask,
  onSaved,
  onBack,
}: {
  workspace: string;
  year: string;
  kind: SchoolTask["kind"];
  directory: TaskTeacher[];
  authorDepartment: string;
  item?: SchoolTask;
  initialSource?: string;
  initialListId?: string | null;
  lists?: SchoolTaskList[];
  sources: Map<string, TaskSource>;
  onSaveTask?: (payload: SaveTaskPayload) => Promise<Result<string>>;
  onSaved: (savedId?: string) => void;
  onBack: () => void;
}) {
  const m = useMutation();
  const listId = useId();
  const distributed = kind === "distributed";
  const edit = !!item;
  const [id, setId] = useState(item?.id);
  const [sourceId, setSourceId] = useState(item?.source_business_id ?? initialSource ?? "");
  const [title, setTitle] = useState(item?.title ?? "");
  const [followDate, setFollowDate] = useState(item?.deadline_from_source ?? false);
  const [picking,setPicking]=useState(false);
  const [selectedListId, setSelectedListId] = useState<string>(item?.list_id ?? initialListId ?? "");
  const [resources, setResources] = useState(item?.resources ?? []);
  const [target, setTarget] = useState(emptyTarget);
  const source = sources.get(sourceId);
  const audience = taskAudience(directory, target);
  const departments = [...new Set(directory.flatMap(teacher => teacher.departments ?? [teacher.department]).filter(Boolean))].sort();
  return <form className="form-stack task-edit-form" onSubmit={(event) => {
    event.preventDefault();
    if (picking) return;
    const fields = new FormData(event.currentTarget);
    const value = (name: string) => String(fields.get(name) ?? "");
    const taskId = id ?? crypto.randomUUID();
    if (!id) setId(taskId);
    const payload: SaveTaskPayload = {
      workspace,
      year: item?.academic_year_id ?? year,
      id: taskId,
      version: item?.version ?? 0,
      kind,
      ...(distributed ? {} : { list_id: selectedListId || null }),
      title,
      description: value("description"),
      department: distributed ? value("department") : "",
      due_date: followDate ? null : value("due_date") || null,
      due_time: value("due_time") || null,
      resources,
      submission_url: distributed ? value("submission_url") || null : null,
      source_business_id: sourceId || null,
      deadline_from_source: followDate,
      ...(distributed && !edit ? { audience: audience.map(({ teacher_id, user_id }) => ({ teacher_id, user_id })) } : {}),
    };
    const saveRunner = onSaveTask ?? saveSchoolTask;
    m.execute(() => saveRunner(payload), (savedId) => onSaved(savedId), distributed && !edit ? "업무를 배포했습니다." : "할 일을 저장했습니다.");
  }}>
    <div className="form-stack" hidden={picking}>
    {!distributed && lists.length > 0 && (
      <Field label="목록" id={listId + "-list"}>
        <select
          id={listId + "-list"}
          name="list_id"
          value={selectedListId}
          onChange={(event) => setSelectedListId(event.target.value)}
        >
          <option value="">개인</option>
          {lists.map((list) => (
            <option key={list.id} value={list.id}>
              {list.name}
            </option>
          ))}
        </select>
      </Field>
    )}
    {distributed && !edit && sources.size > 0 && <label>관련 공개 업무계획
      <select value={sourceId} onChange={(event) => {
        setSourceId(event.target.value);
        if (!event.target.value) setFollowDate(false);
      }}>
        <option value="">독립 업무</option>
        {[...sources.values()].sort((a, b) => a.date.localeCompare(b.date)).map((row) =>
          <option key={row.id} value={row.id}>{dateLabel(row.date)} · {row.text}</option>)}
      </select>
    </label>}
    <Field label="제목" id={listId+"-title"}><input id={listId+"-title"} name="title" value={sourceId ? (source?.text ?? title) : title} readOnly={!!sourceId}
      onChange={(event) => setTitle(event.target.value)} required={!sourceId} maxLength={200} /></Field>
    {sourceId && <p className="task-hint">{source ? "제목은 적용 중인 공개 업무계획을 사용합니다." : "공개 업무계획에서 이 항목을 찾을 수 없습니다. 배포 업무와 완료 기록은 보존됩니다."}</p>}
    {distributed && <label>담당 부서
      <input name="department" maxLength={60} list={listId} defaultValue={item?.department ?? authorDepartment} />
      <datalist id={listId}>{departments.map((name) => <option key={name} value={name} />)}</datalist>
    </label>}
    {sourceId && <label className="task-option"><input type="checkbox" checked={followDate}
      onChange={(event) => setFollowDate(event.target.checked)} />공개 업무계획 날짜를 마감일로 사용</label>}
    <div className="form-two">
      <Field label="마감일" id={listId+"-date"}><input id={listId+"-date"} name="due_date" type="date" disabled={followDate}
        key={followDate ? "linked" : "fixed"} defaultValue={followDate ? source?.date : item?.due_date ?? undefined} /></Field>
      <Field label="마감 시각" id={listId+"-time"}><input id={listId+"-time"} name="due_time" type="time" defaultValue={item?.due_time?.slice(0, 5)} /></Field>
    </div>
    <Field label={distributed ? "상세 안내" : "상세 내용"} id={listId+"-description"}><textarea id={listId+"-description"} name="description" maxLength={4000} rows={3} defaultValue={item?.description} /></Field>
    <ResourceLinkEditor value={resources} onChange={setResources} disabled={m.pending} />
    {distributed && <Field label="제출 링크" id={listId+"-url"}><input id={listId+"-url"} name="submission_url" type="url" maxLength={2048}
      placeholder="https://" defaultValue={item?.submission_url ?? undefined} /></Field>}
    {distributed && !edit && <Button type="button" variant="outline" onClick={()=>setPicking(true)}>배포 대상 선택 · {audience.length}명</Button>}
    </div>
    {picking && <>
      <TaskAudiencePicker workspace={workspace} directory={directory} value={target} onChange={setTarget} />
      <Button type="button" onClick={()=>setPicking(false)}>선택 완료 · {audience.length}명</Button>
    </>}
    <InlineNotice mutation={m} />
    <div className="task-actions" hidden={picking}>
      <Button type="button" variant="outline" onClick={onBack} disabled={m.pending}>돌아가기</Button>
      <Button type="submit" loading={m.pending} disabled={distributed && !edit && !audience.length}>
        {distributed && !edit ? "업무 배포" : "저장"}
      </Button>
    </div>
  </form>;
}

export function useTaskAudience(directory: TaskTeacher[]) {
  const [target, setTarget] = useState(emptyTarget);
  return {
    target,
    setTarget,
    audience: taskAudience(directory, target).map(({ teacher_id, user_id }) => ({ teacher_id, user_id })),
  };
}
