"use client";
import { academicTimetableLookup } from "@/lib/academic-timetable";
import { Disclosure } from "@/components/ui/disclosure";
import { canPlan } from "@/lib/planning-completion";
import { CalendarImpact, EventImpact } from "./calendar-impact";
import {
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
import { useWorkToast } from "@/components/ui/work-toast";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogClose } from "@/components/ui/dialog";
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
  datePeriod,
} from "@/lib/academic-rebuild";
import { sameAnnualValue } from "@/lib/academic-revisions";
import { parseAcademicConfirmation } from "@/lib/academic-confirmation";
import {
  loadCalendarState,
  saveCalendarChanges,
  confirmAcademicCalendar,
  previewHolidays,
  saveAnnual,
} from "@/app/actions";
import type { Context } from "@/lib/models";
import { AnnualAcademic } from "./annual-academic";
import { AcademicWorkbookPanel } from "./academic-workbook-panel";
import { DateFields, EventFields } from "./academic-calendar-editors";
import { EventExcelImport } from "./event-excel-import";
import { SemesterHours, PlanningChecks } from "./academic-review-panels";
import "./academic-calendar.css";
import "./schedule-surfaces.css";
import { Button } from "@/components/ui/button";
import { addDays, dateLabel, monthRange, moveMonth } from "@/lib/domain";
import { ReaderPeriodDialog, ReaderPeriodNavigator, ReaderViewSegment, ReaderMoreMenu, ReaderYearPicker } from "./reader-controls";
import "./reader-controls.css";
import { scheduleDates, shiftScheduleDate, type CalendarPeriod } from "@/lib/schedule-dates";
import { CalendarRange, CalendarPlus, ChartNoAxesColumn, ListChecks, Download, Inbox, Plus, PanelLeft, Flag, Sun, Snowflake, GraduationCap } from "lucide-react";
import { ManagementTabs } from "@/components/ui/management-tabs";
import { MobileCalendarDates } from "./mobile-calendar-dates";
import type { ScheduleEntry } from "@/lib/school-schedule";
import { PlanPublicationPreview } from "./plan-publication-preview";
import { duplicateEventDraft, duplicateEventEnd } from "@/lib/schedule-duplicate";
import { AcademicInlineTable, type InlineDrafts } from "./academic-inline-table";
import { inlineAllocationCount } from "@/lib/academic-inline";
import { SummaryMetrics, StatusText, WorkspaceSidebar, WorkspaceSplit, SidebarSection, MiniBarChart } from "@/components/ui/workspace-content";
import { PageToolbar, ToolbarGroup, ToolbarIconGroup, ToolbarIconButton } from "@/components/ui/page-toolbar";
import { SearchField } from "@/components/ui/search-field";
import { basicScheduleValues, projectBasicSchedule, basicPreviewEdges, shortSchoolDate, parseSchoolDate, type BasicScheduleDraft, type BasicScheduleKey } from "@/lib/basic-school-schedule";
import { BasicDateRow, type BasicDatePicker } from "./basic-date-row";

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
type RangeEdit = {
  kind: "range";
  from: string;
  to: string;
  rule: AnnualPlan["days"][string];
  replace: string[];
  base: AnnualPlan;
};
type Edit = DayEdit | EventEdit | RangeEdit;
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
  preview = false,
  actions = calendarActions,
  relatedTools,
}: {
  context: Context;
  today: string;
  onDirtyChange?: (value: boolean) => void;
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
  const [basicDraft,setBasicDraft]=useState<{yearId:string;version:number;values:BasicScheduleDraft}|null>(null);
  const basicPicker=useRef<BasicDatePicker|null>(null);
  const [activityToolsOpen, setActivityToolsOpen] = useState(false);
  const [excelOpen,setExcelOpen]=useState(false);
  const [periodOpen,setPeriodOpen]=useState(false);
  const [local, setLocal] = useState<CalendarState | null>(null);
  const [history, setHistory] = useState<CalendarHistory[]>([]);
  const [edit, setEdit] = useState<Edit | null>(null);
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
  const [copyDate, setCopyDate] = useState<string | null>(null);
  const [copyError, setCopyError] = useState("");
  const [historyOpen, setHistoryOpen] = useState(false);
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
  const [calendarOnlyReview, setCalendarOnlyReview] = useState(false);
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
  const timetableLookup = useMemo(() => academicTimetableLookup(year, c.operations), [year,c.operations]);
  const report = useMemo(
    () => calculateAcademic(year, plan, c.grades, c.semesters, c.classes, true, timetableLookup),
    [year, plan, c.grades, c.semesters, c.classes,timetableLookup],
  );
  const basicDirty=!!basicDraft&&Object.keys(basicDraft.values).length>0;
  const basicStale=basicDirty&&(basicDraft!.yearId!==c.year?.id||basicDraft!.version!==(c.annual?.version??0));
  const basicProjection=useMemo(()=>projectBasicSchedule(plan,year,basicDirty&&!basicStale?basicDraft!.values:{}),[plan,year,basicDraft,basicDirty,basicStale]);
  const basicInvalid=Object.keys(basicProjection.errors).length>0;
  const previewActive=basicDirty&&!basicStale&&!basicInvalid;
  const previewDays=useMemo(()=>previewActive?academicDays(year,basicProjection.plan,c.semesters):report.days,[previewActive,year,basicProjection.plan,c.semesters,report.days]);
  const previewRanges=previewActive?basicProjection.ranges:[];
  const inlineReview=useMemo(()=>{
    const drafts=Object.values(inlineDrafts);
    if(!drafts.length)return {warnings:[] as string[],error:""};
    try{
      const ids=new Set(drafts.map(x=>x.draft.event.id));
      let id=0;
      const projected={...plan,allocations:[...plan.allocations.filter(a=>!a.eventId||!ids.has(a.eventId)),...drafts.flatMap(x=>eventAllocations(x.draft,c,()=>`preview-${++id}`))]};
      const result=calculateAcademic(year,projected,c.grades,c.semesters,c.classes,false,timetableLookup);
      const existing=new Set(report.warnings);
      return {warnings:[...new Set(result.warnings.filter(w=>!existing.has(w)))],error:""};
    }catch(error){return {warnings:[] as string[],error:(error as Error).message};}
  },[inlineDrafts,plan,c,year,timetableLookup,report.warnings]);
  const reviewReport = useMemo(() => calendarOnlyReview && (tab === "시수 확인" || tab === "편성 점검")
    ? calculateAcademic(year, plan, c.grades, c.semesters, c.classes, true, undefined, "calendar")
    : report, [calendarOnlyReview,tab,year,plan,c.grades,c.semesters,c.classes,report]);
  const displayedEvents=useMemo(()=>[
    ...c.events.filter(e=>!inlineDrafts[e.id]),
    ...Object.values(inlineDrafts).map(x=>({...x.draft.event,resources:x.draft.event.resources??[]} as CalendarEvent)),
  ],[c.events,inlineDrafts]);
  const calendarSpanDays = useMemo(() => {
    const entries = (tab==="행사 편성"?displayedEvents:[]).filter(e=>e.title.trim()).map((e):ScheduleEntry=>({
      id:"event:"+e.id,date:e.start_date,end:e.end_date,title:e.title.trim(),tone:"event",department:e.department.split(",")[0].trim(),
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
  },[report.days,displayedEvents,plan.vacations,tab]);
  const days = new Map(report.days.map((d) => [d.date, d]));
  const months = [...new Set(report.days.map((d) => d.date.slice(0, 7)))];
  const counts = summarizeAcademicDays(report.days, plan);
  const annualCounts = previewActive?summarizeAcademicDays(previewDays,basicProjection.plan):counts;
  const annualPlan = previewActive?basicProjection.plan:plan;
  const annualSummer = annualPlan.vacations.some(v=>/여름|하계/.test(v.name))||Object.values(annualPlan.days).some(d=>d.type==="vacation"&&d.enabled&&/여름|하계/.test(d.name));
  const vacationSummaries = [...new Set(report.days.filter(d => d.enabled && d.type === "vacation").map(d => d.name.trim() || "방학"))].map(name => {
    const dates = report.days.filter(d => d.enabled && d.type === "vacation" && (d.name.trim() || "방학") === name).map(d => d.date).sort();
    return {name, start: dates[0], end: dates[dates.length-1], count: dates.length};
  });
  const targets = curriculumTargets(year, c);
  const admin = canPlan(c, "calendar") && !preview;
  const confirmation = parseAcademicConfirmation(
    c.annual?.calendar_confirmation,
  );
  const sourceChanged =
    confirmation &&
    (!sameAnnualValue(
      confirmation.source.events.map((event) => ({ ...event, resources: event.resources ?? [] })),
      c.events.map((event) => ({ ...event, resources: event.resources ?? [] })),
    ) ||
      !sameAnnualValue(confirmation.source.classes ?? [], c.classes) ||
      !sameAnnualValue(confirmation.source.semesters, c.semesters) ||
      !sameAnnualValue(confirmation.source.hours, c.hours) ||
      !sameAnnualValue(confirmation.source.plans, c.plans));
  const status = !confirmation
    ? "초안"
    : confirmation.version === c.annual?.version && !sourceChanged
      ? "확정"
      : "재확인 필요";
  const sinceConfirmed = confirmation
    ? history.filter((h) => h.created_at > confirmation.at)
    : [];
  const summer =
    plan.vacations.some((v) => /여름|하계/.test(v.name)) ||
    Object.values(plan.days).some(
      (d) => d.type === "vacation" && d.enabled && /여름|하계/.test(d.name),
    );
  const otherDirty =
    toolsDirty || inlineInputDirty || Object.keys(inlineDrafts).length>0 ||
    (!!edit &&
      (edit.kind === "range" || !sameAnnualValue(edit.value, edit.initial)));
  const dirty=otherDirty||basicDirty;
  const editable = admin && parsed.success;

  useEffect(() => {
    onDirtyChange?.(dirty||basicSaving);
  }, [dirty,basicSaving,onDirtyChange]);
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
      setTab("행사 편성");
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
        setTab("행사 편성");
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
    if (current.kind === "event")
      return [eventChange(current.value, c, current.base)];
    return datePeriod(year, current.from, current.to, current.base)
      .filter((d) => !d.conflict || current.replace.includes(d.date))
      .map((d) => ({
        kind: "day",
        date: d.date,
        before: current.base.days[d.date] ?? null,
        value: current.rule,
      }));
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
  async function saveEdit() {
    if(basicDirty)return await saveBasic();
    if(inlineInputDirty){setMessage({text:"편집 중인 셀의 입력을 먼저 확정해 주세요.",error:true});return false;}
    if(Object.keys(inlineDrafts).length){
      try{
        const changes=Object.values(inlineDrafts).map(({draft,base})=>eventChange(draft,c,base));
        if(changes.length>366)throw Error("한 번에 366개 행사까지 저장할 수 있습니다.");
        if(inlineAllocationCount(plan,changes.filter(change=>change.kind==="event"))>1500)throw Error("연간 교시 배정 최대 1,500행을 초과합니다.");
        return await commit(changes,"행사 편성표 일괄 저장");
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
  const rangeRows =
    edit?.kind === "range"
      ? datePeriod(year, edit.from, edit.to, edit.base)
      : [];
  const projected =
    edit?.kind === "range"
      ? {
          ...plan,
          days: {
            ...plan.days,
            ...Object.fromEntries(
              rangeRows
                .filter((r) => !r.conflict || edit.replace.includes(r.date))
                .map((r) => [r.date, edit.rule]),
            ),
          },
        }
      : plan;
  const projectedReport =
    edit?.kind === "range"
      ? calculateAcademic(year, projected, c.grades, c.semesters, c.classes, false, timetableLookup)
      : report;
  const changedDays =
    projectedReport.days.filter(isTeachingDay).length - counts.total;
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
  const basicSaveAction=actions.saveAnnual??(actions===calendarActions?saveAnnual:undefined);
  function changeBasic(field:BasicScheduleKey,values:string[]){
    if(!editable||!c.year||!basicSaveAction||otherDirty||saving.current)return;
    const saved=basicValues[field].map(shortSchoolDate);
    const normalized=values.map(v=>shortSchoolDate(parseSchoolDate(v,year)??""));
    const same=values.every((v,i)=>!v.trim()?!saved[i]:!!normalized[i]&&normalized[i]===saved[i]);
    setBasicDraft(old=>{
      const next={...(old?.values??{})};
      if(same)delete next[field];else next[field]=values;
      return Object.keys(next).length?{yearId:old?.yearId??c.year!.id,version:old?.version??c.annual?.version??0,values:next}:null;
    });
  }
  function discardBasic(){basicPicker.current=null;setBasicDraft(null);}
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
      setBasicDraft(null);reportSaved("기본 학사일정을 저장했습니다.");router.refresh();return true;
    }catch(error){setMessage({text:(error as Error).message,error:true});return false;}
    finally{saving.current=false;setBasicSaving(false);}
  }
  const openRange = (name:string,from:string,to:string) => move(()=>setEdit({kind:"range",from,to,rule:{type:"vacation",name,enabled:true,weekday:1},replace:[],base:structuredClone(plan)}));
  const selectAnnualCell=(day:string)=>{
    if(basicPicker.current){basicPicker.current(day);setDate(day);setMonth(day.slice(0,7));}
    else openDate(day);
  };
  const maxWeekday=Math.max(1,...weekdayCounts.flatMap(row=>[row.first,row.second]));
  const basicSchedule = <WorkspaceSidebar id="annual-basic-schedule" data-variant="panel" className="no-print" aria-label="기본 학사일정 및 수업일수">
    <SidebarSection title="기본 학사일정" detail={basicSaving?"저장 중…":basicDirty?"저장 전":undefined}>
      {([{field:"start",label:"시업식/입학식",Icon:Flag},{field:"summer",label:"여름방학",Icon:Sun},{field:"winter",label:"겨울방학",Icon:Snowflake},{field:"end",label:"종업식/졸업식",Icon:GraduationCap}] as const).map(({field,label,Icon})=><BasicDateRow key={year+field} field={field} label={label} icon={<Icon aria-hidden="true"/>} value={basicDraft?.values[field]??basicValues[field].map(shortSchoolDate)} savedValue={basicValues[field].map(shortSchoolDate)} year={year} disabled={!editable||!basicSaveAction||pending||basicSaving||otherDirty||basicStale} error={basicProjection.errors[field]} onPickerChange={picker=>{basicPicker.current=picker;}} onChange={changeBasic}/>)}
      {basicDirty&&<>
        {basicStale&&<div role="alert" className="ep-sidebar-field-error">다른 곳에서 학사일정이 수정되었습니다. 취소 후 최신 일정에서 다시 편성해 주세요.</div>}
        {basicInvalid&&<div className="ep-sidebar-field-error">날짜를 확인해 주세요. 수업일수는 저장본 기준입니다.</div>}
        <div className="ep-sidebar-actions"><Button variant="ghost" size="sm" disabled={basicSaving} onClick={discardBasic}>취소</Button><Button size="sm" disabled={basicSaving||basicInvalid||basicStale} onClick={()=>void saveBasic()}>{basicSaving?"저장 중…":"저장"}</Button></div>
      </>}
    </SidebarSection>
    <SidebarSection title="요일별 수업일수" detail="단위: 일">
      <MiniBarChart label="1학기" total={annualCounts.semesters[0]+"일"+(!annualSummer?" (잠정)":"")} items={weekdayCounts.map(row=>({label:weekdays[row.weekday],value:row.first}))} max={maxWeekday}/>
      <MiniBarChart label="2학기" total={annualSummer?annualCounts.semesters[1]+"일":"미확정"} items={weekdayCounts.map(row=>({label:weekdays[row.weekday],value:row.second}))} max={maxWeekday}/>
    </SidebarSection>
    <SidebarSection title="월별 수업일수" detail="단위: 일">
      <SummaryMetrics label="월별 수업일수" layout="tiles" columns={4} items={annualCounts.months.map(item=>({label:Number(item.month.slice(5))+"월",value:item.days,muted:item.days===0}))}/>
    </SidebarSection>
  </WorkspaceSidebar>;
  const yearStatus = !admin?<StatusText tone="neutral">조회 전용</StatusText>:null;
  const calendarView = (
    <div className={`ar schedule-surface schedule-management${tab === "행사 편성" ? " ar-event-workspace" : tab === "연간 학사력" ? " ar-annual-workspace" : ""}`}>
      <h1 className="print-only">{year}학년도 학사일정</h1>
      <header className="ep-workbar ar-workbar no-print">
        <h1 className="sr-only">{year}학년도 학사일정 편성</h1>
        <ManagementTabs
          label="학사일정 편성 단계"
          items={calendarTabs.map((id, index) => ({id, label:id, icon:[CalendarRange, CalendarPlus, ChartNoAxesColumn, ListChecks, Download][index]}))}
          value={tab}
          onChange={id => move(() => {setTab(id);setEdit(null);setPeriodOpen(false);setActivityToolsOpen(false);setExcelOpen(false);})}
        />
        {(tab!=="연간 학사력"&&tab!=="행사 편성")&&<div className="ar-compact-header ep-management-workbar"><div className="ep-workbar-meta"><span className="ar-selected-year">{year}학년도</span><span role="status" className={status==="재확인 필요"||!admin?"ar-confirm-state ep-status":"sr-only"} data-state={status} data-tone={status==="재확인 필요"?"warning":"neutral"}>{status==="재확인 필요"?status:!admin?"조회 전용":status}</span></div>
          <div className="heading-actions ar-compact-header-actions">
            {admin && tab==="편성 점검" && <Button className="ar-confirm-primary" disabled={!c.annual||pending||dirty} onClick={()=>setConfirmOpen(true)}>확정·공개</Button>}
            {tab==="편성 점검"&&<ReaderMoreMenu label="학사일정 관리 더보기">{close=><><div className="ep-page-more-note">{year}학년도 · {status}</div>
            {tab==="편성 점검"&&<Button
              variant="outline"
              onClick={() =>
                move(() => {
                  setEdit(null);
                  close();
                  setHistoryOpen(true);
                })
              }
            >
              {confirmation && sinceConfirmed.length > 0
                ? `확정 후 변경 ${sinceConfirmed.length}건`
                : "수정 이력"}
            </Button>}
            </>}</ReaderMoreMenu>}
          </div></div>}
      </header>
      <Notice message={message.text} error={message.error} />
      {!parsed.success && (
        <p role="alert" className="ar-callout">
          기존 자료 형식을 확인해야 합니다. 원본을 보존하고 편집을 중지했습니다.
          기본 운영·자료 관리에서 백업을 확인하세요.
        </p>
      )}
      {tab === "연간 학사력" && (
        <>
          <PageToolbar className="ar-annual-combined-toolbar" slots={{
            period:<ToolbarGroup className="ar-toolbar-context">{yearSelect}{yearStatus}</ToolbarGroup>,
            summary:<SummaryMetrics className="ar-toolbar-summary" label="수업일수 요약" layout="inline" items={[{label:"연간 수업일수",emphasis:true,value:<>{annualCounts.total}<small>일</small></>},{label:"1학기"+(!annualSummer?" (잠정)":""),value:<>{annualCounts.semesters[0]}<small>일</small></>},{label:"2학기",value:annualSummer?<>{annualCounts.semesters[1]}<small>일</small></>:"미확정"}]}/>,
            icons:<ToolbarIconGroup aria-label="연간 학사력 도구" className={!editable?"ep-toolbar-mobile-only":""}>{editable&&<ToolbarIconButton aria-label="기간 설정" disabled={pending||basicSaving} onClick={()=>openRange("여름방학",date,date)}><CalendarRange/></ToolbarIconButton>}<ToolbarIconButton className="ep-workspace-mobile-toggle" aria-label="기본 학사일정" aria-controls="annual-basic-schedule" aria-expanded={basicPanelOpen} onClick={()=>{basicPicker.current=null;setBasicPanelOpen(v=>!v);}}><PanelLeft/></ToolbarIconButton></ToolbarIconGroup>,
            more:editable&&<ReaderMoreMenu label="연간 학사력 더보기">{close=><Button variant="ghost" disabled={actions!==calendarActions||pending} onClick={()=>{close();move(()=>{setEdit(null);setTools(true);});}}>기본 운영·자료 관리</Button>}</ReaderMoreMenu>,
          }}/>
          <WorkspaceSplit className="ar-annual-workbench" sidebar={basicSchedule} mobileOpen={basicPanelOpen}>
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
              <div className="reader-surface ar-period-controls"><ReaderPeriodNavigator title={mobileRange==="week"?`${dateLabel(mobilePeriod.start)} – ${dateLabel(mobilePeriod.end)}`:`${date.slice(0,4)}년 ${Number(date.slice(5,7))}월`} previous={mobilePeriod.start>firstDate?()=>navigateMobile(-1):undefined} next={mobilePeriod.end<lastDate?()=>navigateMobile(1):undefined} today={()=>selectMobileDate(today)} todayDisabled={today<firstDate||today>lastDate} onTitleClick={()=>setPeriodOpen(true)}/></div>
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
          <div className={`ar-scroll ar-annual-scroll ${wideMobile ? "" : "desktop-only"}`}>
            <table className="ar-annual">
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
      {tab === "행사 편성" && (
        <>
          <PageToolbar className="ar-inline-toolbar no-print" slots={{
            period:<div className="reader-surface ar-inline-period"><ReaderPeriodNavigator grouped title={month.slice(0,4)+"년 "+Number(month.slice(5))+"월"} previous={months.indexOf(month)>0?()=>navigateEventMonth(-1):undefined} next={months.indexOf(month)<months.length-1?()=>navigateEventMonth(1):undefined} today={()=>selectEventMonth(today)} todayDisabled={today<firstDate||today>lastDate} onTitleClick={()=>setPeriodOpen(true)}/></div>,
            search:<SearchField className="ar-inline-search" compact aria-label="행사 검색" placeholder="행사 검색" value={inlineQuery} onChange={e=>setInlineQuery(e.target.value)} filters={[{id:"department",label:"담당 부서",value:inlineDepartment,options:plan.departments.map(d=>({value:d,label:d})),onChange:setInlineDepartment}]}/>,
            icons:editable&&<ToolbarIconGroup aria-label="행사 편성 도구"><ToolbarIconButton aria-label="행사 등록" title="행사 등록" disabled={pending} onClick={()=>{splitRef.current?.querySelector<HTMLButtonElement>('[data-inline-insert]')?.click();}}><Plus size={20}/></ToolbarIconButton></ToolbarIconGroup>,
            actions:<>{relatedTools&&<Button variant="ghost" onClick={()=>move(()=>setActivityToolsOpen(true))}><Inbox size={16}/> 편성 요청</Button>}{editable&&<Button disabled={pending||!Object.keys(inlineDrafts).length||inlineInputDirty} onClick={()=>startTransition(async()=>{await saveEdit();})}>{pending?"저장 중…":"변경 저장"}</Button>}</>,
            more:editable&&<ReaderMoreMenu label="행사 편성 더보기" className="ar-event-more">{close=><Button variant="ghost" disabled={pending||dirty} onClick={()=>{close();setExcelOpen(true);}}>엑셀 등록</Button>}</ReaderMoreMenu>,
          }}/>
          {(!admin||inlineReview.warnings.length>0||!!inlineReview.error)&&<div className="ar-inline-status no-print">{yearStatus}
            {!!(inlineReview.warnings.length||inlineReview.error)&&<details className="ar-inline-warning"><summary>{inlineReview.error?"편성 확인 필요":"편성 경고 "+inlineReview.warnings.length+"건"}</summary><div>{inlineReview.error?<p>{inlineReview.error}</p>:inlineReview.warnings.slice(0,50).map(w=><p key={w}>{w}</p>)}{inlineReview.warnings.length>50&&<p>외 {inlineReview.warnings.length-50}건 · 시수 확인에서 검토</p>}</div></details>}
          </div>}
          <div className="ar-inline-workbench" ref={splitRef} style={{"--ar-calendar-split":calendarSplit+"%"} as CSSProperties}>
            <section className="ar-inline-calendar" aria-label="월간 학사일정">
              <MobileCalendarDates date={date.startsWith(month)?date:month+"-01"} today={today} start={firstDate} end={lastDate} period="month" compactRows spanDays={calendarSpanDays} dayKind={day=>days.get(day)?.type} items={day=>calendarSpanDays.get(day)?.entries??[]}
                onSelect={day=>{if(day.startsWith(month))setDate(day);else selectEventMonth(day);}} onNavigate={navigateEventMonth}/>
            </section>
            <div className="ar-inline-divider" role="separator" aria-label="달력과 편성표 너비 조절" aria-orientation="vertical" aria-valuemin={25} aria-valuemax={65} aria-valuenow={calendarSplit} tabIndex={0}
              onKeyDown={e=>{if(e.key==="ArrowLeft"||e.key==="ArrowRight"){e.preventDefault();setCalendarSplit(v=>Math.max(25,Math.min(65,v+(e.key==="ArrowLeft"?-5:5))));}}}
              onPointerDown={e=>{e.currentTarget.setPointerCapture(e.pointerId);}}
              onPointerMove={e=>{if(!e.currentTarget.hasPointerCapture(e.pointerId))return;const rect=splitRef.current?.getBoundingClientRect();if(rect?.width)setCalendarSplit(Math.max(25,Math.min(65,(e.clientX-rect.left)/rect.width*100)));}}/>
            <AcademicInlineTable key={inlineReset} context={c} plan={plan} events={monthly} drafts={inlineDrafts} month={month} selectedDate={date} editable={editable} pending={pending} query={inlineQuery} department={inlineDepartment}
              onUpdate={draft=>updateInline([draft])} onBatchUpdate={updateInline} onUndo={undoInline} onRedo={redoInline} canUndo={!!inlineUndo.length} canRedo={!!inlineRedo.length} onDiscardRow={discardInlineRow} onRawDirty={setInlineInputDirty} onSelect={setDate} onDetail={event=>openEvent(event,event.start_date<=date&&date<=event.end_date?date:event.start_date)} onDelete={event=>{openEvent(event,event.start_date);setRestore({id:-1,item_key:"delete",before_value:null,after_value:null,actor_id:"",created_at:"",operation:"행사 삭제"});}}/>
          </div>
        </>
      )}
      {(tab === "시수 확인" || tab === "편성 점검") && <section className="ar-panel">
        <div className="ar-line"><strong>시수 검토 기준</strong><ReaderViewSegment variant="page" label="시수 검토 기준" options={[{value:"timetable",label:"시간표 연계"},{value:"calendar",label:"학사일정 단독"}] as const} value={calendarOnlyReview?"calendar":"timetable"} onChange={v=>setCalendarOnlyReview(v==="calendar")}/></div>
        <p className="ar-muted">{calendarOnlyReview?"요일별 기본 교시와 행사·반복 활동을 기준으로, 나머지 교시는 교과 확보 시수로 가정합니다. 모든 창체 활동을 학사일정에 입력한 경우에만 계획상 기준 비교가 유효합니다. 실제 시간표 검증이 아니며 이 선택은 저장·출력에 반영되지 않습니다.":"등록된 기본 시간표와 학사일정으로 시수를 계산합니다. 시간표 미사용 학교는 학사일정 단독 검토를 선택할 수 있습니다."}</p>
      </section>}
      {tab === "시수 확인" && <SemesterHours context={c} report={reviewReport} targets={targets} semester={semester} setSemester={setSemester} openEvent={id => { const event = c.events.find(e => e.id === id); if (event) openEvent(event); }} />}
      {tab === "편성 점검" && <PlanningChecks report={reviewReport} targets={targets} summer={summer} openDate={day => move(() => { setTab("연간 학사력"); setDate(day); setMonth(day.slice(0,7)); const rule = calendarDayRule(day, plan, c); setEdit({kind:"day",date:day,value:rule,initial:structuredClone(rule),before:plan.days[day] ?? null}); })} openEvents={day => move(() => {setTab("행사 편성");setDate(day);setMonth(day.slice(0,7));setEdit(null);})} />}
      {tab === "출력" && (
        <AcademicWorkbookPanel
          year={year}
          plan={plan}
          context={c}
          schoolName={c.workspace.name}
          currentStatus={status}
          confirmed={confirmation}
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
        open={edit?.kind === "range"}
        onOpenChange={(open) => {
          if (!open) move(() => setEdit(null));
        }}
        title="기간 설정 · 변경 미리보기"
        description="기존 공휴일과 개별 설정은 기본적으로 유지합니다. 변경할 충돌 날짜만 선택하세요."
        wide
      >
        {edit?.kind === "range" && (
          <div className="ar">
            <section className="ar-period-summary" aria-label="현재 방학 설정">
              <h3>현재 방학 설정</h3>
              {vacationSummaries.length ? <div className="ar-vacation-summary-grid">{vacationSummaries.map(v => <div key={v.name}><strong>{v.name}</strong><span>{v.start} ~ {v.end}</span><small>방학으로 표시된 날짜 {v.count}일</small></div>)}</div> : <p className="ar-muted">등록된 방학이 없습니다.</p>}
              <p className="ar-muted">아래에서 변경할 기간을 지정하세요. 기존 방학·공휴일·개별 날짜 설정은 변경 미리보기에서 확인합니다.</p>
              <div className="ar-tools" aria-label="방학 유형 선택">{["여름방학","겨울방학","학년말방학"].map(name => <button type="button" key={name} disabled={pending} aria-pressed={edit.rule.type === "vacation" && edit.rule.name === name} onClick={() => setEdit({...edit, rule:{...edit.rule,type:"vacation",name,enabled:true}})}>{name}</button>)}</div>
            </section>
            <div className="ar-fields">
              <label>
                시작일
                <input
                  type="date"
                  value={edit.from}
                  onChange={(e) => setEdit({ ...edit, from: e.target.value })}
                />
              </label>
              <label>
                종료일
                <input
                  type="date"
                  value={edit.to}
                  onChange={(e) => setEdit({ ...edit, to: e.target.value })}
                />
              </label>
            </div>
            <DateFields
              value={edit.rule}
              onChange={(rule) => setEdit({ ...edit, rule })}
              context={c}
              disabled={pending}
            />
            <p>
              전체 {rangeRows.length}일 · 변경{" "}
              {
                rangeRows.filter(
                  (r) => !r.conflict || edit.replace.includes(r.date),
                ).length
              }
              일 · 수업일수 {changedDays >= 0 ? "+" : ""}
              {changedDays}일
            </p>
            <p>
              {c.grades
                .map(
                  (g) =>
                    `${g}학년 운영 시수 ${projectedReport.totals.filter((t) => t.grade === g).reduce((n, t) => n + t.hours, 0) - report.totals.filter((t) => t.grade === g).reduce((n, t) => n + t.hours, 0)}`,
                )
                .join(" · ")}
            </p>
            <div className="ar-range-rows">
              {rangeRows.map((r) => (
                <div key={r.date}>
                  {r.conflict && (
                    <input
                      aria-label={`${r.date} 기존 설정 변경`}
                      type="checkbox"
                      checked={edit.replace.includes(r.date)}
                      onChange={(e) =>
                        setEdit({
                          ...edit,
                          replace: e.target.checked
                            ? [...edit.replace, r.date]
                            : edit.replace.filter((d) => d !== r.date),
                        })
                      }
                    />
                  )}{" "}
                  {r.date} · {r.conflict || dayTypes[days.get(r.date)!.type]} →{" "}
                  {r.conflict && !edit.replace.includes(r.date)
                    ? "기존 유지"
                    : `${dayTypes[edit.rule.type]} ${edit.rule.name}`}
                </div>
              ))}
            </div>
            <button
              className="ar-primary"
              disabled={pending || !rangeRows.length}
              onClick={() =>
                startTransition(async () => {
                  await saveEdit();
                })
              }
            >
              미리본 변경 적용
            </button>
          </div>
        )}
      </Modal>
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
      <Modal
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title="학사일정 공개"
        description="저장한 학사일정이 적용 시작일부터 학교 구성원에게 표시됩니다."
      >
        <form className="form-stack" onSubmit={(event) => {
          event.preventDefault();
          const fields = new FormData(event.currentTarget);
          startTransition(async () => {
            const result = await confirmAcademicCalendar({
              workspaceId: c.workspace.id,
              yearId: c.year!.id,
              version: c.annual?.version,
              startsOn: fields.get("startsOn"),
              note: fields.get("note"),
            });
            setMessage({
              text: result.ok ? "학사일정 공개본을 저장했습니다." : result.error,
              error: !result.ok,
            });
            if (result.ok) {
              setConfirmOpen(false);
              router.refresh();
            }
          });
        }}>
          <p>
            편성 경고 {report.warnings.length}건 ·{" "}
            {summer ? "학기 경계 설정됨" : "학기 경계 미확정"}
          </p>
          <PlanPublicationPreview context={c} domain="calendar" savedPlan={plan} version={c.annual?.version ?? 0}
            start={`${year}-03-01`} end={addDays(`${year + 1}-03-01`, -1)}
            initialDate={today >= `${year}-03-01` && today < `${year + 1}-03-01` ? today : `${year}-03-01`}
            disabled={pending || dirty || !parsed.success} />
        </form>
      </Modal>
      <Modal
        open={historyOpen}
        onOpenChange={setHistoryOpen}
        title="날짜·행사 수정 이력"
        description="최근 200건입니다. 이전 형식의 저장 이력은 기본 운영·자료 관리에서 확인할 수 있습니다."
        wide
      >
        <div className="ar">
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
                      {confirmation && h.created_at > confirmation.at
                        ? " · 재확인 전"
                        : ""}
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
    </div>
  );
  return (
    <>
      {calendarView}
      <Modal
        open={tools}
        onOpenChange={(open) => {
          setTools(open);
          if (!open) {
            setToolsDirty(false);
            setToolsBusy(false);
          }
        }}
        title="기본 운영 설정"
        description="학기·방학·공휴일과 기본 운영 교시를 설정합니다."
        wide
        dirty={toolsDirty}
        closeBlocked={toolsBusy}
      >
        {tools && <>
          {c.school?.foundation_day && <p className="ar-muted no-print">
            나이스 개교기념일 · {Number(c.school.foundation_day.slice(5, 7))}월 {Number(c.school.foundation_day.slice(8))}일
          </p>}
          <AnnualAcademic context={c} today={today} onDirtyChange={setToolsDirty}
            onBusyChange={setToolsBusy} settingsOnly />
        </>}
      </Modal>
      <Dialog open={!tools && tab==="행사 편성" && edit?.kind==="event"} onOpenChange={open=>{if(!open)move(()=>setEdit(null));}}>
        <DialogContent className="edu-dialog edu-dialog-wide ar-event-mobile-dialog ar-event-detail-dialog" showCloseButton={false}
          onOpenAutoFocus={event=>{event.preventDefault();}}
          onEscapeKeyDown={event=>{if(pending)event.preventDefault();}}
          onInteractOutside={event=>{event.preventDefault();}}>
          <DialogHeader>
            <DialogTitle>{edit?.kind==="event"&&edit.value.event.version?"행사 편집":"행사 등록"}</DialogTitle>
            <DialogDescription>행사 정보와 운영 교시를 확인한 뒤 저장하세요.</DialogDescription>
            <DialogClose asChild><Button variant="ghost" size="sm" disabled={pending} aria-label="닫기">닫기</Button></DialogClose>
          </DialogHeader>
          <div className="edu-dialog-body ar ar-event-editor">{eventEditorBody}</div>
        </DialogContent>
      </Dialog>
      {tab==="행사 편성"&&relatedTools && <Modal open={activityToolsOpen} onOpenChange={setActivityToolsOpen} title="교육활동 편성 요청" wide>{relatedTools}</Modal>}
      {tab==="행사 편성"&&editable&&<Modal open={excelOpen} onOpenChange={setExcelOpen} title="엑셀 일괄 등록" wide><div className="ar"><EventExcelImport context={c} plan={plan} disabled={pending||dirty} onSave={async changes=>{const saved=await commit(changes,"엑셀 행사 일괄 등록");if(saved)setEdit(null);return saved;}}/></div></Modal>}
      <ReaderPeriodDialog open={periodOpen} onOpenChange={setPeriodOpen} period={tab==="행사 편성"?"month":mobileRange==="week"?"week":"month"} date={tab==="행사 편성"&&!date.startsWith(month)?month+"-01":date} start={firstDate} end={lastDate} onSelect={day=>{setPeriodOpen(false);if(tab==="행사 편성")selectEventMonth(day);else selectMobileDate(day);}}/>
    </>
  );
}

