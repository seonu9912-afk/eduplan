"use client";
import { confirmDialog } from "@/components/ui/feedback-dialog";
import { Disclosure } from "@/components/ui/disclosure";
import { canPlan } from "@/lib/planning-completion";
import { CalendarProposal, type CalendarSource } from "./calendar-proposal";
import { CalendarImpact, EventImpact } from "./calendar-impact";
import {
  Activity,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  useTransition,
  type ReactNode,
} from "react";
import { useRouter } from "next/navigation";
import { Field, Modal, Notice } from "@/components/common";
import { Drawer } from "@/components/ui/drawer";
import { useWorkToast } from "@/components/ui/work-toast";
import {
  annualSchema,
  academicDays,
  calculateAcademic,
  defaultAnnual,
  dayTypes,
  isTeachingDay,
  summarizeAcademicDays,
  type AnnualPlan,
} from "@/lib/academic";
import {
  calendarTabs,
  calendarDayRule,
  calendarChangeSchema,
  eventDraft,
  eventChange,
  eventAllocations,
  sortCalendarEvents,
  type CalendarChange,
  type CalendarEvent,
  type CalendarHistory,
  type CalendarState,
  type CalendarConflict,
  type EventDraft,
} from "@/lib/academic-calendar";
import {
  curriculumTargets,
} from "@/lib/academic-rebuild";
import { sameAnnualValue } from "@/lib/academic-revisions";
import { calendarPublicationInfo, formatCalendarModified } from "@/lib/school-publications";
import {
  publishedCalendarSource,
  loadCalendarState,
  saveCalendarChanges,
  confirmAcademicCalendar,
  previewHolidays,
  saveAnnual,
} from "@/app/actions";
import dynamic from "next/dynamic";
import { ContentSkeleton } from "@/components/ui/content-skeleton";
import type { Context } from "@/lib/models";
const AnnualAcademic = dynamic(
  () => import("./annual-academic").then((m) => m.AnnualAcademic),
  { loading: () => <ContentSkeleton label="연간 학사일정을 불러오는 중…" rows={4} /> },
);
const AcademicWorkbookPanel = dynamic(
  () =>
    import("./academic-workbook-panel").then((m) => m.AcademicWorkbookPanel),
  { loading: () => <ContentSkeleton label="학사 워크북을 불러오는 중…" rows={4} /> },
);
import { DateFields, EventFields } from "./academic-calendar-editors";
const EventExcelImport = dynamic(
  () => import("./event-excel-import").then((m) => m.EventExcelImport),
  { loading: () => <ContentSkeleton label="엑셀 가져오기를 불러오는 중…" rows={3} /> },
);
import { SemesterHours, PlanningChecks } from "./academic-review-panels";
import "./academic-calendar.css";
import "./schedule-surfaces.css";
import "./academic-review-layout.css";
import { Button } from "@/components/ui/button";
import { addDays, dateLabel, monthRange, moveMonth, weekRangeLabel } from "@/lib/domain";
import { ReaderPeriodDialog, ReaderPeriodNavigator, ReaderViewSegment, ReaderMoreMenu, ReaderYearPicker } from "./reader-controls";
import "./reader-controls.css";
import { scheduleDates, shiftScheduleDate, type CalendarPeriod } from "@/lib/schedule-dates";
import { CalendarRange, CalendarPlus, ChartNoAxesColumn, ListChecks, Download, Inbox, Plus, PanelLeft, Flag, Sun, Snowflake, GraduationCap } from "lucide-react";
import { WorkSidebarLayout } from "@/components/ui/work-sidebar";
import { MobileCalendarDates } from "./mobile-calendar-dates";
import type { ScheduleEntry } from "@/lib/school-schedule";
import { duplicateEventDraft, duplicateEventEnd } from "@/lib/schedule-duplicate";
import { AcademicInlineTable, type InlineDrafts } from "./academic-inline-table";
import { inlineAllocationCount } from "@/lib/academic-inline";
import { SummaryMetrics, StatusText, WorkspaceSidebar, WorkspaceSplit, SidebarSection, MiniBarChart } from "@/components/ui/workspace-content";
import { PageToolbar, ToolbarGroup, ToolbarIconGroup, ToolbarIconButton } from "@/components/ui/page-toolbar";
import { SearchField } from "@/components/ui/search-field";
import { basicScheduleValues, projectBasicSchedule, basicPreviewEdges, shortSchoolDate, parseSchoolDate, type BasicScheduleDraft, type BasicScheduleKey } from "@/lib/basic-school-schedule";
import { BasicDateRow, type BasicDatePicker } from "./basic-date-row";
import { RecurringActivityFields } from "./recurring-activity-fields";
import { recurringGroups, recurringOccurrences } from "@/lib/academic-recurring";
import { AnnualOperationsSidebar, periodInputs, parsePeriodInputs, type PeriodInputs } from "./annual-operations-sidebar";

type DayEdit = {
  kind: "day";
  date: string;
  before: AnnualPlan["days"][string] | null;
  value: AnnualPlan["days"][string];
  initial: AnnualPlan["days"][string];
};
type EventEdit = {
  kind: "event";
  value: EventDraft;
  initial: EventDraft;
  base: AnnualPlan;
};
type Edit = DayEdit | EventEdit;
import { calendarWeekRange } from "@/lib/schedule-dates";
const weekdays = ["일", "월", "화", "수", "목", "금", "토"];
const json = (value: unknown) => JSON.stringify(value, null, 2);

