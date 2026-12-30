import Link from "next/link";
import "@/app/workspace-design.css";
import { notFound } from "next/navigation";
import { Brand } from "@/components/brand";
import { Button } from "@/components/ui/button";
import { buildInfo } from "@/lib/build-info";
import { recoveryPreviewContext } from "../fixture";
import { RecoveryPreview } from "../preview";
import { DesignPreview } from "../design-preview";
import { WorkspaceApp } from "@/components/workspace-app";

export const dynamic = "force-dynamic";
export const metadata = { title: "EduPlan 통합 검증 미리보기", robots: { index: false, follow: false } };

export default async function RecoveryPreviewPage({ params, searchParams }: {
  params: Promise<{ section?: string[] }>;
  searchParams?: Promise<{ role?: string }>;
}) {
  if (buildInfo.deployment !== "preview" && process.env.EDUPLAN_LOCAL_PREVIEW !== "1") notFound();
  const [{ section: path = [] }, query] = await Promise.all([params, searchParams ?? Promise.resolve<{ role?: string }>({})]);
  const section = path[0] ?? "calendar";
  if(section==="mobile-access"&&process.env.EDUPLAN_LOCAL_PREVIEW==="1"){
    const target=path[1]??"home";
    if(path.length>3||!["home","plans","tasks","notifications","curriculum","calendar","timetable","teaching","settings","teachers","lab-staff","lesson-operations"].includes(target))notFound();
    const manage=path[2]==="manage";
    const context = recoveryPreviewContext(target === "teaching" ? path[2] : undefined);
    if (target === "tasks") context.myTasks = { tasks: [], recipients: [], directory: [], lists: [], listsSupported: true };
    if (target === "notifications" && path[2] === "feed") {
      context.sharedWork = {
        version: 1, activatedAt: "2027-03-01T00:00:00Z", departments: ["교무부"], operations: [], entries: [],
        changes: [{
          id: "preview-work", at: "2027-03-04T00:10:00Z",
          rows: Array.from({ length: 397 }, (_, i) => ({ title: `가상 업무 ${i + 1}`, after: "교내 행사" })),
        }],
      };
      context.teachingDeadlines = { deadlines: [], alerts: [{
        course_id: "d1500000-0000-4000-8000-000000000005", grade: 2, subject_name: "국어",
        kind: "upcoming", scope: "lesson", due_date: "2027-03-08", note: "",
      }] };
    }
    const roleParam = query?.role;
    const role = roleParam === "viewer" || roleParam === "planner" ? "viewer" : "admin";
    const access = roleParam === "planner"
      ? { curriculum: true, calendar: false, timetable: true, assessment: false, staffing: false, plans: false }
      : undefined;
    return <WorkspaceApp context={{...context,role,...(access?{access}:{})}} section={target} today="2027-03-04" management={manage} teachingManage={manage&&target==="teaching"}/>;
  }
  const legacy = section === "operations-legacy" || section === "operations-large-legacy";
  if (legacy && process.env.EDUPLAN_LOCAL_PREVIEW !== "1") notFound();
  if (path.length > 1 || (!legacy && !["calendar", "teaching", "curriculum", "operations", "operations-large", "design"].includes(section))) notFound();
  if (section === "design") return <DesignPreview />;
  return (
    <div className="workspace-content">
      <header className="page-heading no-print">
        <div>
          <Brand />
          <p>통합 미리보기 · 가상 학교의 조회용 자료</p>
        </div>
        <nav aria-label="통합 미리보기 메뉴" className="heading-actions">
          <Button asChild variant={section === "operations" ? "default" : "outline"}><Link href="/recovery-preview/operations">통합 운영 실습</Link></Button>
          <Button asChild variant={section==="operations-large"?"default":"outline"}><Link href="/recovery-preview/operations-large">20학급 일과 검증</Link></Button>
          <Button asChild variant={section === "calendar" ? "default" : "outline"}>
            <Link href="/recovery-preview/calendar">학사운영</Link>
          </Button>
          <Button asChild variant={section === "teaching" ? "default" : "outline"}>
            <Link href="/recovery-preview/teaching">수업·평가</Link>
          </Button>
          <Button asChild variant="outline"><Link href="/recovery-preview/design">디자인 규격</Link></Button>
          <Button asChild variant={section === "curriculum" ? "default" : "outline"}>
            <Link href="/recovery-preview/curriculum">교육과정 실습</Link>
          </Button>
        </nav>
      </header>
      <main id="main-content">
        <RecoveryPreview context={recoveryPreviewContext()} section={section} />
      </main>
    </div>
  );
}
