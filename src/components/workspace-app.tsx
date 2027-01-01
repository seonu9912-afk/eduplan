"use client";
import { Dialog as AccountDialog } from "radix-ui";
import { UserRound, LayoutDashboard, Link2 } from "lucide-react";
import dynamic from "next/dynamic";
import { ContentSkeleton } from "@/components/ui/content-skeleton";
import { WorkspaceHeaderNav } from "@/components/ui/workspace-header-nav";
import { SchoolSwitcher } from "@/components/ui/school-switcher";
import { menuIcons } from "@/components/ui/menu-icons";
import { desktopOnlyWorkspace, useCompactWorkspace } from "@/lib/mobile-workspace";
import { PwaInstallPanel } from "@/components/pwa/pwa-provider";
import {
  useDeviceDirty,
  useEditGuard,
  clearDeviceData,
  clearDeviceDirty,
  deviceId,
} from "@/lib/device-session";
import { alertDialog, confirmDialog } from "@/components/ui/feedback-dialog";
import { beginDraftSession } from "@/lib/draft-storage";
import { MERGE_PREFERENCE_OPTIONS, useMergePreference, type MergePreference } from "@/lib/merge-preference";
const NotificationCenter = dynamic(
  () =>
    import("@/components/features/notification-center").then(
      (m) => m.NotificationCenter,
    ),
  { loading: () => <ContentSkeleton label="알림을 불러오는 중…" rows={3} /> },
);
import { useNotificationFeed } from "@/components/features/published-changes";
const ServerPush = dynamic(
  () => import("@/components/features/server-push").then((m) => m.ServerPush),
  { loading: () => null },
);
const ActivityRequests = dynamic(
  () => import("@/components/features/activity-requests").then(m => m.ActivityRequests),
  { loading: () => <ContentSkeleton label="화면을 불러오는 중…" rows={3} /> },
);
const LessonLedger = dynamic(
  () => import("@/components/features/lesson-ledger").then(m => m.LessonLedger),
  { loading: () => <ContentSkeleton label="화면을 불러오는 중…" rows={3} /> },
);
import { LessonReminder } from "@/components/features/lesson-reminder";
const LessonReminderSettings = dynamic(
  () =>
    import("@/components/features/lesson-reminder-settings").then(
      (m) => m.LessonReminderSettings,
    ),
  { loading: () => null },
);
const PersonalLinkEditorModal = dynamic(
  () =>
    import("@/components/features/personal-link-modals").then(
      (m) => m.PersonalLinkEditorModal,
    ),
  { loading: () => null },
);
const PersonalLinkManagerModal = dynamic(
  () =>
    import("@/components/features/personal-link-modals").then(
      (m) => m.PersonalLinkManagerModal,
    ),
  { loading: () => null },
);
const TimetableLab = dynamic(
  () => import("@/components/features/lab/timetable-lab").then((m) => m.TimetableLab),
  { loading: () => <ContentSkeleton label="실험실 여는 중…" rows={4} /> },
);
const StaffLab = dynamic(
  () => import("@/components/features/lab/staff-lab").then((m) => m.StaffLab),
  { loading: () => <ContentSkeleton label="실험실 여는 중…" rows={4} /> },
);
const Staffing = dynamic(
  () => import("@/components/features/staffing").then((m) => m.Staffing),
  { loading: () => <ContentSkeleton label="화면을 불러오는 중…" rows={3} /> },
);
const TeachingModule = dynamic(
  () => import("@/components/features/teaching").then((m) => m.TeachingModule),
  { loading: () => <ContentSkeleton label="화면을 불러오는 중…" rows={3} /> },
);
const AcademicCalendar = dynamic(
  () =>
    import("@/components/features/academic-calendar").then(
      (m) => m.AcademicCalendar,
    ),
  { loading: () => <ContentSkeleton label="화면을 불러오는 중…" rows={3} /> },
);
const Timetable = dynamic(
  () => import("@/components/features/timetable").then((m) => m.Timetable),
  { loading: () => <ContentSkeleton label="화면을 불러오는 중…" rows={3} /> },
);
const WorkPlans = dynamic(
  () => import("@/components/features/work-plans").then((m) => m.WorkPlans),
  { loading: () => <ContentSkeleton label="화면을 불러오는 중…" rows={3} /> },
);
import Link from "next/link";
import { useEffect, useMemo, useRef, useState, useTransition, type ReactNode } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Bell,
  ExternalLink,
  LogOut,
  Monitor,
  Plus,
  Settings,
  Settings2,
} from "lucide-react";
import { Brand } from "@/components/brand";
import { ThemePreferenceControl } from "@/components/theme-preference";
import { Button } from "@/components/ui/button";
import { MobileNavIndicator } from "@/components/ui/mobile-nav-indicator";
import { Modal, ModalHeader, Notice } from "@/components/common";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import "@/app/mobile-menu.css";
import "@/app/workspace-design.css";
const CreateSchoolForm = dynamic(
  () =>
    import("@/components/features/workspace-forms").then(
      (m) => m.CreateSchoolForm,
    ),
  { loading: () => <ContentSkeleton label="불러오는 중…" rows={2} /> },
);
const ProfileForm = dynamic(
  () =>
    import("@/components/features/workspace-forms").then((m) => m.ProfileForm),
  { loading: () => <ContentSkeleton label="불러오는 중…" rows={2} /> },
);
const Dashboard = dynamic(
  () => import("@/components/features/dashboard").then((m) => m.Dashboard),
  { loading: () => <ContentSkeleton label="홈 화면을 불러오는 중…" rows={4} /> },
);
const MyTasks = dynamic(
  () => import("@/components/features/my-tasks").then((m) => m.MyTasks),
  { loading: () => <ContentSkeleton label="할 일을 불러오는 중…" rows={3} /> },
);
const Curriculum = dynamic(
  () => import("@/components/features/curriculum").then((m) => m.Curriculum),
  { loading: () => <ContentSkeleton label="화면을 불러오는 중…" rows={3} /> },
);
const SchoolSettings = dynamic(
  () => import("@/components/features/settings").then(m => m.SchoolSettings),
  { loading: () => <ContentSkeleton label="화면을 불러오는 중…" rows={3} /> },
);
const PlanOverview = dynamic(
  () => import("@/components/features/plan-overview").then(m => m.PlanOverview),
  { loading: () => <ContentSkeleton label="화면을 불러오는 중…" rows={3} /> },
);
const OperationAudit = dynamic(
  () => import("@/components/features/operation-audit").then(m => m.OperationAudit),
  { loading: () => <ContentSkeleton label="화면을 불러오는 중…" rows={3} /> },
);
import type { AuditCheck } from "@/lib/operation-audit";
import type { PlanOverviewRow } from "@/lib/plan-overview";
import { detachPreviousPushAccount } from "@/app/push-actions";
import { logout } from "@/app/actions";
import { roles } from "@/lib/domain";
import type { Context } from "@/lib/models";
import {
  resolveSchoolNavigation,
  type UserMenuLinkRecord,
} from "@/lib/school-menu";
const OfficialTimetable = dynamic(
  () => import("@/components/features/official-timetable").then(m => m.OfficialTimetable),
  { loading: () => <ContentSkeleton label="화면을 불러오는 중…" rows={3} /> },
);
const OfficialCurriculum = dynamic(
  () => import("@/components/features/school-plan-readers").then(m => m.OfficialCurriculum),
  { loading: () => <ContentSkeleton label="교육과정표를 불러오는 중…" rows={3} /> },
);
const OfficialSchedule = dynamic(
  () => import("@/components/features/school-plan-readers").then(m => m.OfficialSchedule),
  { loading: () => <ContentSkeleton label="일정을 불러오는 중…" rows={3} /> },
);

