"use client";
import { useState } from "react";
import { z } from "zod";
import { editRoster } from "@/app/operations-actions";
import { DynamicTableEditor } from "@/components/ui/dynamic-table";
import { Button } from "@/components/ui/button";
import { confirmDialog } from "@/components/ui/feedback-dialog";
import { Notice } from "@/components/common";
import { fixedSheet, type DynamicTable } from "@/lib/dynamic-table";
import { type StaffAppointment } from "@/lib/staffing";

const statuses = ["근무","휴직","파견","배치 예정","전출","퇴직","계약 종료"];
const employment = ["정규","기간제","시간강사","순회","미정"];
const derived = { account: ({cells}:DynamicTable["rows"][number]) => cells.linked ? "연결 완료" : cells.email ? "미연결" : "미등록" };

export function RosterSheet({ workspaceId, yearId, staff, onDirty, onSaved }: {
  workspaceId:string; yearId:string; staff:StaffAppointment[]; onDirty:(dirty:boolean)=>void; onSaved:()=>void;
}) {
  const [data,setData]=useState<{table:DynamicTable; source:StaffAppointment[]; emails:Record<string,string>}>();
  const [pending,setPending]=useState(false);
  const [error,setError]=useState("");
  const close=()=>{setData(undefined);onDirty(false);setError("");};
  async function run(){
    setPending(true);
    setError("");
    try {
      const entries=data ? data.table.rows.flatMap(({id,cells},index)=>{
        const old=data.source.find(row=>row.id===id);
        const name=String(cells.name??"").trim(), email=String(cells.email??"").trim();
        const status=String(Array.isArray(cells.status)&&cells.status[0]||"근무").replace(/^근무$/,"재직");
        const kind=String(Array.isArray(cells.employment)&&cells.employment[0]||"미정");
        if (!old&&!name&&!email&&!cells.status&&!cells.employment) return [];
        if (!name || (email&&!z.email().safeParse(email).success)) throw Error((index+1)+"행 성명과 이메일을 확인하세요.");
        if(old && old.display_name===name && old.status===status && old.employment===kind && (data.emails[id]??"")===email) return [];
        return [{id:old?.id??null,version:old?.version??0,email,staff:{
          ...(old??{user_id:null,subject_ids:[],primary_subject_id:null,department:"",duties:"",
            homeroom_class_id:null,target_hours:18,reduction_hours:0}),display_name:name,status,employment:kind,
        }}];
      }) : null;
      if(entries && !entries.length){close();return;}
      if(entries && !await confirmDialog("명부 "+entries.length+"건을 즉시 적용할까요? 동명이인과 근무 상태를 확인해 주세요. 전출·퇴직·계약 종료 처리 시 연결용 이메일이 삭제됩니다."))return;
      const res=await editRoster({workspaceId,yearId,entries});
      if(!res.ok)throw Error(res.error);
      if(data){close();onSaved();return;}
      const emails=z.record(z.string(),z.string()).parse(res.data);
      setData({source:staff,emails,table:fixedSheet([
        {id:"name",name:"성명"},{id:"employment",name:"임용·고용 형태",type:"select",options:{choices:employment}},
        {id:"status",name:"근무 상태",type:"select",options:{choices:statuses}},
        {id:"email",name:"이메일",width:250},{id:"account",name:"계정 상태"},
      ],staff.map(p=>({id:p.id,cells:{name:p.display_name,status:[p.status==="재직"?"근무":p.status],
        employment:[p.employment],email:emails[p.id]??"",linked:!!p.user_id}})),derived)});
      onDirty(true);
    } catch(e){setError(e instanceof Error?e.message:"저장하지 못했습니다. 입력을 유지합니다.");}
    finally{setPending(false);}
  }
  const addresses=data?.table.rows.filter(r=>r.cells.account==="미연결"&&z.email().safeParse(r.cells.email).success)
    .map(r=>String(r.cells.email))??[];
  const invitation="에듀플랜에서 이 이메일로 가입하고 이메일 인증 후 소속 학교를 확인해 주세요.";
  return <>
    {error&&<Notice message={error} error/>}
    {data&&<DynamicTableEditor table={data.table} calculated={derived} mode={pending?"read":"write"}
      allowRows allowArchive={false} allowFormatting={false}
      onDeleteRows={async (rows, remove) => {
        const persisted = rows.filter((row) => data.source.some((s) => s.id === row.id));
        if (persisted.length > 0) {
          setError("이미 등록된 교원 이력은 행 삭제로 제거할 수 없습니다. 근무 상태를 전출·퇴직·계약 종료 등으로 변경해 주세요.");
          return;
        }
        if (await confirmDialog(`새로 추가한 명부 행 ${rows.length}건을 삭제할까요?`)) {
          setError("");
          remove();
        }
      }}
      onChange={table=>setData({...data,table})}/>}
    <div className="heading-actions">
      <Button variant="outline" disabled={pending} onClick={run}>{data?"명부 저장":"명부 일괄 편집"}</Button>
      {data&&<Button variant="ghost" disabled={pending} onClick={async()=>{if(await confirmDialog("명부 편집을 취소할까요?"))close();}}>취소</Button>}
      {data&&addresses.length>0&&<>
        <Button asChild variant="outline"><a href={"mailto:?bcc="+encodeURIComponent([...new Set(addresses)].join(","))+"&subject="+encodeURIComponent("에듀플랜 학교 초대")+"&body="+encodeURIComponent(invitation)}>초대 메일 작성</a></Button>
        <Button variant="outline" onClick={()=>navigator.clipboard.writeText(invitation).catch(()=>setError(invitation))}>초대 내용 복사</Button>
      </>}
    </div>
  </>;
}
