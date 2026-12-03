"use client";
import {useEffect,useState} from "react";
import {ExternalLink} from "lucide-react";
import {Button} from "@/components/ui/button";
import {googleTasksExportAvailable} from "@/app/google-tasks-actions";

const messages:Record<string,string>={success:"Google Tasks로 내보냈습니다. 이후 변경 사항은 자동으로 반영되지 않습니다.",cancelled:"Google 계정 연결을 취소했습니다.",expired:"요청이 만료되었거나 할 일이 변경되었습니다. 다시 확인해 주세요.",failed:"Google Tasks 내보내기에 실패했습니다.",uncertain:"발송 결과를 확인하지 못했습니다. 중복 등록을 피하려면 Google Tasks에서 먼저 확인해 주세요."};
export function GoogleTasksExport({workspace,year,yearNumber,task,title,dueDate,version}:{workspace:string;year:string;yearNumber:number;task:string;title:string;dueDate:string|null;version:number}){
 const [open,setOpen]=useState(false),[available,setAvailable]=useState<boolean|null>(null),[result,setResult]=useState("");
 useEffect(()=>{
  const url=new URL(window.location.href);
  if(url.searchParams.get("task")!==task)return;
  const status=url.searchParams.get("googleTasks");
  if(status&&Object.hasOwn(messages,status)){
   setResult(messages[status]);url.searchParams.delete("googleTasks");window.history.replaceState(window.history.state,"",url);
  }
 },[task]);
 const show=()=>{setOpen(v=>!v);if(available===null)googleTasksExportAvailable().then(setAvailable).catch(()=>setAvailable(false));};
 return <section className="task-external-export">
  <Button type="button" variant="ghost" size="sm" onClick={show} aria-expanded={open}><ExternalLink size={14}/> Google Tasks로 내보내기</Button>
  {result&&<p role="status">{result}</p>}
  {open&&<div className="task-export-panel">
    <strong>외부 서비스로 복사</strong>
    <p>제목: {title} · 마감일: {dueDate??"없음"}</p>
    <p>선택한 Google 계정의 기본 할 일 목록에 제목과 마감일만 복사합니다. 설명, 자료, 학교 내부 링크, 마감 시각은 전송하지 않습니다. 완료나 수정은 자동으로 동기화되지 않으며 다시 보내면 중복될 수 있습니다.</p>
    {available===null?<p role="status">연동 가능 여부 확인 중</p>:available?<form method="post" action="/api/integrations/google-tasks">
      <input type="hidden" name="workspace" value={workspace}/><input type="hidden" name="year" value={year}/><input type="hidden" name="yearNumber" value={yearNumber}/><input type="hidden" name="task" value={task}/><input type="hidden" name="version" value={version}/>
      <Button type="submit">동의하고 Google 계정 선택</Button>
    </form>:<p role="status">관리자가 Google Tasks 연동 설정을 완료해야 사용할 수 있습니다.</p>}
  </div>}
 </section>;
}