// On an actual menu selection, overlap the reader JS with the authorized
// navigation request. Never prefetch school records, drafts or editor chunks.
function warmReader(path: string) {
  const url = new URL(path, window.location.href);
  if (url.searchParams.get("view") === "manage") return;
  switch (url.pathname.split("/").at(-1)) {
    case "home": return import("@/components/features/dashboard");
    case "plans":
    case "calendar":
    case "curriculum": return import("@/components/features/school-plan-readers");
    case "timetable": return import("@/components/features/official-timetable");
    case "tasks": return import("@/components/features/my-tasks");
  }
}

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
  "lab-staff": "실험실 · 교직원 관리",
  notifications: "알림",
  settings: "학교 설정",
};

const fixedMobileBottomTabs = [
  { id: "home", label: "홈", icon: menuIcons.home },
  { id: "plans", label: "일정", icon: menuIcons.calendar },
  { id: "timetable", label: "시간표", icon: menuIcons.timetable },
  { id: "tasks", label: "할 일", icon: menuIcons.tasks },
] as const;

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
  homeWeather,
  homeMeal,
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
  homeWeather?: ReactNode;
  homeMeal?: ReactNode;
  planOverview?: PlanOverviewRow[];
  operationAudit?: AuditCheck[];
}) {
  const router = useRouter();
  const compact = useCompactWorkspace();
  const desktopOnly = desktopOnlyWorkspace(section, management, teachingManage);
  const [modal, setModal] = useState<
    "school" | "account" | "preferences" | "profile" | "menu" | "notifications" | null
  >(null);
  const [personalLinkEditor, setPersonalLinkEditor] = useState<{
    defaultGroupId: string | null;
    editing: UserMenuLinkRecord | null;
  } | null>(null);
  const [personalLinkManagerFilter, setPersonalLinkManagerFilter] = useState<
    string | null
  >(null);
  const [selectedMobileGroupId, setSelectedMobileGroupId] = useState<string | null>(
    null,
  );
  const menuTrigger = useRef<HTMLButtonElement>(null);
  const [error, setError] = useState("");
  const feed = useNotificationFeed(c);
  const unreadCount = feed.unread.size;
  const [editorDirty, setDirty] = useState(false);
  useEditGuard("workspace-editor", editorDirty);
  const dirty = useDeviceDirty();
  const [signingOut, setSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState("");
  const base = `/app/${c.workspace.id}`;
  const schoolAdmin = c.role === "admin";
  const sharedPlan = ["calendar", "plans", "curriculum", "timetable"].includes(
    section,
  );
  const activeYearId = c.year?.id;
  const suffix = c.year ? `?year=${c.year.year}` : "";

  const schoolNav = useMemo(
    () =>
      resolveSchoolNavigation({
        context: c,
        section,
        management,
        teachingManage,
      }),
    [c, section, management, teachingManage],
  );

  // Virtual group only. Never serialize it into the school's editable menu.
  const labCounts=useMemo(()=>[1,2,3].map(g=>c.classes.filter(x=>x.grade===g).length),[c.classes]);
  const labMode=useSearchParams()?.get("lab");
  const curriculumLab=labMode==="curriculum";
  const timetableLab=labMode==="timetable-plan"||labMode==="timetable-manage";
  const resolvedNav = useMemo(() => {
    if (!schoolAdmin) return schoolNav;
    const active = section === "lab-staff";
    const lab: (typeof schoolNav.groups)[number] = {
      id: "lab", slug: null, name: "실험실", active, personalLinks: [],
      items: [{
        id: "lab-staff", itemType: "feature", label: "교직원 관리",
        href: base + "/lab-staff" + suffix, active:active&&!curriculumLab&&!timetableLab, desktopOnly: false, isAssigned: false,
      },{
        id:"lab-curriculum", itemType:"feature", label:"교육과정 편성",
        href:base+"/lab-staff"+(suffix?suffix+"&":"?")+"lab=curriculum", active:active&&curriculumLab,desktopOnly:false,isAssigned:false,
      },{
        id:"lab-timetable-plan", itemType:"feature", label:"시간표 편성",
        href:base+"/lab-staff"+(suffix?suffix+"&":"?")+"lab=timetable-plan", active:active&&labMode==="timetable-plan",desktopOnly:false,isAssigned:false,
      },{
        id:"lab-timetable-manage", itemType:"feature", label:"시간표 관리",
        href:base+"/lab-staff"+(suffix?suffix+"&":"?")+"lab=timetable-manage", active:active&&labMode==="timetable-manage",desktopOnly:false,isAssigned:false,
      }],
    };
    return { ...schoolNav, groups: [...schoolNav.groups, lab] };
  }, [schoolAdmin, schoolNav, section, base, suffix,curriculumLab,timetableLab,labMode]);

  const activeMobileGroup = useMemo(() => {
    if (selectedMobileGroupId) {
      const picked = resolvedNav.groups.find((g) => g.id === selectedMobileGroupId);
      if (picked) return picked;
    }
    return (
      resolvedNav.groups.find((g) => g.active) ?? resolvedNav.groups[0] ?? null
    );
  }, [resolvedNav.groups, selectedMobileGroupId]);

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

  function confirmLeave() {
    if (!dirty) return Promise.resolve(true);
    return confirmDialog({
      title: "작성 중인 내용을 버리고 이동할까요?",
      description: "저장하지 않은 변경 사항은 사라집니다.",
      confirmLabel: "이동",
      cancelLabel: "취소",
      tone: "destructive",
    });
  }

  const [navigating, startNavigation] = useTransition();
  function push(path: string) {
    void warmReader(path)?.catch(() => { /* Next retries when the view mounts. */ });
    startNavigation(() => router.push(path));
  }

  function navigate(path: string) {
    if (!dirty) {
      setDirty(false);
      push(path);
      return true;
    }
    void confirmLeave().then((confirmed) => {
      if (!confirmed) return;
      setDirty(false);
      clearDeviceDirty();
      push(path);
    });
    return false;
  }

  function guardLink(
    event: React.MouseEvent<HTMLAnchorElement>,
    afterConfirm?: () => void,
  ) {
    const href = event.currentTarget.getAttribute("href");
    if (!href || event.defaultPrevented || event.button !== 0 || event.metaKey ||
        event.ctrlKey || event.shiftKey || event.altKey || event.currentTarget.target === "_blank") return false;
    event.preventDefault();
    if (!dirty) {
      afterConfirm?.();
      push(href);
      return true;
    }
    void confirmLeave().then((confirmed) => {
      if (!confirmed) return;
      setDirty(false);
      clearDeviceDirty();
      afterConfirm?.();
      push(href);
    });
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
    // The home refresh hook already owns focus, reconnect and date rollover.
    if (!activeYearId || dirty || (section === "home" && (homeWeather || homeMeal))) return;
    let lastRefreshAt = Date.now();
    const MIN_REFRESH_GAP_MS = 120_000;
    const IDLE_REFRESH_MS = 300_000;
    const refresh = (force = false) => {
      if (document.visibilityState !== "visible" || !navigator.onLine) return;
      const now = Date.now();
      if (!force && now - lastRefreshAt < MIN_REFRESH_GAP_MS) return;
      lastRefreshAt = now;
      router.refresh();
    };
    const onResume = () => refresh(false);
    const onOnline = () => refresh(true);
    const interval = window.setInterval(() => refresh(false), IDLE_REFRESH_MS);
    window.addEventListener("online", onOnline);
    window.addEventListener("pageshow", onResume);
    document.addEventListener("visibilitychange", onResume);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener("online", onOnline);
      window.removeEventListener("pageshow", onResume);
      document.removeEventListener("visibilitychange", onResume);
    };
  }, [router, section, activeYearId, dirty, homeWeather, homeMeal]);

  // Fixed 5-item mobile bottom navigation: 홈 / 일정(업무계획) / 시간표 / 할 일 / 메뉴
  const bottomTabActive = (id: (typeof fixedMobileBottomTabs)[number]["id"]) => {
    if (id === "home") return section === "home";
    if (id === "plans") return section === "plans" && !management;
    if (id === "timetable") return section === "timetable" && !management;
    if (id === "tasks") return section === "tasks";
    return false;
  };
  const menuIndex = fixedMobileBottomTabs.length;
  const matchedBottomIndex = fixedMobileBottomTabs.findIndex((item) =>
    bottomTabActive(item.id),
  );
  const mobileNavIndex =
    modal === "menu" || matchedBottomIndex < 0 ? menuIndex : matchedBottomIndex;

  const renderMobileNav = (inMenu: boolean) => (
    <nav
      className={`mobile-bottom-nav no-print${inMenu ? " mobile-menu-bottom-nav" : ""}`}
      aria-label="모바일 주요 메뉴"
      style={{ gridTemplateColumns: "repeat(5, minmax(0, 1fr))" }}
    >
      <MobileNavIndicator
        index={inMenu ? menuIndex : mobileNavIndex}
        count={5}
        workspaceId={c.workspace.id}
        persist={!inMenu}
      />
      {fixedMobileBottomTabs.map(({ id, label, icon: Icon }) => (
        <Link
          data-guarded-navigation
          prefetch={false}
          key={id}
          href={`${base}/${id}${suffix}`}
          aria-current={
            !inMenu && modal !== "menu" && bottomTabActive(id) ? "page" : undefined
          }
          onClick={(e) => {
            guardLink(e, () => {
              if (inMenu) setModal(null);
            });
          }}
        >
          <Icon aria-hidden="true" />
          <span>{label}</span>
        </Link>
      ))}
      <button
        ref={inMenu ? undefined : menuTrigger}
        type="button"
        onClick={() => {
          if (inMenu) {
            setModal(null);
          } else {
            const active = resolvedNav.groups.find((g) => g.active);
            setSelectedMobileGroupId(active?.id ?? resolvedNav.groups[0]?.id ?? null);
            setModal("menu");
          }
        }}
        aria-haspopup="dialog"
        aria-expanded={modal === "menu"}
        data-menu-active={inMenu || mobileNavIndex === menuIndex ? "" : undefined}
      >
        <menuIcons.menu aria-hidden="true" />
        <span>메뉴</span>
      </button>
    </nav>
  );

  const openAddPersonalLink = (groupId: string | null) => {
    setModal(null);
    setPersonalLinkEditor({ defaultGroupId: groupId, editing: null });
  };

  const openManagePersonalLinks = (filter: string) => {
    setModal(null);
    setPersonalLinkManagerFilter(filter);
  };

  const accountButton = (<button
                type="button"
                className="profile-trigger"
                aria-label="내 프로필" aria-haspopup="dialog" aria-expanded={modal === "account"}
                title={`${c.profile.display_name} (${roles[c.role]})`}
                onClick={() => {
                  setSignOutError("");
                  if (compact) setModal("account");
                }}
              >
                <span className="avatar">
                  {c.profile.display_name.slice(0, 1)}
                </span>
                <span className="profile-trigger-meta">
                  {c.profile.display_name}
                  <small>{roles[c.role]}</small>
                </span>
              </button>);
  const accountMenu = (
    <div className="account-options">
      <div className="account-summary">
        <strong>{c.profile.display_name}</strong>
        <small>{c.workspace.name} · {roles[c.role]}</small>
      </div>
      <Button variant="ghost" onClick={()=>setModal("profile")}><UserRound/>내 프로필</Button>
      <Button variant="ghost" onClick={()=>setModal("preferences")}><Settings/>개인 설정</Button>
      <Button variant="ghost" onClick={async()=>{
        if(section !== "home" && !(await confirmLeave()))return;
        setModal(null);
        if(section === "home") {
          window.dispatchEvent(new CustomEvent("eduplan-home-edit"));
        } else {
          setDirty(false);
          clearDeviceDirty();
          try {window.sessionStorage.setItem("eduplan-pending-home-edit","1");} catch { /* optional */ }
          push(base+"/home"+suffix);
        }
      }}><LayoutDashboard/>홈 화면 편집</Button>
      <Button variant="ghost" onClick={()=>openManagePersonalLinks(resolvedNav.unplacedPersonalLinks.length ? "unplaced" : "all")}>
        <Link2/>개인 링크 관리
      </Button>
        <div className="profile-actions">
          <Notice message={signOutError} error />
          <button
            className="profile-sign-out"
            aria-label="로그아웃"
            disabled={signingOut}
            onClick={async () => {
              if (!(await confirmLeave())) return;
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
                    await alertDialog({
                      title: "로그아웃 안내",
                      description:
                        e instanceof Error
                          ? e.message
                          : "로그아웃했습니다. 공용 기기에서는 사이트 데이터를 정리해 주세요.",
                    });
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
    </div>
  );

  return (
    <div className="app-shell">
      <header className="app-header no-print">
        <div className="header-inner">
          <div className="header-left">
            <Brand
              symbolOnly
              href={`${base}/home${suffix}`}
              guarded
              onClick={(e) => {
                guardLink(e);
              }}
            />
            <SchoolSwitcher
              currentWorkspace={c.workspace}
              workspaces={c.workspaces}
              onSelectWorkspace={(workspaceId) =>
                navigate(`/app/${workspaceId}/home`)
              }
              onCreateSchool={() => setModal("school")}
            />
          </div>
          <WorkspaceHeaderNav
            groups={resolvedNav.groups}
            activeKey={`${c.workspace.id}:${section}:${management ? "m" : "r"}:${teachingManage ? "tm" : "tr"}`}
            personalLinksSupported={resolvedNav.config.personalLinksSupported}
            onGuardedNavigate={(e) => guardLink(e)}
            onAddPersonalLink={(groupId) => openAddPersonalLink(groupId)}
            onManagePersonalLinks={(groupId) => openManagePersonalLinks(groupId)}
          />
          <div className="header-utilities">
            <div className="header-right">
              <Button
                variant="ghost"
                size="icon"
                className="header-notification-trigger"
                aria-label={
                  unreadCount ? `알림 (${unreadCount}개 읽지 않음)` : "알림"
                }
                title={
                  unreadCount ? `알림 (${unreadCount}개 읽지 않음)` : "알림"
                }
                aria-haspopup="dialog"
                aria-expanded={modal === "notifications"}
                onClick={() => setModal("notifications")}
              >
                <Bell aria-hidden="true" />
                {unreadCount > 0 && (
                  <span className="header-notification-count" aria-hidden="true">
                    {unreadCount > 99 ? "99+" : unreadCount}
                  </span>
                )}
              </Button>
              {compact ? accountButton : (
                <AccountDialog.Root modal={false} open={modal === "account"} onOpenChange={open=>setModal(old=>open?"account":old==="account"?null:old)}>
                  <AccountDialog.Trigger asChild>{accountButton}</AccountDialog.Trigger>
                  <AccountDialog.Content className="account-popover" aria-describedby={undefined}>
                    <AccountDialog.Title className="sr-only">계정 메뉴</AccountDialog.Title>
                    {accountMenu}
                  </AccountDialog.Content>
                </AccountDialog.Root>
              )}
            </div>
          </div>
        </div>
      </header>
      {renderMobileNav(false)}
      {navigating && <div role="status" className="workspace-route-pending no-print">
        <span className="sr-only">메뉴 이동 중</span>
      </div>}
      <main
        key={`${c.workspace.id}:${section}`}
        id="main-content"
        aria-busy={navigating || undefined}
        className="workspace-content workspace-motion-enter"
        data-surface={section === "settings" ? "form" : "wide"}
        data-section={section}
      >
        <Notice message={error} error />
        <LessonReminder context={c} showErrors={section === "notifications"} />
        {desktopOnly && compact !== false && (
          <section className="mobile-desktop-only-notice" aria-label="PC 전용 기능">
            <Monitor aria-hidden="true" size={40} />
            <h1>PC에서 이용해 주세요</h1>
            <p>{sections[section]} 기능은 PC에서 이용할 수 있습니다.</p>
            <Button asChild variant="outline">
              <Link
                data-guarded-navigation
                href={`${base}/${["calendar", "curriculum", "timetable", "teaching"].includes(section) ? section : "home"}${suffix}`}
                onClick={(e) => {
                  guardLink(e);
                }}
              >
                {["calendar", "curriculum", "timetable", "teaching"].includes(
                  section,
                )
                  ? "조회 화면으로 이동"
                  : "홈으로 이동"}
              </Link>
            </Button>
          </section>
        )}
        {(!desktopOnly || compact === false || editorDirty || dirty) && (
          <div
            className={
              "workspace-route-content" +
              (desktopOnly ? " desktop-workspace-content" : "")
            }
          >
            {sharedPlan && !management && (
              <h1 className="sr-only">
                {sharedPlansManage ? "업무계획 관리" : sections[section]}
              </h1>
            )}
            {section === "lab-staff" && schoolAdmin && (
              timetableLab ? <TimetableLab userId={c.userId} workspaceId={c.workspace.id}
                year={c.year?.year} manage={labMode==="timetable-manage"} /> :
              <StaffLab key={curriculumLab?"curriculum":"staff"} curriculum={curriculumLab}
                counts={labCounts} school={c.workspace.name} year={c.year?.year} userId={c.userId} workspaceId={c.workspace.id}
                yearId={activeYearId ?? "no-year"} onDirtyChange={setDirty} />
            )}
            {section === "teachers" ? (
              <Staffing
                context={c}
                onDirtyChange={setDirty}
                initialAccounts={initialStaffAccounts}
              />
            ) : null}
            {section === "notifications" && (
              <div className="notifications-layout">
                <NotificationCenter context={c} feed={feed} />
                <section id="notification-settings" className="notifications-settings" aria-label="알림 설정">
                  <h2>알림 설정</h2>
                  <LessonReminderSettings
                    workspaceId={c.workspace.id}
                    userId={c.userId}
                  />
                  <ServerPush context={c} />
                  <PwaInstallPanel />
                </section>
              </div>
            )}
            {section === "home" ? (
              <Dashboard
                context={c}
                today={today}
                homeWeather={homeWeather}
                homeMeal={homeMeal}
              />
            ) : null}
            {section === "tasks" && (
              <MyTasks
                key={c.taskFocus?.id ?? c.taskFocus?.source}
                context={c}
                today={today}
                standalone
              />
            )}
            {section === "calendar" && management ? (
              <AcademicCalendar
                workspaceHidden={compact === true}
                key={`${c.workspace.id}-${c.year?.id}`}
                context={c}
                onDirtyChange={setDirty}
                today={today}
                relatedTools={
                  c.year && <ActivityRequests context={c} today={today} />
                }
              />
            ) : null}
            {section === "calendar" && !management && (
              <OfficialSchedule
                key={`${c.year?.id}:calendar:${initialScheduleDate ?? ""}`}
                context={c}
                today={today}
                initialDate={initialScheduleDate}
                initialPeriod={initialSchedulePeriod}
                activityTools={
                  <ActivityRequests context={c} today={today} embedded personal />
                }
              />
            )}
            {(section === "timetable" || section === "lesson-operations") &&
            management ? (
              <Timetable
                key={c.workspace.id + "-" + c.year?.id + "-" + section}
                context={c}
                operations={section === "lesson-operations"}
                initialDate={initialScheduleDate}
                onDirtyChange={setDirty}
                summaryTools={
                  section === "lesson-operations" ? (
                    <LessonLedger context={c} today={today} standalone />
                  ) : undefined
                }
              />
            ) : null}
            {section === "timetable" && !management && (
              <OfficialTimetable
                key={`${c.year?.id}:timetable:${initialScheduleDate ?? ""}`}
                context={c}
                today={today}
                initialDate={initialScheduleDate}
              />
            )}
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
            {section === "plans" && !management && (
              <OfficialSchedule
                key={`${c.year?.id}:plans:${initialScheduleDate ?? ""}:${initialWorkItem ?? ""}:${initialQuickAdd ? "quick" : "normal"}:${sharedPlansManage ? "manage" : "reader"}`}
                context={c}
                today={today}
                initialDate={initialScheduleDate}
                initialPeriod={initialSchedulePeriod}
                initialWorkItem={initialWorkItem}
                initialQuickAdd={initialQuickAdd}
                work
                workManagement={sharedPlansManage}
              />
            )}
            {section === "curriculum" && management ? (
              <Curriculum
                context={c}
                initialCohort={initialCohort}
                onDirtyChange={setDirty}
              />
            ) : null}
            {section === "curriculum" && !management && (
              <OfficialCurriculum context={c} />
            )}
            {section === "settings" && schoolAdmin ? (
              <SchoolSettings
                key={`${c.year?.id}-${c.year?.version}`}
                context={c}
                overview={
                  c.year ? (
                    <>
                      {operationAudit && (
                        <OperationAudit
                          rows={operationAudit}
                          workspaceId={c.workspace.id}
                          year={c.year.year}
                        />
                      )}
                      {planOverview && (
                        <PlanOverview
                          rows={planOverview}
                          workspaceId={c.workspace.id}
                          year={c.year.year}
                        />
                      )}
                      {!planOverview && !operationAudit && (
                        <p role="status" className="muted">
                          시스템 점검 및 계획 수립 현황 자료를 불러오지 못했습니다.
                        </p>
                      )}
                    </>
                  ) : undefined
                }
                installPanel={<PwaInstallPanel />}
              />
            ) : null}
            {section === "teaching" && (
              <TeachingModule
                key={`${c.year?.id ?? "no-year"}:${initialSubmissionCourse ?? ""}:${teachingManage ? "manage" : "personal"}`}
                context={c}
                onDirtyChange={setDirty}
                initialSubmissionCourse={initialSubmissionCourse}
                initialManage={teachingManage}
                readOnly={compact !== false}
              />
            )}
          </div>
        )}
      </main>

      <Modal
        open={modal === "notifications"}
        onOpenChange={(v) => !v && setModal(null)}
        presentation="sheet"
        title="알림"
        description=""
        headerAction={<>
          {unreadCount > 0 && <span className="notification-count" aria-label={`읽지 않은 알림 ${unreadCount}개`}>{unreadCount}</span>}
          <Button variant="ghost" size="icon" className="notification-settings-link" asChild>
            <Link href={`${base}/notifications${suffix}#notification-settings`} prefetch={false}
              aria-label="알림 설정" title="알림 설정" data-guarded-navigation
              onClick={event => guardLink(event, () => setModal(null))}>
              <Settings aria-hidden="true" />
            </Link>
          </Button>
        </>}
      >
        <NotificationCenter
          context={c}
          feed={feed}
          onNavigate={(event, mark) => guardLink(event, () => { mark(); setModal(null); })}
        />
      </Modal>

      {/* Mobile Full Menu Bottom Sheet: left-right split layout matching school menu structure */}
      <Dialog
        open={modal === "menu"}
        onOpenChange={(open) => {
          if (!open) setModal(null);
        }}
      >
        <DialogContent
          className="edu-dialog mobile-menu-sheet"
          showCloseButton={false}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            requestAnimationFrame(() => {
              if (
                !document.querySelector(
                  '[data-slot="dialog-content"][data-state="open"]',
                )
              ) {
                menuTrigger.current?.focus();
              }
            });
          }}
        >
          <ModalHeader
            title="전체 메뉴"
            description={
              <>
                <strong>{c.workspace.name}</strong>
                <span>
                  {c.profile.display_name} · {roles[c.role]}
                </span>
              </>
            }
          />
          <div className="edu-dialog-body mobile-menu-body">
            <div className="mobile-split-menu">
              <div
                className="mobile-split-rail"
                role="tablist"
                aria-label="학교 상위 메뉴"
                aria-orientation="vertical"
              >
                {resolvedNav.groups.map((group) => {
                  const selected = activeMobileGroup?.id === group.id;
                  return (
                    <button
                      key={group.id}
                      type="button"
                      role="tab"
                      aria-selected={selected}
                      className={`mobile-split-group-btn${selected ? " is-selected" : ""}`}
                      onClick={() => setSelectedMobileGroupId(group.id)}
                    >
                      {group.name}
                    </button>
                  );
                })}
              </div>

              <div
                className="mobile-split-pane"
                role="tabpanel"
                aria-label={
                  activeMobileGroup
                    ? `${activeMobileGroup.name} 하위 메뉴`
                    : "하위 메뉴"
                }
              >
                {activeMobileGroup && (
                  <>
                    <nav
                      className="mobile-split-list"
                      aria-label={`${activeMobileGroup.name} 메뉴`}
                    >
                      {activeMobileGroup.items.length === 0 ? (
                        <p className="mobile-split-empty">
                          표시할 메뉴가 없습니다.
                        </p>
                      ) : (
                        activeMobileGroup.items.map((item) =>
                          item.itemType === "feature" ? (
                            <Link
                              key={item.id}
                              data-guarded-navigation
                              href={item.href}
                              className={`mobile-split-item${item.active ? " active" : ""}`}
                              aria-current={item.active ? "page" : undefined}
                              onClick={(event) => {
                                guardLink(event, () => setModal(null));
                              }}
                            >
                              <span className="menu-dot" aria-hidden="true" />
                              <span className="mobile-split-item-label">
                                {item.label}
                              </span>
                              {item.isAssigned && (
                                <span className="menu-assigned-badge">담당</span>
                              )}
                            </Link>
                          ) : (
                            <a
                              key={item.id}
                              href={item.href}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="mobile-split-item"
                              onClick={() => setModal(null)}
                            >
                              <span className="menu-dot" aria-hidden="true" />
                              <span className="mobile-split-item-label">
                                {item.label}
                                <span className="sr-only"> (새 탭)</span>
                              </span>
                              <ExternalLink
                                size={14}
                                className="menu-ext-icon"
                                aria-hidden="true"
                              />
                            </a>
                          ),
                        )
                      )}
                    </nav>

                    {activeMobileGroup.id !== "lab" && <div className="mobile-split-personal">
                      <div className="mobile-split-personal-head">
                        <span className="mobile-split-personal-title">
                          개인 링크
                        </span>
                        <div className="mobile-split-personal-actions">
                          <button
                            type="button"
                            className="mobile-split-personal-btn"
                            disabled={!resolvedNav.config.personalLinksSupported}
                            onClick={() =>
                              openAddPersonalLink(activeMobileGroup.id)
                            }
                          >
                            <Plus size={13} aria-hidden="true" />
                            <span>추가</span>
                          </button>
                          <button
                            type="button"
                            className="mobile-split-personal-btn"
                            aria-label={`${activeMobileGroup.name} 개인 링크 관리`}
                            disabled={!resolvedNav.config.personalLinksSupported}
                            onClick={() =>
                              openManagePersonalLinks(activeMobileGroup.id)
                            }
                          >
                            <Settings2 size={13} aria-hidden="true" />
                            <span>관리</span>
                          </button>
                        </div>
                      </div>
                      {activeMobileGroup.personalLinks.length > 0 && (
                        <div className="mobile-split-list">
                          {activeMobileGroup.personalLinks.map((link) => (
                            <a
                              key={link.id}
                              href={link.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="mobile-split-item"
                              onClick={() => setModal(null)}
                            >
                              <span className="menu-dot" aria-hidden="true" />
                              <span className="mobile-split-item-label">
                                {link.label}
                                <span className="sr-only"> (새 탭)</span>
                              </span>
                              <ExternalLink
                                size={14}
                                className="menu-ext-icon"
                                aria-hidden="true"
                              />
                            </a>
                          ))}
                        </div>
                      )}
                    </div>}
                  </>
                )}
              </div>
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
        description="이름과 기본 작업공간을 설정합니다."
      >
        <ProfileForm context={c} />
      </Modal>
      {compact && <Modal open={modal==="account"} onOpenChange={open=>{if(!open)setModal(null)}}
        title="계정 메뉴" presentation="sheet" description="">
        {accountMenu}
      </Modal>}
      <Modal open={modal==="preferences"} onOpenChange={open=>{if(!open)setModal(null)}}
        title="개인 설정" description="">
        <ThemePreferenceControl compact={compact === true} />
        <MergePreferenceControl userId={c.userId} />
        <div className="account-options">
          <Button variant="ghost" onClick={()=>{setModal(null);navigate(base+"/notifications"+suffix+"#notification-settings");}}>
            <Bell size={17}/> 알림 설정
          </Button>
          {c.hasPersonalArchive && <a className="text-link" href="/app/personal-archive" download>기존 개인 자료 내려받기</a>}
        </div>
      </Modal>

      {personalLinkEditor && <PersonalLinkEditorModal
        open
        workspaceId={c.workspace.id}
        groups={schoolNav.groups}
        defaultGroupId={personalLinkEditor.defaultGroupId}
        editing={personalLinkEditor.editing}
        supported={resolvedNav.config.personalLinksSupported}
        onOpenChange={(open) => {
          if (!open) setPersonalLinkEditor(null);
        }}
      />}

      {personalLinkManagerFilter !== null && <PersonalLinkManagerModal
        open
        workspaceId={c.workspace.id}
        groups={schoolNav.groups}
        allLinks={resolvedNav.config.personalLinks}
        initialFilter={personalLinkManagerFilter}
        supported={resolvedNav.config.personalLinksSupported}
        onOpenChange={(open) => {
          if (!open) setPersonalLinkManagerFilter(null);
        }}
        onAddLink={(defaultGroupId) => {
          setPersonalLinkManagerFilter(null);
          setPersonalLinkEditor({ defaultGroupId, editing: null });
        }}
        onEditLink={(link) => {
          setPersonalLinkManagerFilter(null);
          setPersonalLinkEditor({
            defaultGroupId: link.group_id,
            editing: link,
          });
        }}
      />}
    </div>
  );
}

function MergePreferenceControl({ userId }: { userId: string }) {
  const [preference, setPreference] = useMergePreference(userId);
  return (
    <div className="profile-personal-links" data-testid="profile-merge-preference">
      <div className="profile-personal-links-meta">
        <label htmlFor="profile-merge-preference-select">
          <strong>숫자 셀 병합 기본 방식</strong>
        </label>
        <small>합산 가능한 숫자 셀을 병합할 때 이 계정에 적용되는 기본 동작입니다.</small>
      </div>
      <select
        id="profile-merge-preference-select"
        aria-label="숫자 셀 병합 기본 방식"
        value={preference}
        onChange={(event) => setPreference(event.target.value as MergePreference)}
      >
        {MERGE_PREFERENCE_OPTIONS.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </div>
  );
}