export const calendarActions = {
  loadCalendarState,
  saveCalendarChanges,
  confirmAcademicCalendar,
  previewHolidays,
};
export type CalendarActions = typeof calendarActions & {saveAnnual?: typeof saveAnnual};
export function AcademicCalendar({
  context,
  today,
  onDirtyChange,
  workspaceHidden = false,
  preview = false,
  actions = calendarActions,
  relatedTools,
}: {
  context: Context;
  today: string;
  onDirtyChange?: (value: boolean) => void;
  workspaceHidden?: boolean;
  preview?: boolean;
  actions?: CalendarActions;
  relatedTools?: ReactNode;
}) {
  const {
    loadCalendarState,
    saveCalendarChanges,
    confirmAcademicCalendar,
  } = actions;
  const router = useRouter();
  const [tab, setTab] = useState<(typeof calendarTabs)[number]>("연간 학사력");
  const [basicPanelOpen,setBasicPanelOpen]=useState(false);
  const [basicSaving,setBasicSaving]=useState(false);
  const [basicDraft,setBasicDraft]=useState<{yearId:string;version:number;values:BasicScheduleDraft;periods?:PeriodInputs;recurring?:AnnualPlan["recurring"]}|null>(null);
  const basicPicker=useRef<BasicDatePicker|null>(null);
  const [activityToolsOpen, setActivityToolsOpen] = useState(false);
  const [source,setSource]=useState<CalendarSource|null>(null);
  const [excelOpen,setExcelOpen]=useState(false);
  const [periodOpen,setPeriodOpen]=useState(false);
  const [local, setLocal] = useState<CalendarState | null>(null);
  const [history, setHistory] = useState<CalendarHistory[]>([]);
  const [edit, setEdit] = useState<Edit | null>(null);
  const [registrationMode,setRegistrationMode]=useState<"single"|"recurring">("single");
  const [recurringEditor,setRecurringEditor]=useState<string|null>(null);
  const [recurringOpen,setRecurringOpen]=useState(false);
  const [recurringVersion,setRecurringVersion]=useState(0);
  const [recurringDirty,setRecurringDirty]=useState(false);
  const [inlineDrafts,setInlineDrafts]=useState<InlineDrafts>({});
  const [inlineUndo,setInlineUndo]=useState<InlineDrafts[]>([]);
  const [inlineRedo,setInlineRedo]=useState<InlineDrafts[]>([]);
  const [inlineInputDirty,setInlineInputDirty]=useState(false);
  const [inlineReset,setInlineReset]=useState(0);
  const [inlineQuery,setInlineQuery]=useState("");
  const [inlineDepartment,setInlineDepartment]=useState("");
  const [calendarSplit,setCalendarSplit]=useState(35);
  const splitRef=useRef<HTMLDivElement>(null);
  const [pending, startTransition] = useTransition();
  const saving = useRef(false);
  const [message, setMessage] = useState({ text: "", error: false });
  const publishToast=useWorkToast();
  const reportSaved=(text:string)=>{if(publishToast){publishToast(text);setMessage({text:"",error:false});}else setMessage({text,error:false});};
  const [next, setNext] = useState<(() => void) | null>(null);
  const [conflict, setConflict] = useState<{
    changes: CalendarChange[];
    rows: CalendarConflict[];
  } | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [publishedYear,setPublishedYear]=useState<string|null>(null);
  const [copyDate, setCopyDate] = useState<string | null>(null);
  const [copyError, setCopyError] = useState("");
  const [historyOpen, setHistoryOpen] = useState(false);
  const [holidayPreview,setHolidayPreview]=useState<{before:AnnualPlan["holidays"];days:AnnualPlan["holidays"]}|null>(null);
  const [restore, setRestore] = useState<CalendarHistory | null>(null);
  const [tools, setTools] = useState(false);
  const [toolsDirty, setToolsDirty] = useState(false);
  const [toolsBusy, setToolsBusy] = useState(false);
  const [date, setDate] = useState(
    context.year &&
      today >= `${context.year.year}-03-01` &&
      today < `${context.year.year + 1}-03-01`
      ? today
      : `${context.year?.year ?? 2027}-03-01`,
  );
  const [mobileRange, setMobileRange] = useState<CalendarPeriod>("month");
  const [wideMobile, setWideMobile] = useState(false);
  const [month, setMonth] = useState(date.slice(0, 7));
  const [semester, setSemester] = useState(1);
  const useLocal =
    !!local && (local.annual?.version ?? 0) > (context.annual?.version ?? 0);
  const c = useMemo(
    () =>
      useLocal && local
        ? { ...context, annual: local.annual, events: local.events }
        : context,
    [context, local, useLocal],
  );
  const parsed = useMemo(
    () => annualSchema.safeParse(c.annual?.document ?? defaultAnnual()),
    [c.annual?.document],
  );
  const plan = parsed.success ? parsed.data : defaultAnnual();
  const year = c.year?.year ?? 2027;
  const report = useMemo(
    () => calculateAcademic(year, plan, c.grades, c.semesters, c.classes, true, undefined, "calendar"),
    [year, plan, c.grades, c.semesters, c.classes],
  );
  const basicDirty=!!basicDraft&&(Object.keys(basicDraft.values).length>0||!!basicDraft.periods||!!basicDraft.recurring);
  const basicStale=basicDirty&&(basicDraft!.yearId!==c.year?.id||basicDraft!.version!==(c.annual?.version??0));
  const dateProjection=useMemo(()=>projectBasicSchedule(plan,year,basicDirty&&!basicStale?basicDraft!.values:{}),[plan,year,basicDraft,basicDirty,basicStale]);
  const operationInputs=basicDraft?.periods??periodInputs(plan.timetable,c.grades);
  const operationDirty=!!basicDraft?.periods||!!basicDraft?.recurring;
  const operationsProjection=useMemo(()=>{
    try{
      const timetable=basicDraft?.periods&&!basicStale?parsePeriodInputs(basicDraft.periods,plan.timetable,c.grades):plan.timetable;
      const recurring=basicDraft?.recurring&&!basicStale?basicDraft.recurring:plan.recurring;
      return {plan:annualSchema.parse({...dateProjection.plan,timetable,recurring}),error:""};
    }catch(error){return {plan:dateProjection.plan,error:(error as Error).message};}
  },[basicDraft,basicStale,plan,c.grades,dateProjection.plan]);
  const basicProjection=useMemo(()=>({...dateProjection,plan:operationsProjection.plan}),[dateProjection,operationsProjection.plan]);
  const basicInvalid=Object.keys(basicProjection.errors).length>0||!!operationsProjection.error;
  const previewActive=basicDirty&&Object.keys(basicDraft!.values).length>0&&!basicStale&&!basicInvalid;
  const previewDays=useMemo(()=>previewActive?academicDays(year,basicProjection.plan,c.semesters):report.days,[previewActive,year,basicProjection.plan,c.semesters,report.days]);
  const previewRanges=previewActive?basicProjection.ranges:[];
  const inlineReview=useMemo(()=>{
    const drafts=Object.values(inlineDrafts);
    if(!drafts.length)return {warnings:[] as string[],error:""};
    try{
      const ids=new Set(drafts.map(x=>x.draft.event.id));
      let id=0;
      const projected={...plan,allocations:[...plan.allocations.filter(a=>!a.eventId||!ids.has(a.eventId)),...drafts.flatMap(x=>eventAllocations(x.draft,c,()=>`preview-${++id}`))]};
      const result=calculateAcademic(year,projected,c.grades,c.semesters,c.classes,false,undefined,"calendar");
      const existing=new Set(report.warnings);
      return {warnings:[...new Set(result.warnings.filter(w=>!existing.has(w)))],error:""};
    }catch(error){return {warnings:[] as string[],error:(error as Error).message};}
  },[inlineDrafts,plan,c,year,report.warnings]);
  const recurringDrafts=useMemo(()=>recurringOccurrences(plan,report.days,c),[plan,report.days,c]);
  const recurringSeries=recurringGroups(plan.recurring);
  const displayedEvents=useMemo(()=>[
    ...c.events.filter(e=>!inlineDrafts[e.id]),
    ...Object.values(inlineDrafts).map(x=>({...x.draft.event,resources:x.draft.event.resources??[]} as CalendarEvent)),
    ...Object.values(recurringDrafts).map(x=>({...x.draft.event,resources:x.draft.event.resources??[]} as CalendarEvent)),
  ],[c.events,inlineDrafts,recurringDrafts]);
  const calendarSpanDays = useMemo(() => {
    const entries = (tab==="교육활동 편성"?displayedEvents:[]).filter(e=>e.title.trim()).map((e):ScheduleEntry=>({
      id:"event:"+e.id,date:e.start_date,end:e.end_date,title:(recurringDrafts[e.id]?"↻ ":"")+e.title.trim(),tone:"event",department:e.department.split(",")[0].trim(),
    }));
    return new Map(report.days.map(day=>{
      const items:ScheduleEntry[]=entries.filter(e=>e.date<=day.date&&e.end>=day.date);
      if(["holiday","vacation","discretionary"].includes(day.type)){
        const title=day.name||dayTypes[day.type];
        const vacation=day.type==="vacation"?plan.vacations.find(v=>v.start<=day.date&&v.end>=day.date&&v.name===day.name):undefined;
        items.unshift({id:vacation?"vacation:"+vacation.start+":"+vacation.end+":"+vacation.name:"day:"+day.date+":"+day.type,date:vacation?.start??day.date,end:vacation?.end??day.date,title,tone:"break"});
      }
      if(day.type==="swap")items.unshift({id:"swap:"+day.date,date:day.date,end:day.date,title:tab==="연간 학사력"?`${weekdays[day.weekday]}요일 적용`:day.name||"요일 교체",tone:"event"});
      return [day.date,{entries:items}] as const;
    }));
  },[report.days,displayedEvents,plan.vacations,tab,recurringDrafts]);
  const days = new Map(report.days.map((d) => [d.date, d]));
  const months = [...new Set(report.days.map((d) => d.date.slice(0, 7)))];
  const counts = summarizeAcademicDays(report.days, plan);
  const annualCounts = previewActive?summarizeAcademicDays(previewDays,basicProjection.plan):counts;
  const annualPlan = previewActive?basicProjection.plan:plan;
  const annualSummer = annualPlan.vacations.some(v=>/여름|하계/.test(v.name))||Object.values(annualPlan.days).some(d=>d.type==="vacation"&&d.enabled&&/여름|하계/.test(d.name));
  const targets = curriculumTargets(year, c);
  const admin = canPlan(c, "calendar") && !preview;
  const publication=calendarPublicationInfo(c.schoolPublications);
  const published=publication.published||publishedYear===c.year?.id;
  const lastModified=formatCalendarModified(published&&!useLocal?publication.lastModified??c.annual?.updated_at:c.annual?.updated_at??publication.lastModified);
  const summer =
    plan.vacations.some((v) => /여름|하계/.test(v.name)) ||
    Object.values(plan.days).some(
      (d) => d.type === "vacation" && d.enabled && /여름|하계/.test(d.name),
    );
  const otherDirty =
    toolsDirty || inlineInputDirty || Object.keys(inlineDrafts).length>0 ||
    (!!edit &&
      !sameAnnualValue(edit.value, edit.initial));
  const dirty=otherDirty||basicDirty;
  const editable = admin && parsed.success;

  useEffect(() => {
    // Recurring edits use their own save path, but must also guard workspace navigation.
    onDirtyChange?.(dirty || recurringDirty || basicSaving);
  }, [dirty, recurringDirty, basicSaving, onDirtyChange]);
  const revision = context.events.map((e) => `${e.id}:${e.version}`).join(",");
  useEffect(() => {
    if (preview || !context.year) return;
    let active = true;
    startTransition(async () => {
      const result = await loadCalendarState(
        context.workspace.id,
        context.year!.id,
      );
      if (!active) return;
      if (result.ok) {
        setHistory(result.data.history);
        setLocal(result.data);
      } else
        setMessage({
          text: `저장 이력을 불러오지 못했습니다. ${result.error}`,
          error: true,
        });
    });
    return () => {
      active = false;
    };
  }, [
    context.workspace.id,
    context.year,
    context.annual?.version,
    revision,
    preview,
    loadCalendarState,
  ]);

  function updateInline(batch:EventDraft[]) {
    setInlineRedo([]);
    setInlineUndo(old=>[...old.slice(-29),inlineDrafts]);
    setInlineDrafts(old=>{
      const next={...old};
      for(const draft of batch)next[draft.event.id]={draft,base:old[draft.event.id]?.base??plan};
      return next;
    });
  }
  function discardInlineRow(id:string){
    setInlineRedo([]);
    setInlineUndo(old=>[...old.slice(-29),inlineDrafts]);
    setInlineDrafts(old=>Object.fromEntries(Object.entries(old).filter(([key])=>key!==id)));
  }
  function discardInline(){
    setInlineDrafts({});setInlineUndo([]);setInlineRedo([]);setInlineInputDirty(false);setInlineReset(x=>x+1);
  }
  function undoInline(){
    if(!inlineUndo.length||pending)return;
    setInlineRedo(old=>[...old.slice(-29),inlineDrafts]);
    setInlineDrafts(inlineUndo.at(-1)!);setInlineUndo(old=>old.slice(0,-1));
  }
  function redoInline(){
    if(!inlineRedo.length||pending)return;
    setInlineUndo(old=>[...old.slice(-29),inlineDrafts]);
    setInlineDrafts(inlineRedo.at(-1)!);setInlineRedo(old=>old.slice(0,-1));
  }
  function move(action: () => void) {
    if (saving.current) return;
    if (dirty) setNext(() => action);
    else action();
  }
  function openDate(value: string, suggestedName?: string) {
    move(() => {
      setDate(value);
      setMonth(value.slice(0, 7));
      const rule = calendarDayRule(value, plan, c);
      setEdit({
        kind: "day",
        date: value,
        value: suggestedName && !rule.name && rule.type === "instructional" ? {...rule,name:suggestedName} : rule,
        initial: structuredClone(rule),
        before: plan.days[value] ?? null,
      });
    });
  }
  function openEvent(
    event?: CalendarEvent,
    selectedDate = event?.start_date ?? date,
  ) {
    move(() => {
      setTab("교육활동 편성");
      setRegistrationMode("single");setRecurringOpen(false);setRecurringEditor(null);setRecurringDirty(false);setRecurringVersion(c.annual?.version??0);
      try {
        const value = eventDraft(
          event ?? {
            id: crypto.randomUUID(),
            workspace_id: c.workspace.id,
            school_id: null,
            academic_year_id: c.year!.id,
            title: "",
            start_date: selectedDate,
            end_date: selectedDate,
            event_type: "school",
            target_grades: [...c.grades],
            department: "",
            description: "",
            activity_area: "없음",
            version: 0,
            created_by: c.userId,
            updated_at: "",
            target_class_ids: [],
          },
          plan,
        );
        if (!value.event.target_grades.length)
          value.event.target_grades = [...c.grades];
        setDate(selectedDate);
        setMonth(selectedDate.slice(0,7));
        setTab("교육활동 편성");
        setEdit({
          kind: "event",
          value,
          initial: structuredClone(value),
          base: structuredClone(plan),
        });
      } catch (error) {
        setMessage({ text: (error as Error).message, error: true });
      }
    });
  }
  function openRecurring(key:string){
    move(()=>{setEdit(null);setRegistrationMode("recurring");setRecurringEditor(key);setRecurringOpen(true);setRecurringDirty(false);setRecurringVersion(c.annual?.version??0);});
  }
  async function closeRegistration(){
    if(registrationMode==="recurring"){if(recurringDirty&&!(await confirmDialog("저장하지 않은 정기 활동 변경을 취소할까요?")))return;setRecurringDirty(false);setRecurringOpen(false);setEdit(null);setRecurringEditor(null);setRegistrationMode("single");}
    else move(()=>setEdit(null));
  }
  function changesFor(current: Edit): CalendarChange[] {
    if (current.kind === "day")
      return [
        {
          kind: "day",
          date: current.date,
          before: current.before,
          value: current.value,
        },
      ];
    return [eventChange(current.value, c, current.base)];
  }
  async function commit(
    changes: CalendarChange[],
    operation = "수정",
  ): Promise<boolean> {
    if (saving.current || !editable || !c.year) return false;
    if (!changes.length) {
      setMessage({ text: "적용할 날짜를 선택해 주세요.", error: true });
      return false;
    }
    for (const change of changes) {
      const valid = calendarChangeSchema.safeParse(change);
      if (!valid.success) {
        setMessage({ text: valid.error.issues[0].message, error: true });
        return false;
      }
    }
    saving.current = true;
    setMessage({ text: "", error: false });
    try {
      const result = await saveCalendarChanges({
        workspaceId: c.workspace.id,
        yearId: c.year.id,
        changes,
        operation,
      });
      if (!result.ok) {
        setMessage({ text: result.error, error: true });
        return false;
      }
      if (result.data.state) {
        setLocal(result.data.state);
        setHistory(result.data.state.history);
      }
      if (!result.data.ok) {
        setConflict({ changes, rows: result.data.conflicts ?? [] });
        return false;
      }
      setConflict(null);
      if(changes.some(change=>change.kind==="event"&&inlineDrafts[change.id])){
        const ids=new Set(changes.filter(change=>change.kind==="event").map(change=>change.id));
        setInlineDrafts(old=>Object.fromEntries(Object.entries(old).filter(([id])=>!ids.has(id))));
        setInlineUndo([]);setInlineRedo([]);
      }
      reportSaved("서버에 저장했습니다.");
      const latest = result.data.state;
      setEdit((old) => {
        if (!old) return null;
        if (old.kind === "day")
          return {
            ...old,
            before: old.value,
            initial: structuredClone(old.value),
          };
        if (old.kind === "event" && latest?.annual) {
          const savedEvent = latest.events.find(
            (e) => e.id === old.value.event.id,
          );
          if (!savedEvent) return null;
          const savedPlan = annualSchema.parse(latest.annual.document),
            value = eventDraft(savedEvent, savedPlan);
          return {
            kind: "event",
            value,
            initial: structuredClone(value),
            base: savedPlan,
          };
        }
        return null;
      });
      router.refresh();
      return true;
    } catch (error) {
      setMessage({
        text: `저장하지 못했습니다. 입력 내용을 유지합니다. ${(error as Error).message}`,
        error: true,
      });
      return false;
    } finally {
      saving.current = false;
    }
  }
  const basicSaveAction=actions.saveAnnual??(actions===calendarActions?saveAnnual:undefined);
  async function saveBasic():Promise<boolean>{
    if(!basicDirty)return true;
    if(!editable||!c.year||!basicSaveAction||otherDirty||saving.current||basicStale||basicInvalid)return false;
    const yearId=c.year.id,workspaceId=c.workspace.id,version=basicDraft!.version,nextPlan=basicProjection.plan;
    saving.current=true;setBasicSaving(true);setMessage({text:"",error:false});basicPicker.current=null;
    try{
      if(!sameAnnualValue(nextPlan,plan)){
        const result=await basicSaveAction({workspaceId,yearId,version,document:nextPlan});
        if(!result.ok){setMessage({text:result.error,error:true});return false;}
        if(c.annual)setLocal({annual:{...c.annual,version:result.data,document:nextPlan},events:c.events,history});
        try{
          const refreshed=await loadCalendarState(workspaceId,yearId);
          if(refreshed.ok&&(refreshed.data.annual?.version??0)>=result.data){setLocal(refreshed.data);setHistory(refreshed.data.history);}
        }catch{/* successful server save is not undone by a failed refresh */}
      }
      setBasicDraft(null);reportSaved(operationDirty?"기본 운영 설정을 저장했습니다.":"기본 학사일정을 저장했습니다.");router.refresh();return true;
    }catch(error){setMessage({text:(error as Error).message,error:true});return false;}
    finally{saving.current=false;setBasicSaving(false);}
  }
  async function saveEdit() {
    if(basicDirty)return await saveBasic();
    if(inlineInputDirty){setMessage({text:"편집 중인 셀의 입력을 먼저 확정해 주세요.",error:true});return false;}
    if(Object.keys(inlineDrafts).length){
      try{
        const changes=Object.values(inlineDrafts).map(({draft,base})=>eventChange(draft,c,base));
        if(changes.length>366)throw Error("한 번에 366개 행사까지 저장할 수 있습니다.");
        if(inlineAllocationCount(plan,changes.filter(change=>change.kind==="event"))>1500)throw Error("연간 교시 배정 최대 1,500행을 초과합니다.");
        return await commit(changes,"교육활동 편성표 일괄 저장");
      }catch(error){setMessage({text:(error as Error).message,error:true});return false;}
    }
    if (!edit) return true;
    try {
      return await commit(changesFor(edit));
    } catch (error) {
      setMessage({ text: (error as Error).message, error: true });
      return false;
    }
  }
  function retryChanges() {
    if (!conflict) return;
    const changes = conflict.changes.map((change) => {
      const key =
        change.kind === "day"
          ? `day:${change.date}`
          : change.kind === "event"
            ? `event:${change.id}`
            : "holidays";
      const row = conflict.rows.find((r) => r.key === key);
      if (!row) return change;
      if (change.kind === "event") {
        const saved = row.saved as {
          event: CalendarEvent | null;
          allocations: AnnualPlan["allocations"];
        };
        return {
          ...change,
          version: saved.event?.version ?? 0,
          beforeAllocations: saved.allocations,
        };
      }
      return { ...change, before: row.saved } as CalendarChange;
    });
    startTransition(async () => {
      await commit(changes, "충돌 확인 후 저장");
    });
  }
  function restoreChange(row: CalendarHistory): CalendarChange {
    if (row.item_key.startsWith("day:")) {
      const d = row.item_key.slice(4);
      return {
        kind: "day",
        date: d,
        before: plan.days[d] ?? null,
        value: row.before_value as DayEdit["before"],
      };
    }
    if (row.item_key === "holidays")
      return {
        kind: "holidays",
        before: plan.holidays,
        value: row.before_value as AnnualPlan["holidays"],
      };
    const id = row.item_key.slice(6),
      saved = c.events.find((e) => e.id === id);
    const before = row.before_value as {
      event: CalendarEvent | null;
      allocations: AnnualPlan["allocations"];
    };
    return calendarChangeSchema.parse({
      kind: "event",
      id,
      version: saved?.version ?? 0,
      value: before.event
        ? {
            ...before.event,
            target_class_ids: before.event.target_class_ids ?? [],
          }
        : null,
      beforeAllocations: plan.allocations.filter((a) => a.eventId === id),
      allocations: before.allocations,
    });
  }
  if (!c.year)
    return (
      <div className="ar">
        <h1>학사일정</h1>
        <p className="ar-callout">
          학교 설정에서 학년도를 생성하면 연간 학사력을 바로 편성할 수 있습니다.
        </p>
      </div>
    );
  const monthly = sortCalendarEvents(
    displayedEvents.filter(
      (e) => inlineDrafts[e.id] ||
        (e.start_date.slice(0, 7) <= month && e.end_date.slice(0, 7) >= month),
    ),
  );
  const firstDate = `${year}-03-01`;
  const lastDate = addDays(`${year + 1}-03-01`, -1);
  const mobilePeriod = mobileRange === "week" ? calendarWeekRange(date) : monthRange(date.slice(0, 7));
  const selectMobileDate = (day: string) => {
    if(tab==="연간 학사력"){setDate(day);setMonth(day.slice(0,7));return;}
    move(()=>{setDate(day);setMonth(day.slice(0,7));});
  };
  const navigateMobile = (step: number) => {
    if (step < 0 ? mobilePeriod.start <= firstDate : mobilePeriod.end >= lastDate) return;
    const day = shiftScheduleDate(date, mobileRange, step);
    selectMobileDate(day < firstDate ? firstDate : day > lastDate ? lastDate : day);
  };

  const selectEventMonth=(value:string)=>move(()=>{if(value<firstDate||value>lastDate)return;setDate(value);setMonth(value.slice(0,7));setEdit(null);});
  const navigateEventMonth=(step:number)=>{const next=moveMonth(month,step);if(months.includes(next))selectEventMonth(next+"-01");};
  const eventEditorBody = edit?.kind==="event" ? <>
          <EventFields
            key={edit.value.event.id}
            value={edit.value}
            onChange={(value) => setEdit({ ...edit, value })}
            context={c}
            plan={plan}
            disabled={!editable || pending}
          />
          <EventImpact context={c} before={plan} draft={edit.value} />
          {editable && (
            <div className="ar-tools ar-event-savebar">
              <button
                className="ar-primary"
                disabled={pending}
                onClick={() =>
                  startTransition(async () => {
                    if(await saveEdit()) setEdit(null);
                  })
                }
              >
                {pending ? "저장 중…" : "행사·교시 편성 저장"}
              </button>
              {!!edit.value.event.version && <button type="button" disabled={pending || dirty} onClick={() => {
                setCopyError("");
                const next = addDays(edit.value.event.start_date, 1);
                const end = duplicateEventEnd(edit.value, next);
                setCopyDate(end < `${year+1}-03-01` ? next : edit.value.event.start_date);
              }}>행사 복제</button>}
              {!!edit.value.event.version && (
                <button
                  onClick={() =>
                    setRestore({
                      id: -1,
                      item_key: "delete",
                      before_value: null,
                      after_value: null,
                      actor_id: "",
                      created_at: "",
                      operation: "행사 삭제",
                    })
                  }
                >
                  행사 삭제
                </button>
              )}
            </div>
          )}

          {message.error&&message.text&&<p role="alert" className="ar-event-dialog-error">{message.text}</p>}
  </> : null;
  const yearSelect = <ReaderYearPicker label="학사일정 학년도" value={year} years={c.years.map(y=>y.year)} disabled={pending||preview||actions!==calendarActions} onChange={selected=>{if(c.years.some(y=>y.year===selected))move(()=>router.push(`/app/${c.workspace.id}/calendar?year=${selected}&view=manage`));}}/>;
  const teachingDays = previewDays.filter(isTeachingDay);
  const weekdayCounts = [1,2,3,4,5,6,0].filter(w=>w>=1&&w<=5||teachingDays.some(d=>d.weekday===w)).map(weekday=>({
    weekday,
    first:teachingDays.filter(d=>d.weekday===weekday&&d.semester===1).length,
    second:teachingDays.filter(d=>d.weekday===weekday&&d.semester===2).length,
  }));
  const basicValues=basicScheduleValues(plan,c.events,year);
  async function saveRecurring(rows:AnnualPlan["recurring"]):Promise<boolean>{
    if(!editable||!c.year||!basicSaveAction||saving.current||otherDirty||basicDirty)return false;
    if(recurringVersion!==(c.annual?.version??0)){setMessage({text:"다른 곳에서 학사일정이 수정되었습니다. 창을 닫고 다시 편성해 주세요.",error:true});return false;}
    const yearId=c.year.id,workspaceId=c.workspace.id,version=recurringVersion;
    saving.current=true;setBasicSaving(true);setMessage({text:"",error:false});
    try{
      const previous=new Set(recurringSeries.find(g=>g.key===recurringEditor)?.rules.map(r=>r.id)??[]);
      const document=annualSchema.parse({...plan,recurring:[...plan.recurring.filter(r=>!previous.has(r.id)),...rows]});
      const result=await basicSaveAction({workspaceId,yearId,version,document});
      if(!result.ok){setMessage({text:result.error,error:true});return false;}
      if(c.annual)setLocal({annual:{...c.annual,version:result.data,document},events:c.events,history});
      try{const refreshed=await loadCalendarState(workspaceId,yearId);if(refreshed.ok&&(refreshed.data.annual?.version??0)>=result.data){setLocal(refreshed.data);setHistory(refreshed.data.history);}}catch{/* preserve successful save */}
      setEdit(null);setRecurringOpen(false);setRecurringEditor(null);setRegistrationMode("single");setRecurringDirty(false);reportSaved("정기 활동을 저장했습니다.");router.refresh();return true;
    }catch(error){setMessage({text:(error as Error).message,error:true});return false;}
    finally{saving.current=false;setBasicSaving(false);}
  }
  function changeBasic(field:BasicScheduleKey,values:string[]){
    if(!editable||!c.year||!basicSaveAction||otherDirty||saving.current)return;
    const saved=basicValues[field].map(shortSchoolDate);
    const normalized=values.map(v=>shortSchoolDate(parseSchoolDate(v,year)??""));
    const same=values.every((v,i)=>!v.trim()?!saved[i]:!!normalized[i]&&normalized[i]===saved[i]);
    setBasicDraft(old=>{
      const next={...(old?.values??{})};
      if(same)delete next[field];else next[field]=values;
      return Object.keys(next).length||old?.periods||old?.recurring?{...old,yearId:old?.yearId??c.year!.id,version:old?.version??c.annual?.version??0,values:next}:null;
    });
  }
  function changeOperations(change:{periods?:PeriodInputs;recurring?:AnnualPlan["recurring"]}){
    if(!editable||!c.year||!basicSaveAction||otherDirty||saving.current||basicStale)return;
    setBasicDraft(old=>{
      const next={yearId:old?.yearId??c.year!.id,version:old?.version??c.annual?.version??0,values:old?.values??{},periods:old?.periods,recurring:old?.recurring,...change};
      if(next.periods&&sameAnnualValue(next.periods,periodInputs(plan.timetable,c.grades)))delete next.periods;
      if(next.recurring&&sameAnnualValue(next.recurring,plan.recurring))delete next.recurring;
      return Object.keys(next.values).length||next.periods||next.recurring?next:null;
    });
  }
  function discardBasic(){basicPicker.current=null;setBasicDraft(null);}
  const selectAnnualCell=(day:string)=>{
    if(basicPicker.current){basicPicker.current(day);setDate(day);setMonth(day.slice(0,7));}
    else openDate(day);
  };
  const maxWeekday=Math.max(1,...weekdayCounts.flatMap(row=>[row.first,row.second]));
  const basicSchedule = <WorkspaceSidebar id="annual-basic-schedule" data-variant="panel" className="no-print" aria-label="기본 학사일정 및 수업일수">
    <SidebarSection title="기본 학사일정" detail={basicSaving?"저장 중…":basicDraft&&Object.keys(basicDraft.values).length?"저장 전":undefined}>
      {([{field:"start",label:"시업식/입학식",Icon:Flag},{field:"summer",label:"여름방학",Icon:Sun},{field:"winter",label:"겨울방학",Icon:Snowflake},{field:"end",label:"종업식/졸업식",Icon:GraduationCap}] as const).map(({field,label,Icon})=><BasicDateRow key={year+field} field={field} label={label} icon={<Icon aria-hidden="true"/>} value={basicDraft?.values[field]??basicValues[field].map(shortSchoolDate)} savedValue={basicValues[field].map(shortSchoolDate)} year={year} disabled={!editable||!basicSaveAction||pending||basicSaving||otherDirty||basicStale} error={basicProjection.errors[field]} onPickerChange={picker=>{basicPicker.current=picker;}} onChange={changeBasic}/>)}
      {!!basicDraft&&Object.keys(basicDraft.values).length>0&&<>
        {basicStale&&<div role="alert" className="ep-sidebar-field-error">다른 곳에서 학사일정이 수정되었습니다. 취소 후 최신 일정에서 다시 편성해 주세요.</div>}
        {Object.keys(basicProjection.errors).length>0&&<div className="ep-sidebar-field-error">날짜를 확인해 주세요. 수업일수는 저장본 기준입니다.</div>}
        {!operationDirty&&<div className="ep-sidebar-actions"><Button variant="ghost" size="sm" disabled={basicSaving} onClick={discardBasic}>취소</Button><Button size="sm" disabled={basicSaving||basicInvalid||basicStale} onClick={()=>void saveBasic()}>{basicSaving?"저장 중…":"저장"}</Button></div>}
      </>}
    </SidebarSection>
    <SidebarSection title="요일별 수업일수" detail="단위: 일">
      <MiniBarChart label="1학기" total={annualCounts.semesters[0]+"일"+(!annualSummer?" (잠정)":"")} items={weekdayCounts.map(row=>({label:weekdays[row.weekday],value:row.first}))} max={maxWeekday}/>
      <MiniBarChart label="2학기" total={annualSummer?annualCounts.semesters[1]+"일":"미확정"} items={weekdayCounts.map(row=>({label:weekdays[row.weekday],value:row.second}))} max={maxWeekday}/>
    </SidebarSection>
    <SidebarSection title="월별 수업일수" detail="단위: 일">
      <SummaryMetrics label="월별 수업일수" layout="tiles" columns={4} items={annualCounts.months.map(item=>({label:Number(item.month.slice(5))+"월",value:item.days,muted:item.days===0}))}/>
    </SidebarSection>
    <AnnualOperationsSidebar showRecurring={false} key={year} grades={c.grades} year={year} inputs={operationInputs} recurring={basicDraft?.recurring??plan.recurring} disabled={!editable||!basicSaveAction||pending||basicSaving||otherDirty||basicStale} onPeriods={periods=>changeOperations({periods})} onRecurring={recurring=>changeOperations({recurring})} dirty={operationDirty} saving={basicSaving} invalid={basicInvalid||basicStale} onSave={()=>void saveBasic()} onCancel={discardBasic}/>
    {operationDirty&&basicStale&&<p role="alert" className="ep-sidebar-field-error">다른 곳에서 학사일정이 수정되었습니다. 취소 후 다시 편성해 주세요.</p>}
    {operationsProjection.error&&<p role="alert" className="ep-sidebar-field-error">{operationsProjection.error}</p>}
  </WorkspaceSidebar>;
  const yearStatus = !admin?<StatusText tone="neutral">조회 전용</StatusText>:null;
  const publishAction=admin&&!published?<Button disabled={!c.annual||pending||dirty||!parsed.success} onClick={()=>setConfirmOpen(true)}>공개</Button>:null;
  const historyAction=(close:()=>void)=><Button variant="ghost" onClick={()=>{close();move(()=>{setEdit(null);setHistoryOpen(true);});}}>수정 이력</Button>;
  const dataAction=(close:()=>void)=><Button variant="ghost" disabled={actions!==calendarActions||pending} onClick={()=>{close();move(()=>{setEdit(null);setTools(true);});}}>자료 백업·가져오기</Button>;
  const holidayAction=(close:()=>void)=><Button variant="ghost" disabled={!editable||pending||dirty} onClick={()=>{close();startTransition(async()=>{try{const result=await actions.previewHolidays(c.workspace.id,year);if(!result.ok){setMessage({text:result.error,error:true});return;}if(!result.data.ok){setMessage({text:"공휴일 조회에 실패했습니다. 기존 일정은 유지됩니다.",error:true});return;}setHolidayPreview({before:plan.holidays,days:result.data.days});}catch(error){setMessage({text:(error as Error).message,error:true});}});}}>공휴일 불러오기</Button>;
  const propose=(close:()=>void)=><Button variant="ghost" disabled={!editable||pending||dirty||published}
    onClick={()=>{close();startTransition(async()=>{
      if(c.events.length||plan.vacations.length||Object.keys(plan.days).length){
        setMessage({text:"이미 작성된 일정이 있습니다. 기존 초안을 유지합니다.",error:true});return;
      }
      try {
        const previous=await publishedCalendarSource(c.workspace.id,year-1);
        if(previous.ok)setSource(previous.data);else setMessage({error:true,text:previous.error});
      }catch{setMessage({error:true,text:"전년도 공개 자료를 불러오지 못했습니다."});}
    });}}>전년도 자동 편성</Button>;
  const calendarView = (
    <div className={`ar schedule-surface schedule-management${tab === "교육활동 편성" ? " ar-event-workspace" : tab === "연간 학사력" ? " ar-annual-workspace" : ""}`}>
      <h1 className="print-only">{year}학년도 학사일정</h1>
      <WorkSidebarLayout
        title="학사일정 편성"
        navLabel="학사일정 편성 단계"
        numbered
        mainClassName="ar-stage-main"
        items={calendarTabs.map((id, index) => ({
          id,
          label: id,
          icon: [CalendarRange, CalendarPlus, ChartNoAxesColumn, ListChecks, Download][index],
        }))}
        value={tab}
        onChange={(id) =>
          move(() => {
            setTab(id);
            setEdit(null);
            setPeriodOpen(false);
            setActivityToolsOpen(false);
            setExcelOpen(false);
            setRecurringOpen(false);
            setRegistrationMode("single");
          })
        }
      >
      <h1 className="sr-only">{year}학년도 학사일정 편성</h1>
      <Notice message={message.text} error={message.error} />
      {!parsed.success && (
        <p role="alert" className="ar-callout">
          기존 자료 형식을 확인해야 합니다. 원본을 보존하고 편집을 중지했습니다.
          자료 백업·가져오기에서 백업을 확인하세요.
        </p>
      )}
      {tab === "연간 학사력" && (
        <>
          <PageToolbar className="ar-annual-combined-toolbar" slots={{
            period:<ToolbarGroup className="ar-toolbar-context">{yearSelect}{yearStatus}</ToolbarGroup>,
            summary:<SummaryMetrics className="ar-toolbar-summary" label="수업일수 요약" layout="inline" items={[{label:"연간 수업일수",emphasis:true,value:<>{annualCounts.total}<small>일</small></>},{label:"1학기"+(!annualSummer?" (잠정)":""),value:<>{annualCounts.semesters[0]}<small>일</small></>},{label:"2학기",value:annualSummer?<>{annualCounts.semesters[1]}<small>일</small></>:"미확정"}]}/>,
            icons:<ToolbarIconGroup aria-label="연간 학사력 도구" className="ep-toolbar-mobile-only"><ToolbarIconButton className="ep-workspace-mobile-toggle" aria-label="기본 학사일정" aria-controls="annual-basic-schedule" aria-expanded={basicPanelOpen} onClick={()=>{basicPicker.current=null;setBasicPanelOpen(v=>!v);}}><PanelLeft/></ToolbarIconButton></ToolbarIconGroup>,
            actions:publishAction,
            more:admin&&<ReaderMoreMenu label="연간 학사력 더보기">{close=><>{holidayAction(close)}{propose(close)}{dataAction(close)}{historyAction(close)}</>}</ReaderMoreMenu>,
          }}/>
          <WorkspaceSplit className="ar-annual-workbench" sidebar={basicSchedule} mobileOpen={basicPanelOpen} sidebarWidth="clamp(244px, 24%, 284px)">
            <section className="ar-annual-main" aria-label="연간 학사력" data-preview-active={previewActive?"true":undefined}>
          <div className="ar-annual-legend ar-desktop-legend" aria-label="학사일 범례">
            <span className="ar-legend ar-day-weekend">주말</span>
            <span className="ar-legend ar-day-holiday">공휴일</span>
            <span className="ar-legend ar-day-vacation">방학</span>
            <span className="ar-legend ar-day-closed">휴업일</span>
            <span className="ar-legend ar-day-swap">요일교체</span>
            {previewActive&&<span className="ar-legend ar-preview-legend">저장 예정</span>}
            {previewRanges.some(r=>r.removed)&&<span className="ar-legend ar-preview-remove-legend">삭제 예정</span>}
          </div>
          {!annualSummer && (
            <p className="ar-callout">
              여름방학이 미설정되어 학기별 수업일수는 잠정값입니다. 여름방학
              이후 첫 수업일로 2학기 시작일을 계산합니다.
            </p>
          )}
          <div className="mobile-only no-print">
            <div className="mobile-calendar-management">
              <div className="reader-surface ar-period-controls"><ReaderPeriodNavigator title={mobileRange==="week"?weekRangeLabel(mobilePeriod.start, mobilePeriod.end):`${date.slice(0,4)}년 ${Number(date.slice(5,7))}월`} previous={mobilePeriod.start>firstDate?()=>navigateMobile(-1):undefined} next={mobilePeriod.end<lastDate?()=>navigateMobile(1):undefined} today={()=>selectMobileDate(today)} todayDisabled={today<firstDate||today>lastDate} onTitleClick={()=>setPeriodOpen(true)}/></div>
              <ReaderViewSegment variant="page" className="ar-mobile-range" label="학사력 보기" options={[{value:"month",label:"월간"},{value:"week",label:"주간"}] as const} value={mobileRange} onChange={setMobileRange}/>
              <MobileCalendarDates date={date} today={today} start={firstDate} end={lastDate} period={mobileRange}
                compactRows spanDays={calendarSpanDays} dayKind={day=>days.get(day)?.type}
                items={day=>calendarSpanDays.get(day)?.entries??[]}
                previewRange={day=>basicPreviewEdges(day,previewRanges,"week")} onSelect={day=>{if(basicPicker.current)selectAnnualCell(day);else {setDate(day);setMonth(day.slice(0,7));}}} onDatePointerDown={event=>{if(basicPicker.current)event.preventDefault();}} onNavigate={navigateMobile} />
              <div className="ar-annual-legend ar-mobile-legend" aria-label="학사일 범례">
            <span className="ar-legend ar-day-weekend">주말</span>
            <span className="ar-legend ar-day-holiday">공휴일</span>
            <span className="ar-legend ar-day-vacation">방학</span>
            <span className="ar-legend ar-day-closed">휴업일</span>
            <span className="ar-legend ar-day-swap">요일교체</span>
            {previewActive&&<span className="ar-legend ar-preview-legend">저장 예정</span>}
            {previewRanges.some(r=>r.removed)&&<span className="ar-legend ar-preview-remove-legend">삭제 예정</span>}
          </div>
              <div className="mobile-card-list">
                {(mobileRange === "month" ? [date] : scheduleDates(date, "week")).map((day) => {
                  const d = days.get(day);
                  if (!d) return null;
                  return <article className="mobile-edit-card" key={d.date} data-selected={d.date === date ? "" : undefined}>
                    <h3>{dateLabel(d.date)} {weekdays[new Date(d.date + "T00:00:00Z").getUTCDay()]}요일</h3>
                    <p>
                      {dayTypes[d.type]}
                      {d.name && ` · ${d.name}`}
                      {d.type === "swap" && ` · ${weekdays[d.weekday]}요일 시간표 적용`}
                      {!d.enabled && " · 수업 없음"}
                    </p>
                    <div className="ar-tools">
                      <button onClick={() => openDate(d.date)}>{editable ? "운영 편집" : "운영 상세"}</button>
                    </div>
                  </article>;
                })}
              </div>
              <div className="ar-tools">
                <button aria-expanded={wideMobile} onClick={() => setWideMobile(!wideMobile)}>
                  {wideMobile ? "연간 표 접기" : "연간 전체 표"}
                </button>
              </div>
            </div>
          </div>
          <div className={`ar-scroll ar-annual-scroll ep-grid-frame ${wideMobile ? "" : "desktop-only"}`}>
            <table className="ar-annual ep-grid-table">
              <caption className="sr-only">
                {year}학년도 3월부터 다음 해 2월까지 연간 학사력
              </caption>
              <thead>
                <tr>
                  <th>일</th>
                  {months.map((m) => (
                    <th key={m}>{Number(m.slice(5))}월</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {Array.from({ length: 31 }, (_, i) => (
                  <tr key={i}>
                    <th>{i + 1}</th>
                    {months.map((m) => {
                      const d = days.get(
                        `${m}-${String(i + 1).padStart(2, "0")}`,
                      );
                      if (!d) return <td key={m} className="ar-empty-day" />;
                      const outline=basicPreviewEdges(d.date,previewRanges);
                      const note = d.name.trim() || (d.type === "swap" ? "요일 교체" : "");
                      const weekday =
                        weekdays[new Date(d.date + "T12:00:00Z").getUTCDay()];
                      const fullLabel = `${d.date} ${dayTypes[d.type]}${note ? ` · ${note}` : ""}`;
                      return (
                        <td key={m} data-basic-preview={outline?(outline.removed?"remove":"add"):undefined} data-preview-first={outline?.first?"":undefined} data-preview-last={outline?.last?"":undefined}>
                          <button
                            data-arrow-activate="date"
                            aria-label={fullLabel}
                            aria-pressed={date === d.date}
                            className={`ar-day-${d.type === "discretionary" ? "closed" : d.type}`}
                            title={fullLabel}
                            onPointerDown={event=>{if(basicPicker.current)event.preventDefault();}}
                            onClick={() => selectAnnualCell(d.date)}
                          >
                            <span className="ar-cell-top">
                              <span className="ar-cell-weekday">
                                {weekday}
                                {d.type === "swap"
                                  ? `↔${weekdays[d.weekday]}`
                                  : ""}
                                {!d.enabled ? " ×" : ""}
                              </span>
                            </span>
                            {note && <span className="ar-cell-note">{note}</span>}
                          </button>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
            </section>
          </WorkspaceSplit>
        </>
      )}
      {tab === "교육활동 편성" && (
        <>
          <PageToolbar className="ar-inline-toolbar no-print" slots={{
            period:<div className="reader-surface ar-inline-period"><ReaderPeriodNavigator grouped title={month.slice(0,4)+"년 "+Number(month.slice(5))+"월"} previous={months.indexOf(month)>0?()=>navigateEventMonth(-1):undefined} next={months.indexOf(month)<months.length-1?()=>navigateEventMonth(1):undefined} today={()=>selectEventMonth(today)} todayDisabled={today<firstDate||today>lastDate} onTitleClick={()=>setPeriodOpen(true)}/></div>,
            search:<SearchField className="ar-inline-search" compact aria-label="활동 검색" placeholder="활동 검색" value={inlineQuery} onValueChange={setInlineQuery} filters={[{id:"department",label:"담당 부서",value:inlineDepartment,options:plan.departments.map(d=>({value:d,label:d})),onChange:setInlineDepartment}]}/>,
            icons:editable&&<ToolbarIconGroup aria-label="교육활동 편성 도구"><ToolbarIconButton aria-label="교육활동 등록" title="교육활동 등록" disabled={pending} onClick={()=>openEvent()}><Plus size={20}/></ToolbarIconButton></ToolbarIconGroup>,
            actions:<>{publishAction}{relatedTools&&<Button variant="ghost" onClick={()=>move(()=>setActivityToolsOpen(true))}><Inbox size={16}/> 편성 요청</Button>}{editable&&<Button disabled={pending||!Object.keys(inlineDrafts).length||inlineInputDirty} onClick={()=>startTransition(async()=>{await saveEdit();})}>{pending?"저장 중…":"변경 저장"}</Button>}</>,
            more:admin&&<ReaderMoreMenu label="교육활동 편성 더보기" className="ar-event-more">{close=><>{editable&&<Button variant="ghost" disabled={pending||dirty} onClick={()=>{close();setExcelOpen(true);}}>엑셀 등록</Button>}{historyAction(close)}</>}</ReaderMoreMenu>,
          }}/>
          {(!admin||inlineReview.warnings.length>0||!!inlineReview.error)&&<div className="ar-inline-status no-print">{yearStatus}
            {!!(inlineReview.warnings.length||inlineReview.error)&&<details className="ar-inline-warning"><summary>{inlineReview.error?"편성 확인 필요":"편성 경고 "+inlineReview.warnings.length+"건"}</summary><div>{inlineReview.error?<p>{inlineReview.error}</p>:inlineReview.warnings.slice(0,50).map(w=><p key={w}>{w}</p>)}{inlineReview.warnings.length>50&&<p>외 {inlineReview.warnings.length-50}건 · 시수 확인에서 검토</p>}</div></details>}
          </div>}
          <div className="ar-inline-workbench" ref={splitRef} style={{"--ar-calendar-split":calendarSplit+"%"} as CSSProperties}>
            <section className="ar-inline-calendar" aria-label="월간 학사일정">
              <MobileCalendarDates date={date.startsWith(month)?date:month+"-01"} today={today} start={firstDate} end={lastDate} period="month" compactRows spanDays={calendarSpanDays} dayKind={day=>days.get(day)?.type} items={day=>calendarSpanDays.get(day)?.entries??[]}
                onSelect={day=>{if(day.startsWith(month))setDate(day);else selectEventMonth(day);}} onNavigate={navigateEventMonth}/>
              <SidebarSection title="정기 활동" detail={recurringSeries.length+"건"}><div className="ar-recurring-list">{recurringSeries.map(g=><article key={g.key}><div><strong>{g.rules[0].name}</strong><small>{[...new Set(g.rules.map(r=>r.grade))].join("·")}학년 · {[...new Set(g.rules.map(r=>weekdays[r.weekday]))].join("·")}요일</small></div>{editable&&<Button size="sm" variant="ghost" disabled={pending||basicSaving||!basicSaveAction} onClick={()=>openRecurring(g.key)}>관리</Button>}</article>)}</div>{!recurringSeries.length&&<p className="ar-muted">등록된 정기 활동이 없습니다.</p>}</SidebarSection>
            </section>
            <div className="ar-inline-divider" role="separator" aria-label="달력과 편성표 너비 조절" aria-orientation="vertical" aria-valuemin={25} aria-valuemax={65} aria-valuenow={calendarSplit} tabIndex={0}
              onKeyDown={e=>{if(e.key==="ArrowLeft"||e.key==="ArrowRight"){e.preventDefault();setCalendarSplit(v=>Math.max(25,Math.min(65,v+(e.key==="ArrowLeft"?-5:5))));}}}
              onPointerDown={e=>{e.currentTarget.setPointerCapture(e.pointerId);}}
              onPointerMove={e=>{if(!e.currentTarget.hasPointerCapture(e.pointerId))return;const rect=splitRef.current?.getBoundingClientRect();if(rect?.width)setCalendarSplit(Math.max(25,Math.min(65,(e.clientX-rect.left)/rect.width*100)));}}/>
            <AcademicInlineTable key={inlineReset} context={c} plan={plan} events={monthly} recurringDrafts={recurringDrafts} onRecurringDetail={openRecurring} drafts={inlineDrafts} month={month} selectedDate={date} editable={editable} pending={pending} query={inlineQuery} department={inlineDepartment}
              onUpdate={draft=>updateInline([draft])} onBatchUpdate={updateInline} onUndo={undoInline} onRedo={redoInline} canUndo={!!inlineUndo.length} canRedo={!!inlineRedo.length} onDiscardRow={discardInlineRow} onRawDirty={setInlineInputDirty} onSelect={setDate} onDetail={event=>openEvent(event,event.start_date<=date&&date<=event.end_date?date:event.start_date)} onDelete={async event=>{
                if(pending)return;
                const ok=await confirmDialog({
                  title:"행사 삭제",
                  description:`‘${event.title||"이름 없는 행사"}’와 연결된 교시 배정을 삭제할까요? 현재 저장본을 확인한 뒤 변경 이력으로 기록합니다.`,
                  confirmLabel:"행사와 교시 배정 삭제",
                  tone:"destructive",
                });
                if(!ok)return;
                startTransition(async()=>{
                  try{
                    await commit([eventChange(eventDraft(event,plan),c,plan,true)],"삭제");
                  }catch(error){
                    setMessage({text:(error as Error).message,error:true});
                  }
                });
              }}/>
          </div>
        </>
      )}
      {(tab === "시수 확인" || tab === "편성 점검" || tab === "출력") && <PageToolbar className="ar-review-toolbar" slots={{
        period:<ToolbarGroup><span className="ar-selected-year">{year}학년도</span>{yearStatus}</ToolbarGroup>,
        navigation:tab==="시수 확인"?<ReaderViewSegment variant="page" label="학기 선택" options={[{value:"1",label:"1학기"},{value:"2",label:"2학기"}] as const} value={semester===2?"2":"1"} onChange={v=>setSemester(Number(v))}/>:undefined,
        actions:publishAction,
        more:(admin||tab!=="출력")?<ReaderMoreMenu label="학사일정 더보기">{close=><>{tab!=="출력"&&<p className="ar-review-basis-help">요일별 기본 교시와 행사·반복 활동을 기준으로 나머지 교시는 교과 확보 시수로 가정합니다. 모든 창체 활동을 학사일정에 입력해야 계획상 기준 비교가 유효합니다. 실제 시간표 검증이 아닙니다.</p>}{admin&&historyAction(close)}</>}</ReaderMoreMenu>:undefined,
      }}/>}
      {tab === "시수 확인" && <SemesterHours context={c} report={report} targets={targets} semester={semester} openEvent={id => { const event = c.events.find(e => e.id === id); if (event) openEvent(event); }} />}
      {tab === "편성 점검" && <PlanningChecks report={report} targets={targets} summer={summer} openDate={day => move(() => { setTab("연간 학사력"); setDate(day); setMonth(day.slice(0,7)); const rule = calendarDayRule(day, plan, c); setEdit({kind:"day",date:day,value:rule,initial:structuredClone(rule),before:plan.days[day] ?? null}); })} openEvents={day => move(() => {setTab("교육활동 편성");setDate(day);setMonth(day.slice(0,7));setEdit(null);})} />}
      {tab === "출력" && (
        <AcademicWorkbookPanel
          year={year}
          plan={plan}
          context={c}
          schoolName={c.workspace.name}
          lastModified={lastModified}
        />
      )}
      {edit?.kind === "day" && tab === "연간 학사력" && (
        <section
          className="ar-popup ar-panel"
          role="dialog"
          aria-label="날짜 편집"
          aria-modal={false}
          onKeyDown={(e) => {
            if (e.key === "Escape") move(() => setEdit(null));
          }}
        >
          <div className="ar-line">
            <h3>{edit.date}</h3>
            <button
              aria-label="날짜 편집 닫기"
              onClick={() => move(() => setEdit(null))}
            >
              닫기
            </button>
          </div>
          <DateFields
            value={edit.value}
            onChange={(value) => setEdit({ ...edit, value })}
            context={c}
            disabled={!editable || pending}
          />
          <CalendarImpact
            context={c}
            before={plan}
            after={{ ...plan, days: { ...plan.days, [edit.date]: edit.value } }}
            from={edit.date}
            to={edit.date}
          />
          <div className="ar-date-actions">
            {editable && (
              <button
                className="ar-primary"
                disabled={pending}
                onClick={() =>
                  startTransition(async () => {
                    await saveEdit();
                  })
                }
              >
                {pending ? "저장 중…" : "저장"}
              </button>
            )}
          </div>
          {dirty && <p className="ar-muted">저장하지 않은 변경 내용</p>}
        </section>
      )}
      <Modal
        open={!!next}
        onOpenChange={() => setNext(null)}
        title="저장하지 않은 변경 내용"
        description="입력 내용을 저장한 뒤 이동하거나 변경을 취소할 수 있습니다."
      >
        <div className="ar ar-tools">
          <button
            disabled={pending}
            className="ar-primary"
            onClick={() =>
              startTransition(async () => {
                if (await saveEdit()) {
                  const action = next;
                  setNext(null);
                  action?.();
                }
              })
            }
          >
            저장 후 이동
          </button>
          <button
            disabled={pending}
            onClick={() => {
              const action = next;
              setNext(null);
              discardInline();
              discardBasic();
              action?.();
            }}
          >
            변경 취소 후 이동
          </button>
          <button onClick={() => setNext(null)}>이동 취소</button>
        </div>
      </Modal>
      <Modal
        open={!!conflict}
        onOpenChange={() => setConflict(null)}
        title="같은 항목의 저장 충돌"
        description="다른 관리자의 저장본과 현재 입력을 모두 보존했습니다. 비교한 후 처리 방법을 선택하세요."
        wide
      >
        <div className="ar">
          {conflict?.rows.map((row) => (
            <div key={row.key}>
              <strong>{row.key}</strong>
              <div className="ar-duo">
                <div>
                  <h3>서버 저장본</h3>
                  <pre>{json(row.saved)}</pre>
                </div>
                <div>
                  <h3>내 입력 내용</h3>
                  <pre>{json(row.incoming)}</pre>
                </div>
              </div>
            </div>
          ))}
          <div className="ar-tools">
            <button
              onClick={() => {
                setConflict(null);
                discardInline();
                setEdit(null);
                router.refresh();
              }}
            >
              저장본 불러오기
            </button>
            <button disabled={pending} onClick={retryChanges}>
              비교 완료 · 내 입력으로 저장
            </button>
            <button onClick={() => setConflict(null)}>
              내 입력 유지하며 닫기
            </button>
          </div>
        </div>
      </Modal>
      <Modal open={copyDate !== null} onOpenChange={(open) => { if (!open) setCopyDate(null); }}
        title="행사 복제" description="원본 행사와 운영 교시를 새 날짜에 복사합니다. 저장하기 전에는 원본이나 새 일정에 변경이 반영되지 않습니다.">
        {edit?.kind === "event" && copyDate !== null && <form className="form-stack" onSubmit={event => {
          event.preventDefault();
          try {
            const value = duplicateEventDraft(edit.value, copyDate, year, c.userId, crypto.randomUUID());
            setEdit({kind:"event",value,initial:structuredClone(edit.value),base:structuredClone(plan)});
            setDate(copyDate);setMonth(copyDate.slice(0,7));setCopyDate(null);setCopyError("");
            setMessage({text:"복제한 행사의 날짜와 운영 교시를 검토한 뒤 저장하세요.",error:false});
          } catch (error) { setCopyError((error as Error).message); }
        }}>
          <p>원본: {edit.value.event.title} · {edit.value.event.start_date} ~ {edit.value.event.end_date}</p>
          <Field label="새 시작일" id="academic-copy-start"><input id="academic-copy-start" type="date" required min={`${year}-03-01`} max={addDays(`${year+1}-03-01`,-1)} value={copyDate} onChange={e=>{setCopyDate(e.target.value);setCopyError("");}} /></Field>
          {copyDate && <p>새 기간: {copyDate} ~ {duplicateEventEnd(edit.value,copyDate)}</p>}
          {copyError && <p role="alert">{copyError}</p>}
          <Button type="submit" disabled={pending || !copyDate}>복제 후 검토</Button>
        </form>}
      </Modal>
      {source&&!published&&source.year===year-1&&<CalendarProposal context={c} plan={plan} source={source} commit={commit} close={()=>setSource(null)}/>}
      <Modal open={holidayPreview!==null} onOpenChange={open=>{if(!open&&!pending)setHolidayPreview(null);}} title="공휴일 불러오기" description="기존 방학과 개별 날짜 설정은 유지합니다.">
        {holidayPreview&&<div className="ar"><p>공휴일 {Object.keys(holidayPreview.days).length}일을 반영합니다.</p><div className="ar-range-rows">{Object.entries(holidayPreview.days).sort(([a],[b])=>a.localeCompare(b)).map(([day,name])=><div key={day}>{day} · {name}</div>)}</div><div className="ar-tools"><Button variant="ghost" disabled={pending} onClick={()=>setHolidayPreview(null)}>취소</Button><Button disabled={pending||dirty} onClick={()=>startTransition(async()=>{if(await commit([{kind:"holidays",before:holidayPreview.before,value:{...holidayPreview.before,...holidayPreview.days}}],"공휴일 불러오기"))setHolidayPreview(null);})}>반영 및 저장</Button></div></div>}
      </Modal>
      <Modal open={confirmOpen} onOpenChange={setConfirmOpen} title="학사일정 공개"
        description="공개하면 학교 구성원이 학사일정을 볼 수 있습니다. 이후 저장한 변경사항은 바로 반영됩니다.">
        <p>편성 경고 {report.warnings.length}건 · {summer?"학기 경계 설정됨":"학기 경계 미확정"}</p>
        <div className="ar-tools">
          <Button variant="ghost" disabled={pending} onClick={()=>setConfirmOpen(false)}>취소</Button>
          <Button disabled={pending||dirty||published||!c.annual||!parsed.success} onClick={()=>startTransition(async()=>{
            const result=await confirmAcademicCalendar({workspaceId:c.workspace.id,yearId:c.year!.id,version:c.annual?.version,startsOn:`${year}-03-01`,note:""});
            if(result.ok){setPublishedYear(c.year!.id);setConfirmOpen(false);reportSaved("학사일정을 공개했습니다.");router.refresh();}
            else setMessage({text:result.error,error:true});
          })}>공개</Button>
        </div>
      </Modal>
      <Modal
        open={historyOpen}
        onOpenChange={setHistoryOpen}
        title="날짜·행사 수정 이력"
        description="최근 200건입니다. 이전 형식의 저장 이력과 전체 복원은 이전 저장본에서 확인할 수 있습니다."
        wide
      >
        <div className="ar">
          {admin&&actions===calendarActions&&<Button variant="outline" onClick={()=>{setHistoryOpen(false);setTools(true);}}>이전 저장본</Button>}
          <div className="ar-range-rows">
            {history.length ? (
              history.map((h) => (
                <Disclosure
                  key={h.id}
                  compact
                  label={
                    <>
                      {h.item_key} ·{" "}
                      {new Date(h.created_at).toLocaleString("ko-KR")} ·{" "}
                      {h.operation}
                    </>
                  }
                >
                  <p>
                    작성자{" "}
                    {c.members.find((m) => m.user_id === h.actor_id)
                      ?.display_name ?? h.actor_id}
                  </p>
                  <div className="ar-duo">
                    <pre>{json(h.before_value)}</pre>
                    <pre>{json(h.after_value)}</pre>
                  </div>
                  {editable && (
                    <button onClick={() => setRestore(h)}>
                      변경 전 상태 복원
                    </button>
                  )}
                </Disclosure>
              ))
            ) : (
              <p>이 화면에서 저장한 항목별 변경 이력이 없습니다.</p>
            )}
          </div>
        </div>
      </Modal>
      <Modal
        open={!!restore}
        onOpenChange={() => setRestore(null)}
        title={
          restore?.item_key === "delete" ? "행사 삭제" : "변경 전 상태 복원"
        }
        description="현재 저장본을 확인한 뒤 새 변경 이력으로 기록합니다. 다른 관리자가 동시에 수정하면 충돌을 확인합니다."
      >
        <div className="ar">
          <pre>
            {restore?.item_key === "delete"
              ? edit?.kind === "event" && edit.value.event.title
              : json(restore?.before_value)}
          </pre>
          <button
            disabled={pending}
            onClick={() =>
              startTransition(async () => {
                if (!restore) return;
                try {
                  const change =
                    restore.item_key === "delete" && edit?.kind === "event"
                      ? eventChange(edit.value, c, edit.base, true)
                      : restoreChange(restore);
                  if (
                    await commit(
                      [change],
                      restore.item_key === "delete" ? "삭제" : "복원",
                    )
                  )
                    setRestore(null);
                } catch (error) {
                  setMessage({ text: (error as Error).message, error: true });
                }
              })
            }
          >
            {restore?.item_key === "delete"
              ? "행사와 교시 배정 삭제"
              : "복원 저장"}
          </button>
        </div>
      </Modal>
      </WorkSidebarLayout>
    </div>
  );
  return (
    <>
      {calendarView}
      <Drawer
        open={tools}
        onOpenChange={(open) => {
          setTools(open);
          if (!open) {
            setToolsDirty(false);
            setToolsBusy(false);
          }
        }}
        title="자료 백업·가져오기"
        description="연간 계획 백업 및 기존 자료를 관리합니다."
        size="lg"
        dirty={toolsDirty}
        trackFormChanges={false}
        closeBlocked={toolsBusy}
      >
        {tools && <>
          {c.school?.foundation_day && <p className="ar-muted no-print">
            나이스 개교기념일 · {Number(c.school.foundation_day.slice(5, 7))}월 {Number(c.school.foundation_day.slice(8))}일
          </p>}
          <AnnualAcademic context={c} today={today} onDirtyChange={setToolsDirty}
            onBusyChange={setToolsBusy} settingsOnly dataOnly />
        </>}
      </Drawer>
      {/* The portaled editor lives outside the hidden workspace. Suspend its focus trap and keep the draft. */}
      <Activity mode={workspaceHidden ? "hidden" : "visible"}>
        <Drawer
          open={!tools && tab==="교육활동 편성" && (edit?.kind==="event"||recurringOpen)}
          onOpenChange={open=>{if(!open&&!basicSaving)closeRegistration();}}
          size="lg"
          className="ar-event-mobile-dialog ar-event-detail-dialog"
          title={recurringEditor?"정기 활동 편집":edit?.kind==="event"&&edit.value.event.version?"교육활동 편집":"교육활동 등록"}
          description="활동 정보와 운영 교시를 확인한 뒤 저장하세요."
          trackFormChanges={false}
          closeBlocked={pending||basicSaving}
          dismissOnOutsideClick={false}
          onOpenAutoFocus={event=>{event.preventDefault();}}
        >
          <div className="ar ar-event-editor">{edit?.kind==="event"&&!edit.value.event.version&&<ReaderViewSegment variant="page" label="교육활동 등록 유형" options={[{value:"single",label:"개별 활동"},{value:"recurring",label:"정기 활동"}] as const} value={registrationMode} onChange={async mode=>{if(basicSaving||otherDirty)return;if(registrationMode==="recurring"&&recurringDirty&&!(await confirmDialog("저장하지 않은 정기 활동 변경을 취소할까요?")))return;setRecurringDirty(false);setRegistrationMode(mode);}}/>}{registrationMode==="single"?eventEditorBody:<RecurringActivityFields key={recurringEditor??"new"} grades={c.grades} days={report.days} rules={recurringSeries.find(g=>g.key===recurringEditor)?.rules??[]} defaultDate={date} busy={pending||basicSaving||!basicSaveAction} onDirty={()=>setRecurringDirty(true)} onSave={saveRecurring} onDelete={()=>saveRecurring([])} onCancel={closeRegistration}/>}</div>
        </Drawer>
      </Activity>
      {tab==="교육활동 편성"&&relatedTools && <Drawer open={activityToolsOpen} onOpenChange={setActivityToolsOpen} title="교육활동 편성 요청" size="lg" trackFormChanges={false}>{relatedTools}</Drawer>}
      {tab==="교육활동 편성"&&editable&&<Drawer open={excelOpen} onOpenChange={setExcelOpen} title="엑셀 일괄 등록" size="lg"><div className="ar"><EventExcelImport context={c} plan={plan} disabled={pending||dirty} onSave={async changes=>{const saved=await commit(changes,"엑셀 행사 일괄 등록");if(saved)setEdit(null);return saved;}}/></div></Drawer>}
      <ReaderPeriodDialog open={periodOpen} onOpenChange={setPeriodOpen} period={tab==="교육활동 편성"?"month":mobileRange==="week"?"week":"month"} date={tab==="교육활동 편성"&&!date.startsWith(month)?month+"-01":date} start={firstDate} end={lastDate} onSelect={day=>{setPeriodOpen(false);if(tab==="교육활동 편성")selectEventMonth(day);else selectMobileDate(day);}}/>
    </>
  );
}

