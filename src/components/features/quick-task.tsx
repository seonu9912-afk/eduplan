"use client";

import { useRef, useState } from "react";
import { CalendarPlus, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { saveSharedTask, type TaskScope } from "@/lib/task-client-store";
import { toast } from "@/lib/toast-store";

export function QuickTask({scope,listId}: {scope:TaskScope; listId:string|null}) {
  const [more,setMore] = useState(false);
  const [pending,setPending] = useState(false);
  const id = useRef<string | null>(null);
  return <form className="ep-quick-task" onSubmit={async event => {
    event.preventDefault();
    if (pending) return;
    const form=event.currentTarget;
    const data=new FormData(form);
    const read=(key:string)=>String(data.get(key) ?? "").trim();
    if (!read("title")) return toast.error("업무명을 입력해 주세요.");
    setPending(true);
    try {
      id.current ??= crypto.randomUUID();
      const result=await saveSharedTask(scope,{
        workspace:scope.workspace, year:scope.year, id:id.current, version:0, kind:"personal",
        list_id:listId,title:read("title"),description:read("description"),department:"",
        due_date:read("date")||null,due_time:read("time")||null,
        resources:read("url")?[{name:"관련 링크",url:read("url")}]:[],
        submission_url:null,source_business_id:null,deadline_from_source:false,
      },null);
      if (!result.ok) return toast.error(result.error);
      form.reset();
      id.current=null;
      setMore(false);
      toast.success("할 일을 추가했습니다.");
    } catch {
      toast.error("저장에 실패했습니다. 입력 내용을 확인한 뒤 다시 시도해 주세요.");
    } finally {
      setPending(false);
    }
  }}>
    <fieldset disabled={pending}>
      <input name="title" aria-label="새 할 일" required maxLength={200} placeholder="할 일 추가" />
      <Button type="button" variant="ghost" size="icon" aria-label="기한과 세부 내용" aria-expanded={more} onClick={()=>setMore(!more)}><CalendarPlus size={17}/></Button>
      <Button type="submit" size="sm" loading={pending}><Plus size={16}/>추가</Button>
      <div hidden={!more}>
        <input type="date" name="date" aria-label="마감일"/>
        <input type="time" name="time" aria-label="마감 시간"/>
        <input name="description" placeholder="세부 내용" aria-label="세부 내용" maxLength={4000}/>
        <input type="url" name="url" placeholder="관련 링크" aria-label="관련 링크"/>
      </div>
    </fieldset>
  </form>;
}
