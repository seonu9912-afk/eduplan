"use client";
import { useEffect, useRef, useState } from "react";
import { PageToolbar, ToolbarGroup } from "@/components/ui/page-toolbar";
import { SearchField } from "@/components/ui/search-field";
import { Disclosure } from "@/components/ui/disclosure";
import { Users } from "lucide-react";
import { Empty, InlineNotice, Notice, useMutation } from "@/components/common";
import { savePlanningPermission } from "@/app/planning-completion-actions";
import { Button } from "@/components/ui/button";
import { roles } from "@/lib/domain";
import { permissionDomains,permissionLabels,permissionMatrix,filterPermissionRows,planningDomains } from "@/lib/planning-permission-matrix";
import type { PlanningDomain } from "@/lib/planning-completion";
import type { Context,Role } from "@/lib/models";
import "./planning-permissions.css";
type Filter="all"|"assigned"|"unassigned"|PlanningDomain;
export function PlanningPermissions({context:c}:{context:Context}){
  const m=useMutation();
  const [query,setQuery]=useState("");
  const [filter,setFilter]=useState<Filter>("all");
  const search = useRef<HTMLInputElement>(null);
  const title = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    // The school settings shortcut targets this normally collapsed section.
    function revealPermissions() {
      if (location.hash !== "#permission-matrix-title") return;
      const disclosure = title.current?.closest("details");
      if (disclosure) {
        disclosure.open = true;
        disclosure.scrollIntoView({ block: "nearest" });
      }
    }
    revealPermissions();
    window.addEventListener("hashchange", revealPermissions);
    return () => window.removeEventListener("hashchange", revealPermissions);
  }, []);
  if(c.role!=="admin")return null;
  const matrix=permissionMatrix(c.members,c.completion?.permissions??[]);
  const rows=filterPermissionRows(matrix.rows,query,filter);
  const available=Array.isArray(c.completion?.permissions);
  return <Disclosure compact className="no-print" label={<span id="permission-matrix-title" ref={title}>업무별 편집 권한</span>}>
    <section className="permission-matrix" aria-labelledby="permission-matrix-title">
    {!available ? <Notice error message="업무 권한 자료를 불러오지 못했습니다. 새로 불러온 뒤 변경하세요."/> : <>
      <PageToolbar className="staffing-search-row" slots={{
        search: <SearchField ref={search} aria-label="구성원 검색" placeholder="이름 또는 이메일 검색" value={query} onValueChange={setQuery}/>,
        actions: <ToolbarGroup>
          <select aria-label="업무 권한 필터" value={filter} onChange={e=>setFilter(e.target.value as Filter)}>
            <option value="all">전체 구성원</option><option value="assigned">담당 업무 있음</option><option value="unassigned">담당 업무 없음</option>
            {permissionDomains.map(domain=><option key={domain} value={domain}>{permissionLabels[domain]} 담당자</option>)}
          </select>
          <span className="staffing-result-count" role="status">{rows.length}/{c.members.length}명</span>
        </ToolbarGroup>,
      }}/>
      <div className="permission-counts" role="group" aria-label="업무별 담당 인원">
        {matrix.counts.map(({domain,count})=>(
          <Button key={domain} type="button" variant={filter===domain ? "default" : "outline"}
            aria-pressed={filter===domain} onClick={()=>setFilter(filter===domain?"all":domain)}>
            {permissionLabels[domain]} <strong>{count}명</strong>
          </Button>
        ))}
      </div>
      <p className="muted">체크를 변경하면 즉시 저장됩니다. 업무분장표에서 확정된 담당 권한은 별도로 유지되며, 이 표에서는 인수인계 등 개별 추가 권한을 관리합니다.</p>
      {!rows.length ? (
        <Empty icon={<Users/>} title={c.members.length ? "조건에 맞는 구성원이 없습니다." : "등록된 구성원이 없습니다."}
          description={c.members.length ? "검색어나 필터 조건을 변경해 주세요." : "구성원이 초대를 수락하면 권한을 지정할 수 있습니다."}
          action={(query || filter !== "all") && <Button type="button" variant="outline" size="sm"
            onClick={() => { setQuery(""); setFilter("all"); search.current?.focus(); }}>검색 조건 초기화</Button>}/>
      ) : (
      <div className="permission-table-scroll ep-page-surface" tabIndex={0} role="region" aria-label="업무별 편집 권한 표">
        <table className="permission-table" aria-label="업무별 편집 권한">
          <thead><tr><th scope="col">구성원</th>{permissionDomains.map(domain=><th scope="col" key={domain} title={planningDomains[domain]}>{permissionLabels[domain]}</th>)}</tr></thead>
          <tbody>{rows.map(({member,cells})=><tr key={member.user_id}>
            <th scope="row"><strong>{member.display_name}</strong><small>{roles[member.role as Role]??member.role}{member.user_id===c.userId?" · 나":""}</small></th>
            {cells.map(cell=><td key={cell.domain}><label className="permission-cell" data-allowed={cell.allowed?"":undefined}>
              <input type="checkbox" aria-label={member.display_name+" "+planningDomains[cell.domain]+" 편집 권한"} checked={cell.allowed} disabled={m.pending} onChange={e=>{
                const allowed=e.target.checked;
                m.execute(()=>savePlanningPermission({workspaceId:c.workspace.id,member:member.user_id,domain:cell.domain,allowed,version:cell.version}),undefined,`${member.display_name} · ${permissionLabels[cell.domain]} 권한을 ${allowed?"부여":"회수"}했습니다.`);
              }}/><span>{cell.allowed?"편집":"조회"}</span>
            </label></td>)}
          </tr>)}</tbody>
        </table>
      </div>
      )}
      <p className="muted">공개본 조회는 기존 구성원 권한을 따릅니다. 관리자 검토 및 다른 업무의 관련 자료 조회 권한은 기존 정책을 따릅니다.</p>
      {c.sharedWork && <p className="muted">통합 업무 계획은 모든 구성원이 등록하고 작성자와 관리자가 수정합니다. 업무계획 담당 권한은 기존 작성본의 검토·관리 범위에 적용됩니다.</p>}
    </>}
    <InlineNotice mutation={m}/>
    {(!available||m.notice.error)&&<Button type="button" variant="outline" size="sm" disabled={m.pending} onClick={m.refresh}>최신 권한 다시 불러오기</Button>}
    </section>
  </Disclosure>;
}
