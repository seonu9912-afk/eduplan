"use client";
import { AllocationSheet } from "../../../legacy/workspace/components/AllocationSheet";
import type { TimetableDocument } from "@/lib/timetable-bridge";
import { Disclosure } from "@/components/ui/disclosure";
import { confirmDialog } from "@/components/ui/feedback-dialog";
import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { z } from "zod";
import { DailyOperationsWorkspace, LegacyDailyOperationsWorkspace } from "@/components/features/daily-operations-workspace";
import { operationsPreviewContext } from "./operations-fixture";
import { Staffing, type StaffingActions } from "@/components/features/staffing";
import { PersonalDay } from "@/components/features/personal-day";
import { MyTasks } from "@/components/features/my-tasks";
import type { TaskData, SchoolTask } from "@/lib/school-tasks";
import { registerTaskPreviewAdapter } from "@/lib/task-client-store";
import { CompactHeaderWeather } from "@/components/features/school-weather-display";
import { MealSelector } from "@/components/features/meal-selector";
import "@/components/features/school-extras.css";
import { StandaloneNotificationCenter as NotificationCenter } from "@/components/features/notification-center";
import { SchoolSettings } from "@/components/features/settings";
import { LessonLedger } from "@/components/features/lesson-ledger";
import { OfficialTimetable } from "@/components/features/official-timetable";
import { OfficialCurriculum, OfficialSchedule } from "@/components/features/school-plan-readers";
import {
  AcademicCalendar,
  type CalendarActions,
} from "@/components/features/academic-calendar";
import { WorkPlans } from "@/components/features/work-plans";
import { teachingAvailability } from "@/lib/teaching-availability";
import { TimetableReference } from "@/components/features/teaching/timetable-reference";
import { TeachingModule } from "@/components/features/teaching";
import { Button } from "@/components/ui/button";
import { ThemePreferenceControl } from "@/components/theme-preference";
import { annualSchema } from "@/lib/academic";
import { calendarChangeSchema } from "@/lib/academic-calendar";
import {
  directoryEntry,
  staffInputSchema,
  scenarioSchema,
  staffingReport,
  type ScenarioRecord,
  type StaffingScenario,
} from "@/lib/staffing";
import { withWeeklyHours, evaluateCell } from "@/lib/curriculum-design";
import type { Context } from "@/lib/models";
import type { CurriculumPublication, SchoolPlanPublication } from "@/lib/school-publications";
import type { Json } from "@/lib/database.types";
function calendarPreviewPublications(c:Context):SchoolPlanPublication[] {
  return [{id:"preview-calendar",workspace_id:c.workspace.id,academic_year_id:c.year!.id,domain:"calendar",source_version:1,starts_on:`${c.year!.year}-03-01`,published_at:`${c.year!.year}-02-20T00:00:00Z`,published_by:c.userId,change_note:"검증용 공개 학사일정",payload:JSON.parse(JSON.stringify({document:c.annual?.document,events:c.events,semesters:c.semesters,classes:c.classes})) as Json}];
}
function taskPreviewData(c:Context):TaskData {
  const year=c.year!.year;
  const stamp=`${year}-03-01T09:00:00+09:00`;
  const oldStamp=`${year}-01-15T09:00:00+09:00`;
  const base:SchoolTask={id:"preview-task",workspace_id:c.workspace.id,academic_year_id:c.year!.id,owner_id:c.userId,author_name:null,kind:"personal",list_id:null,title:"",description:"",department:"",due_date:null,due_time:null,resources:[],submission_url:null,source_business_id:null,deadline_from_source:false,completed_at:null,cancelled_at:null,created_at:stamp,updated_at:stamp,version:1};
  const distributed:SchoolTask={...base,id:"preview-distributed",kind:"distributed",author_name:"교무부장",title:"학교 배포 실습 업무",department:"교무부",due_date:`${year}-03-12`};
  const distributedOverdue:SchoolTask={...base,id:"preview-distributed-late",kind:"distributed",author_name:"연구부장",title:"학사일정 검토 의견 제출",department:"연구부",due_date:`${year}-03-01`};
  const lessonListId="11111111-1111-4111-8111-111111111111";
  const homeroomListId="22222222-2222-4222-8222-222222222222";
  return {
    tasks:[
      {...base,id:"preview-personal",title:"개인 수업 자료 준비",due_date:`${year}-03-10`},
      {...base,id:"preview-personal-today",title:"오늘 출결 마감 확인",due_date:`${year}-03-02`},
      {...base,id:"preview-personal-undated",title:"교재 참고 도서 정리",due_date:null},
      {...base,id:"preview-custom-lesson",list_id:lessonListId,title:"1단원 활동지 인쇄",due_date:`${year}-03-04`},
      {...base,id:"preview-custom-homeroom",list_id:homeroomListId,title:"학급 안내장 배부",due_date:`${year}-03-03`},
      distributed,
      distributedOverdue,
      {...base,id:"preview-completed",title:"완료한 실습 업무",completed_at:stamp},
      {...base,id:"preview-completed-expired",title:"30일 지난 완료 업무",completed_at:oldStamp},
    ],
    recipients:[
      {workspace_id:c.workspace.id,academic_year_id:c.year!.id,task_id:distributed.id,teacher_id:"preview-teacher",user_id:c.userId,recipient_name:"실습 교원",assigned_at:stamp,completed_at:null,removed_at:null},
      {workspace_id:c.workspace.id,academic_year_id:c.year!.id,task_id:distributedOverdue.id,teacher_id:"preview-teacher",user_id:c.userId,recipient_name:"실습 교원",assigned_at:stamp,completed_at:null,removed_at:null},
    ],
    directory:[{teacher_id:"preview-teacher",user_id:c.userId,display_name:"실습 교원",department:"교무부",grade:null}],
    lists:[
      {id:lessonListId,workspace_id:c.workspace.id,owner_id:c.userId,name:"수업 준비",icon:"book",sort_order:0,created_at:stamp,updated_at:stamp},
      {id:homeroomListId,workspace_id:c.workspace.id,owner_id:c.userId,name:"담임 업무",icon:"users",sort_order:1,created_at:stamp,updated_at:stamp},
    ],
    listsSupported:true,
  };
}
function publishedCurriculumExamples(year:number):CurriculumPublication[] {
  const subject_names={core:"실습 공통 과목",electiveA:"실습 선택 과목 A",electiveB:"실습 선택 과목 B"};
  const hours=[{grade:1,semester:1,subject_id:"core",hours:40},{grade:1,semester:2,subject_id:"core",hours:36}];
  for(const [semester,a,b] of [[1,16,16],[2,16,24]]){
    hours.push({grade:1,semester,subject_id:"electiveA",hours:a},{grade:1,semester,subject_id:"electiveB",hours:b});
  }
  const spring:CurriculumPublication={id:"practice-spring",cohort_year:year,version:1,unit:"hours",
    confirmed_at:`${year}-02-20T00:00:00Z`,starts_on:`${year}-03-01`,subject_names,hours,
    design:{format:"eduplan-curriculum-v2",choiceSets:[1,2].map(semester=>({grade:1,semester,
      subjectIds:["electiveA","electiveB"],requiredCount:1}))}};
  const fall:CurriculumPublication={...spring,id:"practice-fall",version:2,
    confirmed_at:`${year}-08-10T00:00:00Z`,starts_on:`${year}-08-18`,
    hours:hours.map(row=>row.subject_id==="core"&&row.semester===1?{...row,hours:60}:row)};
  return [fall,spring];
}
function createStore(large: boolean) {
  const key = large ? "eduplan-daily-20-rehearsal-v1" : "eduplan-operations-rehearsal-v1";
  let snapshot: Context | null = null;
  const listeners = new Set<() => void>();
  function notify() {
    listeners.forEach((l) => l());
  }
  function read() {
    try {
      const saved = localStorage.getItem(key);
      snapshot = saved ? JSON.parse(saved) : operationsPreviewContext(large);
    } catch {
      snapshot = operationsPreviewContext(large);
    }
    notify();
  }
  function save(next: Context) {
    localStorage.setItem(key, JSON.stringify(next));
    snapshot = next;
    notify();
  }
  const staffing: StaffingActions = {
    editRoster: async (input) => {
      const {entries}=z.object({entries:z.array(z.object({
        id:z.uuid().nullable(),version:z.number(),staff:staffInputSchema,email:z.string()
      }))}).parse(input);
      const c=structuredClone(snapshot!);
      const ops=c.operations!;
      const emails=ops.rosterEmails??{};
      for(const entry of entries){
        const old=ops.staff.find(s=>s.id===entry.id);
        if(entry.id && old?.version!==entry.version)return {ok:false,error:"다른 창에서 교원 정보가 변경되었습니다."};
        const row={...entry.staff,id:entry.id??crypto.randomUUID(),workspace_id:c.workspace.id,
          academic_year_id:c.year!.id,version:entry.version+1,updated_at:new Date().toISOString()};
        if(old)Object.assign(old,row);else ops.staff.push(row);
        if(!entry.email||["전출","퇴직","계약 종료"].includes(row.status))delete emails[row.id];
        else emails[row.id]=entry.email;
      }
      ops.rosterEmails=emails;
      ops.directory=ops.staff.map(directoryEntry);
      save(c);
      return {ok:true,data:emails};
    },
    manageDuties:async(input)=>{
      const v=input as {expected:number;entries:unknown[]|null;applyOn:string|null};
      const storeKey=key+":duties";
      const current=JSON.parse(localStorage.getItem(storeKey)??'{"revision":0,"positions":[],"identities":{},"scheduled":null,"startsOn":null}');
      if(!v.entries)return {ok:true,data:current};
      if(v.expected!==current.revision)return {ok:false,error:"다른 편집 내용이 있습니다."};
      const next={...current,revision:current.revision+1,positions:v.entries,startsOn:v.applyOn};
      localStorage.setItem(storeKey,JSON.stringify(next));
      return {ok:true,data:next};
    },
    saveStaff: async (input) => {
      const v = z
        .object({
          id: z.uuid().nullable(),
          version: z.number(),
          staff: staffInputSchema,
        })
        .parse(input);
      const c = structuredClone(snapshot!);
      const old = c.operations!.staff.find((x) => x.id === v.id);
      if (v.id && old?.version !== v.version)
        return { ok: false, error: "다른 창에서 교원 정보가 변경되었습니다." };
      if (
        v.staff.user_id &&
        c.operations!.staff.some(
          (t) => t.id !== v.id && t.user_id === v.staff.user_id,
        )
      )
        return { ok: false, error: "이미 연결된 가입 계정입니다." };
      const row = {
        ...v.staff,
        id: v.id ?? crypto.randomUUID(),
        workspace_id: c.workspace.id,
        academic_year_id: c.year!.id,
        version: v.version + 1,
        updated_at: new Date().toISOString(),
      };
      c.operations!.staff = [
        ...c.operations!.staff.filter((t) => t.id !== row.id),
        row,
      ];
      c.operations!.directory = c.operations!.staff.map(directoryEntry);
      save(c);
      return { ok: true, data: row };
    },
    saveScenario: async (input) => {
      const scenario = scenarioSchema.parse(
          (input as { scenario: StaffingScenario }).scenario,
        ),
        c = structuredClone(snapshot!);
      const row: ScenarioRecord = {
        id: crypto.randomUUID(),
        workspace_id: c.workspace.id,
        academic_year_id: c.year!.id,
        name: scenario.name,
        created_at: new Date().toISOString(),
        document: {
          scenario,
          reports: [1, 2].map((s) => staffingReport(c, s, scenario)),
          sourceVersions: Object.fromEntries(
            c.plans.map((p) => [p.id, p.version]),
          ),
        },
      };
      c.operations!.scenarios.unshift(row);
      save(c);
      return { ok: true, data: row.id };
    },
    previousStaff: async () => ({ ok: true, data: [] }),
  };
  const calendar: CalendarActions = {
    saveAnnual: async (input) => {
      const v=z.object({version:z.number(),document:annualSchema}).parse(input);
      const c=structuredClone(snapshot!);
      if(v.version!==c.annual!.version)return {ok:false,error:"다른 편집자가 먼저 저장했습니다."};
      c.annual={...c.annual!,version:v.version+1,document:v.document};save(c);
      return {ok:true,data:c.annual.version};
    },
    loadCalendarState: async () => ({
      ok: true,
      data: { annual: snapshot!.annual, events: snapshot!.events, history: [] },
    }),
    saveCalendarChanges: async (input) => {
      const v = z
          .object({ changes: z.array(calendarChangeSchema) })
          .parse(input),
        c = structuredClone(snapshot!),
        plan = annualSchema.parse(c.annual!.document);
      for (const change of v.changes) {
        if (change.kind === "day") {
          if (change.value) plan.days[change.date] = change.value;
          else delete plan.days[change.date];
        } else if (change.kind === "holidays") plan.holidays = change.value;
        else {
          c.events = c.events.filter((e) => e.id !== change.id);
          if (change.value)
            c.events.push({
              ...change.value,
              id: change.id,
              workspace_id: c.workspace.id,
              academic_year_id: c.year!.id,
              school_id: null,
              version: change.version + 1,
              created_by: c.userId,
              updated_at: new Date().toISOString(),
            });
          plan.allocations = [
            ...plan.allocations.filter((a) => a.eventId !== change.id),
            ...change.allocations,
          ];
        }
      }
      c.annual = {
        ...c.annual!,
        version: c.annual!.version + 1,
        document: plan,
      };
      save(c);
      return {
        ok: true,
        data: {
          ok: true,
          state: { annual: c.annual, events: c.events, history: [] },
        },
      };
    },
    confirmAcademicCalendar: async () => ({
      ok: false,
      error: "실습 자료는 실제 학교 확정본으로 배포되지 않습니다.",
    }),
    previewHolidays: async () => ({
      ok: false,
      error: "실습에서는 외부 공휴일 자료를 가져오지 않습니다.",
    }),
  };
  return {
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      if (!snapshot) read();
      const handle = () => read();
      window.addEventListener("storage", handle);
      return () => {
        listeners.delete(listener);
        window.removeEventListener("storage", handle);
      };
    },
    getSnapshot: () => snapshot,
    applyDailyFixture: save,
    getServerSnapshot: () => null,
    staffing,
    calendar,
    saveWork: async (input: unknown) => {
      const v = z
          .object({ version: z.number(), document: annualSchema })
          .parse(input),
        c = structuredClone(snapshot!);
      if (v.version !== c.annual?.version)
        return { ok: false as const, error: "자료가 변경되었습니다." };
      c.annual = { ...c.annual!, version: v.version + 1, document: v.document };
      save(c);
      return { ok: true as const, data: c.annual.version };
    },
    changeWeekly: (amount: number) => {
      const c = structuredClone(snapshot!),
        subject = c.subjects.find((s) => s.name === "국어")!;
      for (const p of c.plans) {
        const grade = c.year!.year - p.cohort_year + 1;
        const doc = withWeeklyHours(
          c.operations!.designs[p.id],
          subject.id,
          grade,
          1,
          amount,
        );
        c.operations!.designs[p.id] = doc;
        p.version++;
        c.hours = c.hours.map((h) =>
          h.plan_id === p.id &&
          h.subject_id === subject.id &&
          h.grade === grade &&
          h.semester === 1
            ? {
                ...h,
                hours: evaluateCell(
                  doc,
                  doc.cells.find(
                    (x) =>
                      x.subjectId === h.subject_id &&
                      x.grade === grade &&
                      x.semester === 1,
                  )!,
                ).total,
              }
            : h,
        );
      }
      save(c);
    },
  };
}
export function OperationsPreview({large=false,legacy=false}:{large?:boolean;legacy?:boolean}) {
  const Worktable = legacy ? LegacyDailyOperationsWorkspace : DailyOperationsWorkspace;
  const [store] = useState(()=>createStore(large)),
    c = useSyncExternalStore(
      store.subscribe,
      store.getSnapshot,
      store.getServerSnapshot,
    );
  const [scenario,setScenario]=useState("all");
  const [homeDate,setHomeDate]=useState("normal");
  const previewDate=large&&homeDate==="special"?"2027-03-05":"2027-03-02";
  const scenarios:Record<string,string[]>={all:[],calendar:["curriculum","timetable","lesson-operations","teaching","tasks"],timetable:["curriculum","calendar","plans","lesson-operations","teaching","tasks"],teaching:["curriculum","calendar","plans","timetable","lesson-operations","tasks"],none:["curriculum","calendar","plans","timetable","lesson-operations","teaching","tasks"]};
  const [tab, setTab] = useState("오늘"),
    [dirty, setDirty] = useState(false);
  const onDirty = useCallback((v: boolean) => setDirty(v), []);
  const previewWorkspaceId = c?.workspace.id;
  const previewYearId = c?.year?.id;
  const previewUserId = c?.userId;
  useEffect(() => {
    if (!previewWorkspaceId || !previewYearId || !previewUserId) return;
    const scope = { workspace: previewWorkspaceId, year: previewYearId, userId: previewUserId };
    const shouldFail = () => {
      const win = window as unknown as { __eduplanTaskFailNext?: boolean };
      if (win.__eduplanTaskFailNext) {
        win.__eduplanTaskFailNext = false;
        return true;
      }
      return false;
    };
    registerTaskPreviewAdapter(scope, {
      flagTask: async () => shouldFail()
        ? {ok:false,error:"긴급 표시를 저장하지 못했습니다."}
        : {ok:true,data:undefined},
      saveTask: async (input) => {
        if (shouldFail()) return { ok: false, error: "서버 저장에 실패했습니다." };
        return { ok: true, data: input.id };
      },
      changeTask: async () => {
        if (shouldFail()) return { ok: false, error: "완료 상태를 저장하지 못했습니다." };
        return { ok: true, data: undefined };
      },
      saveList: async (input) => {
        if (shouldFail()) return { ok: false, error: "목록을 저장하지 못했습니다." };
        return { ok: true, data: input.id };
      },
      deleteList: async () => {
        if (shouldFail()) return { ok: false, error: "목록을 삭제하지 못했습니다." };
        return { ok: true, data: undefined };
      },
      reorderLists: async () => {
        if (shouldFail()) return { ok: false, error: "목록 순서를 변경하지 못했습니다." };
        return { ok: true, data: undefined };
      },
    });
    return () => registerTaskPreviewAdapter(scope, null);
  }, [previewWorkspaceId, previewYearId, previewUserId]);
  const previewTasks = useMemo(() => (c ? (c.myTasks ?? taskPreviewData(c)) : null), [c]);
  if (!c || !previewTasks) return <p>통합 운영 실습 자료를 불러오고 있습니다.</p>;
  const tabs = ["오늘", "교원·수급", "수업 배당", "학사일정", "월중·주간", "시간표 조회", "일과 작업표", "수업 연계", "공개 학사일정", "공개 주간계획", "공개 교육과정표", "학교 설정", "알림", "할 일 화면 실습", ...(large?["운영 시수 실습"]:[])];
  return (
    <div className="operations-module">
      <header>
        <h1>학교 운영 통합 실습</h1>
        <p>
          {c.classes.length}학급·{c.operations?.staff.length ?? 0}명 교원의 가상 자료입니다. 입력은 이 브라우저에만 저장되며
          운영 데이터·알림 발송에 연결되지 않습니다.
        </p>
      </header>
      <ThemePreferenceControl />
      <nav aria-label="통합 운영 실습 단계" className="operations-tabs">
        {tabs.map((name) => (
          <Button
            key={name}
            variant={tab === name ? "default" : "outline"}
            onClick={async () => {
              if (
                !dirty ||
                await confirmDialog({
                  title: "저장하지 않은 입력을 버리고 이동할까요?",
                  description: "현재 화면의 입력 내용은 저장되지 않습니다.",
                  confirmLabel: "이동",
                  tone: "destructive",
                })
              ) {
                setDirty(false);
                setTab(name);
              }
            }}
          >
            {name}
          </Button>
        ))}
      </nav>
      <Disclosure className="panel" label="교육과정 변경 연계 실습">
        <p>
          1학기 국어의 학급당 주당 시수를 모든 학년에 적용합니다. 교원 수급과
          수업 기준은 즉시 갱신되고, 기존 시간표 배정은 유지됩니다.
        </p>
        <label>
          국어 주당 시수{" "}
          <input
            aria-label="연계 실습 국어 주당 시수"
            type="number"
            min={0}
            max={10}
            value={
              c.operations!.designs[c.plans[0].id].cells.find(
                (x) =>
                  x.subjectId ===
                    c.subjects.find((s) => s.name === "국어")!.id &&
                  x.grade === 1 &&
                  x.semester === 1,
              )?.weekly ?? 0
            }
            onChange={(e) => {
              const n = Number(e.target.value);
              if (Number.isFinite(n) && n >= 0 && n <= 10)
                store.changeWeekly(n);
            }}
          />
        </label>
      </Disclosure>
      {tab === "오늘" && (
        <><label className="panel">선택적 사용 실습
          <select aria-label="선택적 사용 실습" value={scenario} onChange={e=>setScenario(e.target.value)}>
            <option value="all">전체 기능</option><option value="calendar">학사일정·업무계획만</option>
            <option value="timetable">시간표만</option><option value="teaching">교수학습계획만</option><option value="none">공통 홈 정보만</option>
          </select>
        </label>
        {large&&<label className="panel">홈 검증 날짜<select aria-label="홈 검증 날짜" value={homeDate} onChange={e=>setHomeDate(e.target.value)}><option value="normal">일반 수업일</option><option value="special">특별 시정표 적용일</option></select></label>}
        <PersonalDay
          context={{
            ...c,
            myTasks: previewTasks,
            personalWorkspace: {
              assignment: {
                subjects: "국어",
                departments: "교무지원부",
                homerooms: "",
                roles: "",
                duties: "",
              },
              subjectLabel: "",
              departmentLabel: "",
              supported: false,
              favorites: [
                { id: "preview-fav-1", workspace_id: c.workspace.id, owner_user_id: c.userId, item_type: "feature", feature_id: "plans", label: "업무계획", url: null, sort_order: 0 },
                { id: "preview-fav-2", workspace_id: c.workspace.id, owner_user_id: c.userId, item_type: "feature", feature_id: "timetable", label: "시간표", url: null, sort_order: 10 },
                { id: "preview-fav-3", workspace_id: c.workspace.id, owner_user_id: c.userId, item_type: "feature", feature_id: "teaching", label: "수업·평가", url: null, sort_order: 20 },
                { id: "preview-fav-4", workspace_id: c.workspace.id, owner_user_id: c.userId, item_type: "feature", feature_id: "tasks", label: "나의 할 일", url: null, sort_order: 30 },
                { id: "preview-fav-5", workspace_id: c.workspace.id, owner_user_id: c.userId, item_type: "external_link", feature_id: null, label: "나이스 업무포털", url: "https://www.neis.go.kr", sort_order: 40 },
                { id: "preview-fav-6", workspace_id: c.workspace.id, owner_user_id: c.userId, item_type: "external_link", feature_id: null, label: "부산교육청", url: "https://www.pen.go.kr", sort_order: 50 },
              ],
            },
            workspace: { ...c.workspace, hidden_menus: scenarios[scenario] ?? [] },
          }}
          today={previewDate}
          previewNow={previewDate + "T08:57:00+09:00"}
          headerWeather={
            <CompactHeaderWeather
              address="실습용 날씨"
              weather={{
                temperature: 12,
                condition: "맑음",
                observedAt: "09:00",
                forecastHour: "10:00",
                low: 5,
                high: 15,
                precipitation: 10,
                hourly: [],
              }}
            />
          }
          mealData={
            <section className="personal-widget school-public-widget home-meal-widget" data-kind="meal" aria-label="오늘의 급식">
              <MealSelector
                meals={[
                  { code: "1", name: "조식", dishes: ["현미밥", "미역국", "계란말이", "시금치나물", "김치"] },
                  { code: "2", name: "중식", dishes: ["잡곡밥", "된장국", "채소볶음", "생선구이(5.6)", "배추김치(9)"] },
                  { code: "3", name: "석식", dishes: ["보리밥", "콩나물국", "닭갈비", "숙주나물", "김치"] },
                ]}
                today={previewDate}
                ends={{ "1": 480, "2": 840, "3": 1170 }}
                initialMinutes={600}
              />
            </section>
          }
        /></>
      )}
      {tab==="수업 배당"&&c.operations?.timetable&&<AllocationPreview initial={c.operations.timetable.document}/>}
      {tab === "교원·수급" && (
        <Staffing
          context={c}
          onDirtyChange={onDirty}
          actions={store.staffing}
          onRefresh={() => {}}
        />
      )}
      {tab === "학사일정" && (
        <AcademicCalendar
          context={c}
          today="2027-03-02"
          onDirtyChange={onDirty}
          actions={store.calendar}
        />
      )}
      {tab === "월중·주간" && (
        <WorkPlans
          context={c}
          today="2027-03-02"
          onDirtyChange={onDirty}
          save={store.saveWork}
        />
      )}
      {tab === "학교 설정" && <SchoolSettings context={c} />}
      {tab === "할 일 화면 실습" && <MyTasks context={{...c,myTasks:previewTasks}} today={previewDate} standalone />}
      {tab === "알림" && <NotificationCenter context={{...c,teachingDeadlines:null,operations:c.operations?{...c.operations,notifications:[]}:c.operations}} />}
      {tab === "공개 교육과정표" && <OfficialCurriculum context={{...c,curriculumPublications:publishedCurriculumExamples(c.year!.year)}} />}
      {tab === "공개 주간계획" && <OfficialSchedule context={{...c,myTasks:{tasks:[],recipients:[],directory:[]}}} today="2027-03-02" work actions={!c.sharedWork && <Button variant="outline">업무계획 관리</Button>} />}
      {tab === "공개 학사일정" && <OfficialSchedule context={{...c,schoolPublications:calendarPreviewPublications(c)}} today="2027-03-02" initialDate="2027-03-02" actions={<Button variant="outline">학사일정 관리</Button>} />}
      {tab === "일과 작업표" && <Worktable context={c} initialDate="2027-03-02" fixture onFixtureApply={store.applyDailyFixture} />}
      {tab === "운영 시수 실습" && large && <LessonLedger context={c} today="2027-03-02" fixture standalone />}
      {tab === "시간표 조회" && <OfficialTimetable context={c} today="2027-03-02" initialDate="2027-03-02" />}
      {tab === "수업 연계" && (
        <>
          <TimetableReference context={c} course={c.teaching!.courses[0]} availability={teachingAvailability(c,c.teaching!.courses[0])} />
          <TeachingModule
            context={{ ...c, role: "viewer" }}
            onDirtyChange={onDirty}
          />
        </>
      )}
    </div>
  );
}

function AllocationPreview({initial}:{initial:TimetableDocument}){
  const [plan,editPlan]=useState(initial);
  const [dirty,setDirty]=useState(false);
  return <>
    <output aria-label="배당 저장 상태">{dirty?"입력 확인":plan.timetableConfig?.lessons.length+"건"}</output>
    <AllocationSheet userId="rehearsal" plan={plan} cfg={plan.timetableConfig} editPlan={editPlan} onDirty={setDirty}/>
  </>;
}
