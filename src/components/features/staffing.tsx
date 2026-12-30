"use client";
import { PageToolbar, ToolbarGroup } from "@/components/ui/page-toolbar";
import { SearchField } from "@/components/ui/search-field";
import { WorkSidebarLayout } from "@/components/ui/work-sidebar";
import { ContactRound, ChartNoAxesColumn, Network, ShieldCheck } from "lucide-react";
import dynamic from "next/dynamic";
import { Members } from "./members";
import { PlanningPermissions } from "./planning-permissions";
import { canPlan } from "@/lib/planning-completion";
import { useEffect, useState, useId, useRef, useMemo } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { confirmDialog } from "@/components/ui/feedback-dialog";
import { useToast } from "@/components/ui/work-toast";
import { SummaryMetrics } from "@/components/ui/workspace-content";
import { Empty, Field } from "@/components/common";
import { Drawer } from "@/components/ui/drawer";
import {
  editRoster,
  saveStaff,
  saveStaffingScenario,
  previousStaff,
  manageDuties,
} from "@/app/operations-actions";
import {
  directoryEntry,
  emptyScenario,
  scenarioSchema,
  staffInputSchema,
  alreadyAppointed,
  nextYearStaffDraft,
  staffingReport,
  type StaffAppointment,
  type StaffInput,
  type StaffingScenario,
} from "@/lib/staffing";
import type { Context } from "@/lib/models";
import "./school-operations.css";
import "./staffing-display.css";
import { filterStaffDirectory, emptyStaffFilters } from "@/lib/staff-directory-filter";
const RosterSheet = dynamic(() => import("./roster-sheet").then(m=>m.RosterSheet));
const DutyBook = dynamic(() => import("./duty-book").then(m=>m.DutyBook));
export const staffingActions = {
  editRoster,
  saveStaff,
  saveScenario: saveStaffingScenario,
  previousStaff,
  manageDuties,
};
export type StaffingActions = typeof staffingActions;
const StaffingSheet = dynamic(() => import("./staffing-sheet").then(m=>m.StaffingSheet));
const freshStaff = (): StaffInput => ({
  display_name: "",
  user_id: null,
  subject_ids: [],
  primary_subject_id: null,
  department: "",
  duties: "",
  homeroom_class_id: null,
  employment: "정규",
  status: "재직",
  target_hours: 18,
  reduction_hours: 0,
});
export function Staffing({
  context: c,
  onDirtyChange,
  actions = staffingActions,
  onRefresh,
  initialAccounts = false,
}: {
  context: Context;
  onDirtyChange: (v: boolean) => void;
  actions?: StaffingActions;
  onRefresh?: () => void;
  initialAccounts?: boolean;
}) {
  const router = useRouter(),
    toast = useToast(),
    [tab, setTab] = useState(initialAccounts && c.role === "admin" ? "계정" : "명부"),
    [term, setTerm] = useState(1),
    [edit, setEdit] = useState<StaffAppointment | null | undefined>(undefined),
    [editDirty, setEditDirty] = useState(false);
  const [scenario, setScenario] = useState<StaffingScenario>(emptyScenario),
    [dirty, setDirty] = useState(false),
    [pending, setPending] = useState(false);
  const scenarioRevision = useRef(0);
  const [revision,setRevision]=useState(0);
  const [comparison, setComparison] = useState("");
  const directorySearch = useRef<HTMLInputElement>(null);
  const [filters, setFilters] = useState(emptyStaffFilters);
  const [dutiesDirty,setDutiesDirty] = useState(false);
  const [rosterDirty, setRosterDirty] = useState(false);
  const [copyOpen, setCopyOpen] = useState(false);
  const [copyError, setCopyError] = useState("");
  const [copyYear, setCopyYear] = useState(""),
    [templates, setTemplates] = useState<StaffAppointment[]>([]);
  useEffect(
    () => onDirtyChange(dutiesDirty || dirty || editDirty || rosterDirty),
    [dutiesDirty, dirty, editDirty, rosterDirty, onDirtyChange],
  );
  const openEdit = (target: StaffAppointment | null) => {
    setEditDirty(false);
    setEdit(target);
  };
  const closeEdit = () => {
    setEditDirty(false);
    setEdit(undefined);
  };
  const refresh = () => (onRefresh ? onRefresh() : router.refresh());
  const manager = canPlan(c, "staffing"),
    staff = c.operations?.staff ?? [];
  const people = useMemo(()=>manager ? (c.operations?.staff??[]).map(directoryEntry) : c.operations?.directory??[],[manager,c.operations]);
  const departments = [...new Set(people.map(p=>p.department).filter(Boolean))].sort((a,b)=>a.localeCompare(b,"ko"));
  const subjectNames = new Map(c.subjects.map(s=>[s.id,s.name]));
  const visible = filterStaffDirectory(people, filters, subjectNames);
  const baseline = staffingReport(c, term),
    report = staffingReport(c, term, scenario);
  const saved = c.operations?.scenarios.find((x) => x.id === comparison),
    previous = saved?.document.reports.find((x) => x.semester === term);
  function update(next: StaffingScenario) {
    scenarioRevision.current++;
    setScenario(next);
    setDirty(true);
  }
  if (!c.year)
    return (
      <section className="panel">
        <h1>교직원 관리</h1>
        <p>작업공간 설정에서 학년도와 학급을 먼저 등록하세요.</p>
      </section>
    );
  return (
    <div className="operations-module staffing-display">
      <WorkSidebarLayout
        title="교직원 관리"
        navLabel="교직원 관리 단계"
        numbered
        mainClassName="staffing-stage-main"
        items={[{id:"명부",label:"교직원 명부",icon:ContactRound},{id:"조직",label:"업무분장",icon:Network},...(manager?[{id:"수급 분석·가상 편성",label:"교원 수급",icon:ChartNoAxesColumn}]:[]),...(c.role==="admin"?[{id:"계정",label:"계정·권한 관리",icon:ShieldCheck}]:[])]}
        value={tab}
        onChange={async next=>{
          if(next===tab)return;
          if(dutiesDirty && !await confirmDialog("저장하지 않은 업무분장 변경을 버릴까요?"))return;
          if(rosterDirty && !await confirmDialog("저장하지 않은 명부 변경을 버릴까요?"))return;
          if(dirty){
            if(!await confirmDialog({title:"저장하지 않은 가상 편성안이 있습니다.",description:"변경을 버리고 다른 탭으로 이동할까요?",confirmLabel:"이동",tone:"destructive"}))return;
            setScenario(emptyScenario());setDirty(false);
          }
          setDutiesDirty(false);setRosterDirty(false);setTab(next);
        }}
        disabled={pending||edit!==undefined}
      >
      {tab === "명부" ? (
        <section className="staffing-directory">
          <h2 className="ep-screen-reader-title">학년도별 교원 명부</h2>
          <PageToolbar className="staffing-search-row no-print" slots={{
            search:<SearchField ref={directorySearch} aria-label="교원 검색" placeholder="성명·교과·부서·업무 검색" value={filters.query} onValueChange={query=>setFilters(old=>({...old,query}))}
            filters={[
              {id:"subject",label:"교과",value:filters.subject,options:c.subjects.filter(s=>people.some(p=>p.subject_ids.includes(s.id))).map(s=>({value:s.id,label:s.name})),onChange:value=>setFilters(old=>({...old,subject:value}))},
              {id:"department",label:"부서",value:filters.department,options:departments.map(d=>({value:d,label:d})),onChange:value=>setFilters(old=>({...old,department:value}))},
              {id:"homeroom",label:"담임",value:filters.homeroom,options:[{value:"yes",label:"담임"},{value:"no",label:"비담임"}],onChange:value=>setFilters(old=>({...old,homeroom:value}))},
              {id:"account",label:"계정",value:filters.account,options:[{value:"yes",label:"계정 연결"},{value:"no",label:"계정 미연결"}],onChange:value=>setFilters(old=>({...old,account:value}))},
              {id:"active",label:"활성 상태",value:filters.active,options:[{value:"yes",label:"활성"},{value:"no",label:"비활성"}],onChange:value=>setFilters(old=>({...old,active:value}))}
            ]} onResetFilters={()=>setFilters(old=>({...emptyStaffFilters(),query:old.query}))}/>,
            actions:<ToolbarGroup className="staffing-directory-actions"><span className="staffing-result-count" role="status">{visible.length}명 / {people.length}명</span></ToolbarGroup>,
          }}/>
          <SummaryMetrics className="staffing-summary" label="교원 명부 현황" items={[{label:"등록 교원",value:people.length+"명"},{label:"활성 교원",value:people.filter(p=>p.active).length+"명"},{label:"담임",value:people.filter(p=>p.active&&p.homeroom_class_id).length+"명"},{label:"활성 계정 미연결",value:people.filter(p=>p.active&&!p.user_id).length+"명"}]}/>
          {visible.length === 0 && (people.length>0 || c.role!=="admin") && (
            <Empty
              icon={<ContactRound />}
              title={people.length ? "조건에 맞는 교원이 없습니다." : "등록된 교원이 없습니다."}
              action={people.length > 0 && (
                <Button variant="outline" size="sm" onClick={() => {
                  setFilters(emptyStaffFilters());
                  directorySearch.current?.focus();
                }}>검색 조건 초기화</Button>
              )}
              description={people.length ? "검색어나 필터 조건을 변경해 주세요." : "임시 교원명으로 사전 편성을 시작할 수 있습니다."}
            />
          )}
          <RosterSheet key={[c.workspace.id,c.year.id,c.role,manager,c.operations?.rosterEmails!=null].join(":")} context={c} people={people} visible={visible}
            save={actions.editRoster} onDirty={setRosterDirty} onSaved={refresh} pending={pending} setPending={setPending}
            onEdit={openEdit} onImport={()=>{setCopyError("");setCopyOpen(true)}}/>
          {c.role === "admin" && (
            <Drawer open={copyOpen} onOpenChange={open=>{if(!pending)setCopyOpen(open)}} size="md" title="이전 학년도 명부 가져오기" description="과거 명부를 보존하고 선택한 교원의 새 학년도 등록안을 만듭니다.">
              <div className="form-stack">
                <p className="muted-small">
                  담임·부장·세부 업무·경감 시수는 새 학년도에 다시 지정합니다. 근무 상태와 소속 부서를 확인하세요.
                </p>
                <div className="heading-actions">
                  <select
                    aria-label="명부를 가져올 학년도"
                    value={copyYear}
                    onChange={(e) => {
                      setCopyYear(e.target.value);
                      setCopyError("");
                      setTemplates([]);
                    }}
                  >
                    <option value="">학년도 선택</option>
                    {c.years
                      .filter((y) => y.year < c.year!.year)
                      .map((y) => (
                        <option key={y.id} value={y.id}>
                          {y.year}학년도
                        </option>
                      ))}
                  </select>
                  <Button
                    variant="outline"
                    disabled={!copyYear || pending}
                    onClick={async () => {
                      setPending(true);
                      setCopyError("");
                      try {
                        const r = await actions.previousStaff({
                          workspaceId: c.workspace.id,
                          yearId: copyYear,
                        });
                        if (r.ok) setTemplates(r.data);
                        else setCopyError(r.error);
                      } catch {
                        setCopyError("이전 명부를 불러오지 못했습니다.");
                      } finally {
                        setPending(false);
                      }
                    }}
                  >
                    명부 조회
                  </Button>
                </div>
                {copyError && <p role="alert">{copyError}</p>}
                {templates.map((t) => (
                  <div key={t.id} className="heading-actions" style={{ justifyContent: "space-between" }}>
                    <span>{t.display_name} · {t.status}</span>
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={alreadyAppointed(t,staff)}
                      onClick={() => {
                        setCopyOpen(false);
                        openEdit(nextYearStaffDraft(t,c.year!.id,c.members.map(m=>m.user_id)));
                      }}
                    >
                      {alreadyAppointed(t,staff)?"이미 등록됨":"신학년도 등록안 만들기"}
                    </Button>
                  </div>
                ))}
              </div>
            </Drawer>
          )}
        </section>
      ) : tab==="계정" && c.role==="admin" ? (
        <Members context={c} relatedTools={<PlanningPermissions context={c}/>} />
      ) : tab==="조직" ? (
        <DutyBook key={c.workspace.id+c.year.id} context={c} staff={staff} directory={people}
          subjects={subjectNames} onDirty={setDutiesDirty} manage={actions.manageDuties}
          onSaveStaff={actions.saveStaff} onPreviousStaff={actions.previousStaff}
          onStaff={openEdit} onRefresh={refresh}
          onOpenDirectory={async()=>{if(dutiesDirty&&!await confirmDialog("저장하지 않은 업무분장 변경을 버릴까요?"))return;setDutiesDirty(false);setTab("명부");}}/>
      ) : (
        <section className="staffing-plan">
            <div className="heading-actions no-print">
              <label>분석 학기 <select aria-label="분석 학기" value={term} onChange={e=>setTerm(Number(e.target.value))}>
                <option value={1}>1학기</option><option value={2}>2학기</option>
              </select></label>
              <label>편성안 이름 <input aria-label="편성안 이름" value={scenario.name} maxLength={100} onChange={e=>update({...scenario,name:e.target.value})}/></label>
              <Button
                loading={pending}
                disabled={!dirty}
                onClick={async () => {
                  const parsed = scenarioSchema.safeParse(scenario);
                  if (!parsed.success) {
                    toast.warning(parsed.error.issues[0].message);
                    return;
                  }
                  const submittedRevision = scenarioRevision.current;
                  setPending(true);
                  try {
                    const result = await actions.saveScenario({
                      workspaceId: c.workspace.id,
                      yearId: c.year!.id,
                      scenario: parsed.data,
                    });
                    if (!result.ok) toast.error(result.error);
                    else {
                      if (scenarioRevision.current === submittedRevision) {
                        setDirty(false);
                        toast.success("가상 편성안과 계산 결과를 저장했습니다. 원본 자료는 유지됩니다.");
                      } else {
                        toast.info("가상 편성안을 저장했습니다. 저장 중에 수정한 내용은 한 번 더 저장해 주세요.");
                      }
                      refresh();
                    }
                  } catch {
                    toast.error(
                      "저장하지 못했습니다. 가상안 입력은 유지됩니다.",
                    );
                  } finally {
                    setPending(false);
                  }
                }}
              >
                가상안 저장
              </Button>
              <Button
                variant="outline"
                disabled={pending}
                onClick={async () => {
                  if (
                    !dirty ||
                    await confirmDialog({
                      title: "가상안 입력을 초기화할까요?",
                      description: "현재 입력 내용을 비우고 원본 기준으로 돌아갑니다.",
                      confirmLabel: "초기화",
                      tone: "destructive",
                    })
                  ) {
                    setRevision(x=>x+1);setScenario(emptyScenario());
                    setDirty(false);
                  }
                }}
              >
                원본 기준으로 초기화
              </Button>
              <label>
                저장안 비교{" "}
                <select
                  aria-label="저장안 비교"
                  value={comparison}
                  onChange={(e) => setComparison(e.target.value)}
                >
                  <option value="">선택</option>
                  {c.operations?.scenarios.map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.name}
                    </option>
                  ))}
                </select>
              </label>
              {saved && (
                <Button
                  variant="outline"
                  onClick={async () => {
                    if (
                      !dirty ||
                      await confirmDialog({
                        title: "저장안으로 검토를 시작할까요?",
                        description: "현재 가상안 입력은 선택한 저장안으로 바뀝니다.",
                        confirmLabel: "불러오기",
                        tone: "destructive",
                      })
                    )
                      {setRevision(x=>x+1);update(saved.document.scenario);}
                  }}
                >
                  저장안으로 검토 시작
                </Button>
              )}
              <Button variant="outline" onClick={()=>window.print()}>분석표 인쇄</Button>
            </div>
            <StaffingSheet context={c} report={report} baseline={baseline} previous={previous}
              scenario={scenario} revision={revision} update={update}/>
            {saved && (
              <p>
                저장안은 저장 당시 계산값입니다. 현재 원본의 변경은 새 검토를
                시작하면 반영됩니다.
              </p>
            )}
          </section>
      )}
      <Drawer
        open={edit !== undefined}
        onOpenChange={(open) => {
          if (!open) closeEdit();
        }}
        dirty={editDirty}
        size="md"
        title={edit ? "교원 정보 수정" : "교원 등록"}
        description={tab==="조직" ? "명부의 부서·부장·담임 변경은 저장 즉시 반영됩니다. 업무분장 초안은 별도로 확정하세요." : "교원 등록은 계정을 만들거나 접근 권한을 부여하지 않습니다."}
      >
        {edit !== undefined && (
          <StaffForm
            key={edit?.id ?? "new"}
            context={c}
            staff={edit}
            save={actions.saveStaff}
            onDirtyChange={setEditDirty}
            onDone={() => {
              closeEdit();
              refresh();
            }}
          />
        )}
      </Drawer>
      </WorkSidebarLayout>
    </div>
  );
}
function StaffForm({
  context: c,
  staff,
  save,
  onDirtyChange,
  onDone,
}: {
  context: Context;
  staff: StaffAppointment | null;
  save: StaffingActions["saveStaff"];
  onDirtyChange: (dirty: boolean) => void;
  onDone: () => void;
}) {
  const [initial] = useState<StaffInput>(() => staff ?? freshStaff());
  const [v, setV] = useState<StaffInput>(initial),
    [pending, setPending] = useState(false),
    [error, setError] = useState("");
  useEffect(() => {
    onDirtyChange(JSON.stringify(v) !== JSON.stringify(initial));
  }, [v, initial, onDirtyChange]);
  const fieldId = useId();
  const text = (
    key: "display_name" | "department" | "duties",
    label: string,
  ) => (
    <Field label={label} id={fieldId+"-"+key}>
      <input
        id={fieldId+"-"+key}
        aria-label={label}
        value={v[key]}
        maxLength={key === "duties" ? 300 : key === "department" ? 60 : 80}
        required={key === "display_name"}
        onChange={(e) =>
          setV({
            ...v,
            [key]: e.target.value,
            ...(key === "department" && !e.target.value.trim()
              ? { is_department_head: false }
              : {}),
          })
        }
      />
    </Field>
  );
  return (
    <form
      className="form-stack operations-form staffing-form"
      onSubmit={async (e) => {
        e.preventDefault();
        const parsed = staffInputSchema.safeParse(v);
        if (!parsed.success) {
          setError(parsed.error.issues[0].message);
          return;
        }
        setPending(true);
        try {
          const result = await save({
            workspaceId: c.workspace.id,
            yearId: c.year!.id,
            id: staff?.id || null,
            version: staff?.id ? staff.version : 0,
            staff: parsed.data,
          });
          if (result.ok) onDone();
          else setError(result.error);
        } catch {
          setError("저장하지 못했습니다. 입력은 유지됩니다.");
        } finally {
          setPending(false);
        }
      }}
    >
      <fieldset disabled={pending} className="form-stack">
        {text("display_name", "성명 또는 임시 교원명")}
        <div className="form-two">
          {text("department", "소속 부서")}
          {text("duties", "담당 업무")}
        </div>
        <label className="ep-choice-field"><input type="checkbox" checked={!!v.is_department_head} disabled={!v.department.trim()} onChange={e=>setV({...v,is_department_head:e.target.checked})}/> 부장 지정</label>
        <label>
          연결할 가입 계정
          <select
            aria-label="연결할 가입 계정"
            value={v.user_id ?? ""}
            onChange={(e) => setV({ ...v, user_id: e.target.value || null })}
          >
            <option value="">가입 전·미연결</option>
            {c.members.map((m) => (
              <option key={m.user_id} value={m.user_id}>
                {m.display_name} · {m.email}
              </option>
            ))}
          </select>
        </label>
        <fieldset>
          <legend>지도 가능 과목</legend>
          <div className="operations-checks">
            {c.subjects.map((s) => (
              <label key={s.id}>
                <input
                  type="checkbox"
                  checked={v.subject_ids.includes(s.id)}
                  onChange={(e) =>
                    setV({
                      ...v,
                      subject_ids: e.target.checked
                        ? [...v.subject_ids, s.id]
                        : v.subject_ids.filter((id) => id !== s.id),
                      primary_subject_id:
                        !e.target.checked && v.primary_subject_id === s.id
                          ? null
                          : v.primary_subject_id,
                    })
                  }
                />
                {s.name}
              </label>
            ))}
          </div>
        </fieldset>
        <label>
          수급 분석 주 담당 과목
          <select
            aria-label="수급 분석 주 담당 과목"
            value={v.primary_subject_id ?? ""}
            onChange={(e) =>
              setV({ ...v, primary_subject_id: e.target.value || null })
            }
          >
            <option value="">미지정</option>
            {c.subjects
              .filter((s) => v.subject_ids.includes(s.id))
              .map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
          </select>
        </label>
        <label>
          담임 학급
          <select
            value={v.homeroom_class_id ?? ""}
            onChange={(e) =>
              setV({ ...v, homeroom_class_id: e.target.value || null })
            }
          >
            <option value="">비담임</option>
            {c.classes.map((cls) => (
              <option key={cls.id} value={cls.id}>
                {cls.grade}학년 {cls.class_number}반
              </option>
            ))}
          </select>
        </label>
        <div className="form-two">
          <label>
            근무 형태
            <select
              aria-label="근무 형태"
              value={v.employment}
              onChange={(e) =>
                setV({
                  ...v,
                  employment: e.target.value as StaffInput["employment"],
                })
              }
            >
              {["정규", "기간제", "시간강사", "순회", "미정"].map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </label>
          <label>
            재직 상태
            <select
              aria-label="재직 상태"
              value={v.status}
              onChange={(e) =>
                setV({ ...v, status: e.target.value as StaffInput["status"] })
              }
            >
              {["재직", "휴직", "파견", "전출", "퇴직", "계약 종료", "배치 예정"].map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </label>
        </div>
        {staff&&staff.status!==v.status&&["휴직","전출","퇴직"].includes(v.status)&&<p role="status" className="info-box">재직 상태 변경은 기존 시간표와 수업·평가계획을 자동으로 변경하지 않습니다. 담당 교원과 업무별 권한을 별도로 확인해 주세요.</p>}
        <div className="form-two">
          <label>
            목표 주당 시수
            <input
              type="number"
              min={0}
              max={40}
              step="0.5"
              value={v.target_hours}
              onChange={(e) =>
                setV({ ...v, target_hours: Number(e.target.value) })
              }
            />
          </label>
          <label>
            경감 시수
            <input
              type="number"
              min={0}
              max={40}
              step="0.5"
              value={v.reduction_hours}
              onChange={(e) =>
                setV({ ...v, reduction_hours: Number(e.target.value) })
              }
            />
          </label>
        </div>
        {error && <p role="alert">{error}</p>}
        <Button type="submit">{pending ? "저장 중…" : "교원 정보 저장"}</Button>
      </fieldset>
    </form>
  );
}
