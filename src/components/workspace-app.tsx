"use client";
import dynamic from "next/dynamic";
import { ContentSkeleton } from "@/components/ui/content-skeleton";
import { MenuFinder } from "@/components/ui/menu-finder";
import { menuIcons } from "@/components/ui/menu-icons";
import { schoolMenuVisible } from "@/lib/school-menu-visibility";
import { desktopOnlyWorkspace, mobileWorkspaceMenuVisible, useCompactWorkspace } from "@/lib/mobile-workspace";
import { PwaInstallPanel } from "@/components/pwa/pwa-provider";
import {
  useDeviceDirty,
  useEditGuard,
  clearDeviceData,
  deviceId,
} from "@/lib/device-session";
import { beginDraftSession } from "@/lib/draft-storage";
import { NotificationCenter } from "@/components/features/notification-center";
import { usePublishedChanges } from "@/components/features/published-changes";
import { ServerPush } from "@/components/features/server-push";
import { ActivityRequests } from "@/components/features/activity-requests";
import { LessonLedger } from "@/components/features/lesson-ledger";
import { LessonReminder } from "@/components/features/lesson-reminder";
import { LessonReminderSettings } from "@/components/features/lesson-reminder-settings";
const Staffing = dynamic(
  () => import("@/components/features/staffing").then((m) => m.Staffing),
  { loading: () => <ContentSkeleton label="화면을 불러오는 중…" rows={3}/> },
);
const TeachingModule = dynamic(
  () => import("@/components/features/teaching").then((m) => m.TeachingModule),
  { loading: () => <ContentSkeleton label="화면을 불러오는 중…" rows={3}/> },
);
const AcademicCalendar = dynamic(
  () =>
    import("@/components/features/academic-calendar").then(
      (m) => m.AcademicCalendar,
    ),
  { loading: () => <ContentSkeleton label="화면을 불러오는 중…" rows={3}/> },
);
const Timetable = dynamic(
  () => import("@/components/features/timetable").then((m) => m.Timetable),
  { loading: () => <ContentSkeleton label="화면을 불러오는 중…" rows={3}/> },
);
const WorkPlans = dynamic(
  () => import("@/components/features/work-plans").then((m) => m.WorkPlans),
  { loading: () => <ContentSkeleton label="화면을 불러오는 중…" rows={3}/> },
);
import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import {
  Bell,
  ChevronDown,
  LogOut,
  Monitor,
  Plus,
  Settings2,
  UserRound,
  School,
  BookOpenCheck,
  CalendarPlus,
  TableProperties,
  ClipboardCheck,
  X,
} from "lucide-react";
import { Brand } from "@/components/brand";
import { ThemePreferenceControl } from "@/components/theme-preference";
import { Button } from "@/components/ui/button";
import { MobileNavIndicator } from "@/components/ui/mobile-nav-indicator";
import { Modal, Notice } from "@/components/common";
import { Dialog, DialogContent, DialogTitle, DialogDescription, DialogClose } from "@/components/ui/dialog";
import "@/app/mobile-menu.css";
import "@/app/workspace-design.css";
import {
  CreateSchoolForm,
  ProfileForm,
} from "@/components/features/workspace-forms";
import { Dashboard } from "@/components/features/dashboard";
import { MyTasks } from "@/components/features/my-tasks";
const Curriculum = dynamic(
  () => import("@/components/features/curriculum").then((m) => m.Curriculum),
  { loading: () => <ContentSkeleton label="화면을 불러오는 중…" rows={3}/> },
);
import { SchoolSettings } from "@/components/features/settings";
import { PlanOverview } from "@/components/features/plan-overview";
import { OperationAudit } from "@/components/features/operation-audit";
import type { AuditCheck } from "@/lib/operation-audit";
import type { PlanOverviewRow } from "@/lib/plan-overview";
import { detachPreviousPushAccount } from "@/app/push-actions";
import { logout } from "@/app/actions";
import { roles } from "@/lib/domain";
import type { Context } from "@/lib/models";
import { canPlan } from "@/lib/planning-completion";
import { OfficialTimetable } from "@/components/features/official-timetable";
import { OfficialCurriculum, OfficialSchedule } from "@/components/features/school-plan-readers";
const sections: Record<string, string> = {
  home: "홈",
  curriculum: "교육과정",
  calendar: "학사일정",
  plans: "업무계획",
  tasks: "나의 할 일",
  timetable: "시간표",
  "lesson-operations": "수업 운영",
  teaching: "수업·평가",
  teachers: "교직원 관리",
  notifications: "알림",
  settings: "학교 설정",
};
export function WorkspaceApp({
  context: c,
  section,
  today,
  initialCohort,
  initialScheduleDate,
  initialSchedulePeriod,
  initialQuickAdd,
  initialWorkItem,
  initialSubmissionCourse,
  initialStaffAccounts = false,
  management = false,
  teachingManage = false,
  sharedPlansManage = false,
  homePublicData,
  planOverview,
  operationAudit,
}: {
  context: Context;
  section: string;
  today: string;
  initialCohort?: string;
  initialScheduleDate?: string;
  initialSchedulePeriod?: string;
  initialQuickAdd?: boolean;
  initialWorkItem?: string;
  initialSubmissionCourse?: string;
  initialStaffAccounts?: boolean;
  management?: boolean;
  teachingManage?: boolean;
  sharedPlansManage?: boolean;
  homePublicData?: ReactNode;
  planOverview?: PlanOverviewRow[];
  operationAudit?: AuditCheck[];
}) {
  const router = useRouter();
  const compact = useCompactWorkspace();
  const desktopOnly = desktopOnlyWorkspace(section,management,teachingManage);
  const [modal, setModal] = useState<"school" | "profile" | "menu" | "notifications" | null>(
    null,
  );
  const menuTrigger = useRef<HTMLButtonElement>(null);
  const [error, setError] = useState("");
  const [assignedCollapsed, setAssignedCollapsed] = useState(false);
  const changes = usePublishedChanges(c);
  const unreadCount = (c.operations?.notifications ?? []).filter((item) => !item.read_at).length + changes.items.length + (c.teachingDeadlines?.alerts.length ?? 0);
  const [editorDirty, setDirty] = useState(false);
  useEditGuard("workspace-editor", editorDirty);
  const dirty = useDeviceDirty();
  const [signingOut, setSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState("");
  const base = `/app/${c.workspace.id}`;
  const schoolAdmin = c.role === "admin";
  const staffingAccess = schoolAdmin || canPlan(c, "staffing");
  const sharedPlan = ["calendar", "plans", "curriculum", "timetable"].includes(section);
  const visibleSection = (id: string) =>
    schoolMenuVisible(c.workspace.hidden_menus,id) && (id === "settings" ? schoolAdmin : id === "teachers" ? staffingAccess : true);
  const activeYearId = c.year?.id;
  const suffix = c.year ? `?year=${c.year.year}` : "";
  const manageSuffix = `${suffix}${suffix ? "&" : "?"}view=manage`;
  const assignedItems = [
    { id: "curriculum", label: "교육과정 편성", icon: BookOpenCheck, domain: "curriculum" },
    { id: "calendar", label: "학사일정 편성", icon: CalendarPlus, domain: "calendar" },
    { id: "teachers", label: "교직원 관리", icon: menuIcons.teachers, domain: "staffing" },
    { id: "timetable", label: "시간표 편성", icon: TableProperties, domain: "timetable" },
    { id: "lesson-operations", label: "수업 운영", icon: menuIcons.timetable, domain: "timetable" },
    { id: "teaching", label: "수업·평가 관리", icon: ClipboardCheck, domain: "assessment" },
  ] as const;
  const primary = [
    { id: "home", label: "홈", icon: menuIcons.home },
    { id: "curriculum", label: "교육과정", icon: menuIcons.curriculum },
    { id: "calendar", label: sections.calendar, icon: menuIcons.calendar },
    { id: "plans", label: sections.plans, icon: menuIcons.plans },
    { id: "tasks", label: sections.tasks, icon: menuIcons.tasks },
    { id: "timetable", label: sections.timetable, icon: menuIcons.timetable },
    { id: "teaching", label: sections.teaching, icon: menuIcons.teaching },
  ].filter(({ id }) => visibleSection(id));
  const assigned = assignedItems.filter(({ id, domain }) => visibleSection(id) && (schoolAdmin || canPlan(c, domain)));
  const assignedHref = (id: string) => `${base}/${id}${id === "teachers" ? suffix : manageSuffix}`;
  const assignedActive = (id: string) => assigned.some(item => item.id === id) && section === id && (id === "teachers" ? staffingAccess : id === "teaching" ? teachingManage && (schoolAdmin || canPlan(c, "assessment")) : !!management);
  const commonActive = (id: string) => section === id && !assignedActive(id);
  useEffect(() => {
    void beginDraftSession(c.userId).catch(() =>
      setError(
        "기기 임시 초안을 정리하지 못했습니다. 공용 기기에서는 브라우저의 사이트 데이터를 정리해 주세요.",
      ),
    );
  }, [c.userId]);
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    void navigator.serviceWorker
      .getRegistration()
      .then(async (r) => {
        const sub = await r?.pushManager?.getSubscription();
        if (sub) {
          const result = await detachPreviousPushAccount(sub.toJSON());
          if (!result.ok) setError(result.error);
        }
      })
      .catch(() => setError("기기의 알림 연결 확인에 실패했습니다."));
  }, [c.userId]);
  function allowNavigation() {
    return (
      !dirty ||
      window.confirm(
        "저장하지 않은 변경사항이 있습니다. 변경 내용을 버리고 이동할까요?",
      )
    );
  }
  function navigate(path: string) {
    if (allowNavigation()) {
      setDirty(false);
      router.push(path);
      return true;
    }
    return false;
  }
  useEffect(() => {
    if (!dirty) return;
    const handler = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [dirty]);
  useEffect(() => {
    if (!activeYearId || dirty) return;
    const refresh = () => {
      if (document.visibilityState === "visible" && navigator.onLine)
        router.refresh();
    };
    const interval = window.setInterval(refresh, 30000);
    window.addEventListener("online", refresh);
    window.addEventListener("pageshow", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener("online", refresh);
      window.removeEventListener("pageshow", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [router, section, activeYearId, dirty]);
  const mobileItems = [
    { id: "home", label: "홈", icon: menuIcons.home },
    { id: "calendar", label: "학사일정", icon: menuIcons.calendar },
    { id: "plans", label: sections.plans, icon: menuIcons.plans },
    { id: "timetable", label: "시간표", icon: menuIcons.timetable },
  ].filter(({id})=>visibleSection(id));
  const menuIndex=mobileItems.length;
  const commonNavIndex=mobileItems.findIndex(item=>commonActive(item.id));
  const mobileNavIndex=modal==="menu"||commonNavIndex<0?menuIndex:commonNavIndex;
  const renderMobileNav = (inMenu: boolean) => (
      <nav className={`mobile-bottom-nav no-print${inMenu ? " mobile-menu-bottom-nav" : ""}`} aria-label="모바일 주요 메뉴" style={{gridTemplateColumns:`repeat(${mobileItems.length+1}, minmax(0, 1fr))`}}>
        <MobileNavIndicator index={inMenu ? menuIndex : mobileNavIndex} count={mobileItems.length+1} workspaceId={c.workspace.id} persist={!inMenu}/>
        {mobileItems.map(({ id, label, icon: Icon }) => (
          <Link
            data-guarded-navigation
            key={id}
            href={`${base}/${id}${suffix}`}
            aria-current={!inMenu && modal !== "menu" && commonActive(id) ? "page" : undefined}
            onClick={(e) => {
              if (!allowNavigation()) e.preventDefault();
              else { setDirty(false); if (inMenu) setModal(null); }
            }}
          >
            <Icon />
            <span>{label}</span>
          </Link>
        ))}
        <button
          ref={inMenu ? undefined : menuTrigger}
          type="button"
          onClick={() => setModal(inMenu ? null : "menu")}
          aria-haspopup="dialog"
          aria-expanded={modal === "menu"}
          data-menu-active={inMenu || mobileNavIndex === menuIndex ? "" : undefined}
        >
          <menuIcons.menu aria-hidden="true" />
          <span>전체 메뉴</span>
        </button>
      </nav>
  );
  const menuGroups = [
    { title: "학교 업무", items: [{ id: "tasks", icon: menuIcons.tasks }, { id: "curriculum", icon: menuIcons.curriculum }, { id: "teaching", icon: menuIcons.teaching }, { id: "notifications", icon: menuIcons.notifications }].map(item => ({ ...item, label: sections[item.id], assigned: false })) },
  ];
  return (
    <div className="app-shell">
      <header className="app-header no-print">
        <div className="header-inner">
          <Brand />
          <div className="workspace-pickers">
            <span className="mobile-school-title" aria-hidden="true"><span>{c.workspace.name}</span><ChevronDown size={14} /></span>
            <label className="sr-only" htmlFor="workspace-picker">
              작업공간 선택
            </label>
            <select
              id="workspace-picker"
              value={c.workspace.id}
              onChange={(e) => navigate(`/app/${e.target.value}/home`)}
            >
              {c.workspaces.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name}
                </option>
              ))}
            </select>
          </div>
          {compact === false && <MenuFinder navigate={navigate} items={[
            ...primary.map(item => ({
              ...item, group: "일반 업무", href: base + "/" + item.id + suffix, current: commonActive(item.id),
            })),
            ...assigned.map(item => ({
              ...item, group: "담당 업무", href: assignedHref(item.id), current: assignedActive(item.id),
            })),
            ...["notifications", "settings"].filter(visibleSection).map(id => ({
              label: sections[id], icon: id === "notifications" ? Bell : Settings2,
              group: "학교", href: base + "/" + id + suffix, current: section === id,
            })),
          ]}/>}
          <div className="workspace-actions">
            <Button variant="ghost" onClick={() => setModal("school")}>
              <Plus />
              학교 만들기
            </Button>
            {schoolAdmin && <Button
              variant="ghost"
              aria-label="학교 설정"
              className={section === "settings" ? "selected" : ""}
              aria-current={section === "settings" ? "page" : undefined}
              onClick={() => navigate(`${base}/settings${suffix}`)}
            >
              <Settings2 />
              <span className="desktop-label">설정</span>
            </Button>}
          </div>
          <div className="header-right">
            <Button variant="ghost" size="icon" className="header-notification-trigger"
              aria-label={unreadCount ? `알림 (${unreadCount}개 읽지 않음)` : "알림"}
              aria-haspopup="dialog" aria-expanded={modal === "notifications"}
              onClick={() => setModal("notifications")}>
              <Bell aria-hidden="true" />
              {unreadCount > 0 && <span className="header-notification-count" aria-hidden="true">{unreadCount > 99 ? "99+" : unreadCount}</span>}
            </Button>
            <button
              className="profile-trigger"
              aria-label="내 프로필"
              onClick={() => { setSignOutError(""); setModal("profile"); }}
            >
              <span className="avatar">
                {c.profile.display_name.slice(0, 1)}
              </span>
              <span>
                {c.profile.display_name}
                <small>{roles[c.role]}</small>
              </span>
            </button>
          </div>
        </div>
      </header>
      <nav className="main-nav no-print" aria-label="주요 메뉴">
        <div className="workspace-nav-groups">
        <div className="nav-inner" data-arrow-axis="layout">
          {primary.map(({ id, label, icon: Icon }) => (
              <Link
                data-guarded-navigation
                key={id}
                href={`${base}/${id}${suffix}`}
                className={`nav-item ${commonActive(id) ? "active" : ""}`}
                aria-current={commonActive(id) ? "page" : undefined}
                onClick={(e) => {
                  if (!allowNavigation()) e.preventDefault();
                  else setDirty(false);
                }}
              >
                <Icon size={17} />
                {label}
              </Link>
            ),
          )}
        </div>
        {assigned.length > 0 && <div className="nav-inner assigned-nav" data-collapsed={assignedCollapsed ? "" : undefined} data-arrow-axis="layout" role="group" aria-label="담당 업무">
          <button type="button" className="assigned-nav-label assigned-nav-toggle" aria-expanded={!assignedCollapsed} onClick={() => setAssignedCollapsed(value => !value)}>
            담당 업무 <ChevronDown size={14} aria-hidden="true" />
          </button>
          {!assignedCollapsed && assigned.map(({ id, label, icon: Icon }) => <Link key={id} data-guarded-navigation href={assignedHref(id)}
            className={`nav-item ${assignedActive(id) ? "active" : ""}`}
            aria-current={assignedActive(id) ? "page" : undefined}
            onClick={(event) => { if (!allowNavigation()) event.preventDefault(); else setDirty(false); }}>
            <Icon size={17} />{label}
          </Link>)}
        </div>}
        </div>
      </nav>
      {renderMobileNav(false)}
      <main key={`${c.workspace.id}:${section}`} id="main-content" className="workspace-content workspace-motion-enter"
        data-surface={section === "settings" ? "form" : "wide"} data-section={section}>
        <Notice message={error} error />
        <LessonReminder context={c} showErrors={section === "notifications"} />
        {desktopOnly && compact !== false && <section className="mobile-desktop-only-notice" aria-label="PC 전용 기능"><Monitor aria-hidden="true" size={40}/><h1>PC에서 이용해 주세요</h1><p>{sections[section]} 기능은 PC에서 이용할 수 있습니다.</p><Button asChild variant="outline"><Link data-guarded-navigation href={`${base}/${["calendar","curriculum","timetable","teaching"].includes(section)?section:"home"}${suffix}`} onClick={e=>{if(!allowNavigation())e.preventDefault();else setDirty(false);}}>{["calendar","curriculum","timetable","teaching"].includes(section)?"조회 화면으로 이동":"홈으로 이동"}</Link></Button></section>}
        {(!desktopOnly || compact === false || editorDirty || dirty) && <div className={"workspace-route-content"+(desktopOnly?" desktop-workspace-content":"")}>
        {sharedPlan && !management && <h1 className="sr-only">{sharedPlansManage ? "업무계획 관리" : sections[section]}</h1>}
        {section === "teachers" ? (
          <Staffing context={c} onDirtyChange={setDirty} initialAccounts={initialStaffAccounts} />
        ) : null}
        {section === "notifications" && (
          <div className="notifications-layout">
            <NotificationCenter context={c} changes={changes} />
            <section className="notifications-settings" aria-label="알림 설정">
              <h2>알림 설정</h2>
              <LessonReminderSettings workspaceId={c.workspace.id} userId={c.userId} />
              <ServerPush context={c} />
              <PwaInstallPanel />
            </section>
          </div>
        )}
        {section === "home" ? <Dashboard context={c} today={today} publicData={homePublicData} /> : null}
        {section === "tasks" && <MyTasks key={c.taskFocus?.id ?? c.taskFocus?.source} context={c} today={today} standalone />}
        {section === "calendar" && management ? (
          <AcademicCalendar
            workspaceHidden={compact === true}
            key={`${c.workspace.id}-${c.year?.id}`}
            context={c}
            onDirtyChange={setDirty}
            today={today}
            relatedTools={c.year && <ActivityRequests context={c} today={today} />}
          />
        ) : null}
        {section === "calendar" && !management && <>
          <OfficialSchedule key={`${c.year?.id}:calendar:${initialScheduleDate ?? ""}`} context={c} today={today} initialDate={initialScheduleDate} initialPeriod={initialSchedulePeriod} activityTools={<ActivityRequests context={c} today={today} embedded personal />} />
        </>}
        {(section === "timetable" || section === "lesson-operations") && management ? (
          <Timetable
            key={c.workspace.id + "-" + c.year?.id + "-" + section}
            context={c}
            operations={section === "lesson-operations"}
            initialDate={initialScheduleDate}
            onDirtyChange={setDirty}
            summaryTools={section === "lesson-operations" ? <LessonLedger context={c} today={today} standalone /> : undefined}
          />
        ) : null}
        {section === "timetable" && !management && <>
          <OfficialTimetable key={`${c.year?.id}:timetable:${initialScheduleDate ?? ""}`} context={c} today={today} initialDate={initialScheduleDate} />
        </>}
        {section === "plans" && management ? (
          <WorkPlans
            key={`${c.workspace.id}-${c.year?.id}`}
            context={c}
            today={today}
            initialDate={initialScheduleDate}
            initialQuickAdd={initialQuickAdd}
            onDirtyChange={setDirty}
          />
        ) : null}
        {section === "plans" && !management && <OfficialSchedule key={`${c.year?.id}:plans:${initialScheduleDate ?? ""}:${initialWorkItem ?? ""}:${initialQuickAdd ? "quick" : "normal"}:${sharedPlansManage ? "manage" : "reader"}`} context={c} today={today} initialDate={initialScheduleDate} initialPeriod={initialSchedulePeriod} initialWorkItem={initialWorkItem} initialQuickAdd={initialQuickAdd} work workManagement={sharedPlansManage} />}
        {section === "curriculum" && management ? (
          <Curriculum
            context={c}
            initialCohort={initialCohort}
            onDirtyChange={setDirty}
          />
        ) : null}
        {section === "curriculum" && !management && <OfficialCurriculum context={c} />}
        {section === "settings" && schoolAdmin ? (
          <>
            <SchoolSettings
              key={`${c.year?.id}-${c.year?.version}`}
              context={c}
              overview={c.year ? <>{planOverview && <PlanOverview rows={planOverview} workspaceId={c.workspace.id} year={c.year.year} />}{operationAudit && <OperationAudit rows={operationAudit} workspaceId={c.workspace.id} year={c.year.year} />}{!planOverview && !operationAudit && <p role="status">계획 수립 및 점검 자료를 불러오지 못했습니다.</p>}</> : undefined}
              installPanel={<PwaInstallPanel />}
            />
          </>
        ) : null}
        {section === "teaching" && <TeachingModule key={`${c.year?.id ?? "no-year"}:${initialSubmissionCourse ?? ""}:${teachingManage ? "manage" : "personal"}`} context={c} onDirtyChange={setDirty} initialSubmissionCourse={initialSubmissionCourse} initialManage={teachingManage} readOnly={compact !== false} />}
        </div>}
      </main>

      <Modal open={modal === "notifications"} onOpenChange={(v) => !v && setModal(null)}
        title="알림" description="새로운 학교 알림을 확인하세요.">
        <NotificationCenter context={c} changes={changes} onNavigate={() => {
          if (!allowNavigation()) return false;
          setDirty(false);
          setModal(null);
          return true;
        }} />
        <div className="notification-popup-footer">
          <Button variant="outline" onClick={() => {
            if (!allowNavigation()) return;
            setModal(null);
            navigate(`${base}/notifications${suffix}`);
          }}>알림 설정</Button>
        </div>
      </Modal>
      <Dialog open={modal === "menu"} onOpenChange={(open) => { if (!open) setModal(null); }}>
        <DialogContent className="edu-dialog mobile-menu-sheet" showCloseButton={false}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            requestAnimationFrame(() => {
              if (!document.querySelector('[data-slot="dialog-content"][data-state="open"]')) menuTrigger.current?.focus();
            });
          }}>
          <header className="mobile-menu-header">
            <span className="mobile-menu-handle" aria-hidden="true" />
            <div className="mobile-menu-title-row">
              <DialogTitle>전체 메뉴</DialogTitle>
              <DialogClose asChild><Button type="button" variant="ghost" size="icon" aria-label="닫기"><X /></Button></DialogClose>
            </div>
            <DialogDescription>
              <strong>{c.workspace.name}</strong>
              <span>{c.profile.display_name} · {roles[c.role]}</span>
            </DialogDescription>
          </header>
          <div className="edu-dialog-body mobile-menu-body">
            <nav aria-label="추가 기능" className="mobile-menu-groups">
              {menuGroups.map(({ title, items }) => {
                const visible = items.filter(({ id, assigned: isAssigned }) => visibleSection(id) && mobileWorkspaceMenuVisible(id,isAssigned));
                return visible.length > 0 && <section className="mobile-menu-group" key={title}>
                  <h3>{title}</h3>
                  <div className="mobile-menu-tiles">
                    {visible.map(({ id, label, assigned: isAssigned, icon: Icon }) => <Link
                      data-guarded-navigation key={id} href={isAssigned ? assignedHref(id) : `${base}/${id}${suffix}`}
                      aria-current={(isAssigned ? assignedActive(id) : commonActive(id)) ? "page" : undefined}
                      onClick={(event) => {
                        if (!allowNavigation()) event.preventDefault();
                        else { setDirty(false); setModal(null); }
                      }}>
                      <span className="mobile-menu-tile-icon"><Icon aria-hidden="true" />
                        {id === "notifications" && unreadCount > 0 && <span className="mobile-menu-unread" aria-label={`읽지 않은 알림 ${unreadCount}개`} />}
                      </span>
                      <span>{label}</span>
                    </Link>)}
                  </div>
                </section>;
              })}
            </nav>
            <ThemePreferenceControl compact />
            <div className="mobile-menu-account">
              <button type="button" onClick={() => { setSignOutError(""); setModal("profile"); }}><UserRound aria-hidden="true" /><span>내 프로필</span></button>
              <button type="button" onClick={() => setModal("school")}><School aria-hidden="true" /><span>학교 만들기</span></button>
            </div>
          </div>
          {renderMobileNav(true)}
        </DialogContent>
      </Dialog>
      <Modal
        open={modal === "school"}
        onOpenChange={(v) => !v && setModal(null)}
        title="학교 작업공간 만들기"
        description="학교의 교육과정과 일정을 함께 관리할 공간을 개설합니다."
      >
        <CreateSchoolForm onDone={() => setModal(null)} />
      </Modal>
      <Modal
        open={modal === "profile"}
        onOpenChange={(v) => !v && setModal(null)}
        title="내 프로필"
        description="이름과 로그인 후 기본 작업공간을 설정합니다."
      >
        <ProfileForm context={c} />
        <ThemePreferenceControl />
        <div className="profile-actions">
            <Notice message={signOutError} error />
            <button
              className="profile-sign-out"
              aria-label="로그아웃"
              disabled={signingOut}
              onClick={async () => {
                if (!allowNavigation()) return;
                setSignOutError("");
                setSigningOut(true);
                try {
                  const subscription = await (
                    await navigator.serviceWorker?.getRegistration()
                  )?.pushManager?.getSubscription();
                  const result = await logout(
                    deviceId(),
                    subscription?.endpoint ?? null,
                  );
                  if (result.ok) {
                    try {
                      await clearDeviceData();
                    } catch (e) {
                      window.alert(
                        e instanceof Error
                          ? e.message
                          : "로그아웃했습니다. 공용 기기에서는 사이트 데이터를 정리해 주세요.",
                      );
                    }
                    setDirty(false);
                    router.replace("/login");
                    router.refresh();
                  } else setSignOutError(result.error);
                } catch {
                  setSignOutError("로그아웃하지 못했습니다. 다시 시도해 주세요.");
                } finally {
                  setSigningOut(false);
                }
              }}
            >
              <LogOut size={17} aria-hidden="true" /> 로그아웃
            </button>
        </div>
      </Modal>
    </div>
  );
}
