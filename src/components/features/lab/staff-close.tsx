"use client";
import {useState} from "react";
import {Button} from "@/components/ui/button";
import {Drawer} from "@/components/ui/drawer";
import {toast} from "@/lib/toast-store";
import {changes,closeDuties,decisions,issues,schoolYear,today,val,personId} from "@/lib/lab/changes";
import {directory,review,type LabBook} from "@/lib/lab/staff";
import type {TableRow} from "@/lib/dynamic-table";

export function StaffClose({book,staffOnly,close,save,busy}:{book:LabBook;staffOnly:boolean;close:()=>void;save:(next:LabBook)=>void;busy:boolean}){
  const diff=changes(book);
  const [date,setDate]=useState(today);
  const [out,setOut]=useState<Record<string,string>>({});
  const [incoming,update]=useState<TableRow[]>(()=>diff.incoming.map(name=>({id:crypto.randomUUID(),cells:{name,position:"교사",state:["재직"]}})));
  const [choices,choose]=useState<Record<string,string>>({});
  const pairs=decisions(book,date,out,incoming);
  const targets=[...diff.returning,...incoming];
  const warnings=staffOnly?review(book).filter(i=>i.tab==="staff").map(i=>i.message):issues(book);
  const staff=directory(book.staff);
  const unresolved=book.work.rows.some(r=>personId(r)&&!staff.some(p=>p.id===personId(r)&&(p.active||p.leave)));
  const title=staffOnly?"교직원 명부 마감":diff.absent.length||targets.length?"인사 변동 확인":"업무분장 마감";
  function edit(index:number,key:string,value:string){
    update(rows=>rows.map((r,i)=>i===index?{...r,cells:{...r.cells,[key]:value}}:r));
    if(key==="subject")choose({});
  }
  return <Drawer className="lab-drawer" footer={<><Button type="button" variant="ghost" disabled={busy} onClick={close}>취소</Button>
      <Button form="staff-close" type="submit" disabled={busy||!!(staffOnly&&warnings.length)||(!staffOnly&&unresolved)}>마감</Button></>} open title={title} onOpenChange={v=>{if(!v&&!busy)close();}}>
    <form id="staff-close" className="lab-options lab-close" onSubmit={e=>{
      e.preventDefault();
      if(busy)return;
      try{
        if(staffOnly){
          if(warnings.length)throw Error("성명과 상태를 확인하세요.");
          save({...book,closedStaff:true,publishedStaff:book.staff});return;
        }
        if(unresolved)throw Error("명부에서 삭제되거나 전출한 담당자를 변경하세요.");
        if(review(book).some(i=>i.tab==="staff"))throw Error("명부의 성명과 상태를 확인하세요.");
        const transfers:Record<string,string>={};
        for(const {row,to} of pairs){
          const target=choices[row.id]??to;
          if(target)transfers[row.id]=target;
        }
        save(closeDuties(book,date,out,incoming,transfers));
      }catch(err){toast.error(err instanceof Error?err.message:"변동 내용을 확인하세요.");}
    }}>
      {staffOnly?<p>명부 {staff.length}명 · 재직 {staff.filter(p=>p.active).length}명 · 마감 즉시 실험실에 반영</p>:<>
        <label>적용일<input type="date" required value={date} min={book.history?.at(-1)?.date} onChange={e=>{setDate(e.target.value);choose({});}}/></label>
        {date&&<strong>{schoolYear(date)}학년도 업무분장</strong>}
        {!!diff.absent.length&&<section><h3>휴직·전출 ({diff.absent.length}명)</h3>
          {diff.absent.map(r=><label className="lab-transfer" key={r.id}>{val(r,"name")} · {val(r,"subject")}
            <select required value={out[r.id]??""} onChange={e=>{setOut({...out,[r.id]:e.target.value});choose({});}}>
              <option value="">인사 변동 선택</option><option value="재직">재직 유지</option><option>휴직</option><option>전출</option><option>퇴직</option>
            </select></label>)}</section>}
        {!!targets.length&&<section><h3>복직·전입 ({targets.length}명)</h3>
          {diff.returning.map(r=><p key={r.id}>자동 복직 · {val(r,"name")} · {val(r,"subject")}</p>)}
          {incoming.map((r,i)=><fieldset key={r.id}><legend>전입 · {val(r,"name")}</legend>
            {["position","subject","email"].map((k,j)=><input key={k} type={j===2?"email":"text"} required={!j} aria-label={val(r,"name")+" "+["직위","교과","이메일"][j]} placeholder={["직위","교과","이메일 (선택)"][j]} value={String(r.cells[k]??"")}
              onChange={e=>edit(i,k,e.target.value)} onPaste={e=>{
                const content=e.clipboardData.getData("text/plain");
                if(!/[\t\n]/.test(content))return;
                e.preventDefault();
                content.trimEnd().split(/\r?\n/).forEach((line,n)=>line.split("\t").slice(0,3-j).forEach((v,m)=>edit(i+n,["position","subject","email"][j+m],v)));
              }}/>)}
          </fieldset>)}</section>}
        {!!pairs.length&&!!targets.length&&<section className="lab-handoff"><h3>인수인계</h3>
          {pairs.map(({row,to})=>{
            const id=choices[row.id]??to;
            return <div key={row.id} className="lab-transfer">
              <label><input type="checkbox" checked={!!id} disabled={!id&&!to} onChange={e=>choose({...choices,[row.id]:e.target.checked?to:""})}/>{val(row,"name")} →</label>
              <select aria-label={val(row,"name")+" 인수자"} value={id} onChange={e=>choose({...choices,[row.id]:e.target.value})}>
                <option value="">인수인계 없음</option>{targets.map(r=><option key={r.id} value={r.id}>{val(r,"name")} ({val(r,"subject")})</option>)}
              </select></div>;
          })}
          <small>선택한 인계 관계만 기록합니다. 실험실에서는 실제 수업배당·시간표·평가 권한이 변경되지 않습니다.</small>
        </section>}
        {unresolved&&<p role="alert">명부에서 삭제되거나 전출한 담당자가 있어요.</p>}
        <small>적용일에 반영되며 이전 마감 기록은 유지됩니다.</small>
      </>}
      {warnings.map((m,i)=><p key={i}>{m}</p>)}

    </form>
  </Drawer>;
}
