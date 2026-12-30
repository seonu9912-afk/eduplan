"use client";

import Link from "next/link";
import { CheckCircle2, ChevronRight, Circle, ClipboardList } from "lucide-react";
import { PersonalDay } from "./personal-day";
import type { ReactNode } from "react";
import type { Context } from "@/lib/models";
import { canPlan } from "@/lib/planning-completion";
import { publicationAt } from "@/lib/school-publications";

type WorkflowStep = {
  id: string;
  order: number;
  title: string;
  status: "done" | "draft" | "todo";
  badge: string;
  detail: string;
  href: string;
};

function buildCoordinatorSteps(c: Context, today: string): WorkflowStep[] {
  const base = `/app/${c.workspace.id}`;
  const year = c.year?.year;
  const suffix = year ? `?year=${year}` : "";
  const manageSuffix = year ? `?year=${year}&view=manage` : "?view=manage";

  const hasYearAndClasses = Boolean(c.year && c.classes.length > 0);
  const hasCurriculumPlan = c.plans.length > 0;
  const hasPublishedCurriculum = Boolean(c.curriculumPublications?.length);
  const staffCount = c.operations?.directory.filter((d) => d.active).length ?? 0;
  const hasDutyConfirmed = Boolean(c.operations?.directory.some((d) => d.department?.trim()));
  const hasCalendarDraft = Boolean(c.annual);
  const hasPublishedCalendar = Boolean(
    c.schoolPublications && publicationAt(c.schoolPublications, "calendar", today),
  );
  const hasPublishedTimetable = Boolean(c.operations?.publication);
  const teachingCount = c.teaching?.courses.filter((x) => !x.archived).length ?? 0;

  return [
    {
      id: "settings",
      order: 1,
      title: "학교 설정 · 학년도 · 학급",
      status: hasYearAndClasses ? "done" : "todo",
      badge: hasYearAndClasses ? `${c.classes.length}학급 완료` : "먼저 설정",
      detail: "학년도와 학년별 학급 수 구성",
      href: `${base}/settings${suffix}#operations`,
    },
    {
      id: "curriculum",
      order: 2,
      title: "교육과정 편성 · 공개",
      status: hasPublishedCurriculum ? "done" : hasCurriculumPlan ? "draft" : "todo",
      badge: hasPublishedCurriculum ? "공개 완료" : hasCurriculumPlan ? "작업본(미공개)" : "미작성",
      detail: "과목·시수 편성 후 공개본 확정",
      href: `${base}/curriculum${manageSuffix}`,
    },
    {
      id: "staffing",
      order: 3,
      title: "교직원 명부 · 업무분장 · 수급",
      status: staffCount > 0 && hasDutyConfirmed ? "done" : staffCount > 0 ? "draft" : "todo",
      badge:
        staffCount > 0 && hasDutyConfirmed
          ? `${staffCount}명 등록`
          : staffCount > 0
            ? "업무분장 확인"
            : "미등록",
      detail: "명부 등록·업무분장 확정(권한 부여)",
      href: `${base}/teachers${suffix}`,
    },
    {
      id: "calendar",
      order: 4,
      title: "학사일정 편성 · 공개",
      status: hasPublishedCalendar ? "done" : hasCalendarDraft ? "draft" : "todo",
      badge: hasPublishedCalendar ? "공개 완료" : hasCalendarDraft ? "저장본(미공개)" : "미작성",
      detail: "연간 학사력·행사 확정 및 공개",
      href: `${base}/calendar${manageSuffix}`,
    },
    {
      id: "timetable",
      order: 5,
      title: "시간표 배당 · 확정 배포",
      status: hasPublishedTimetable ? "done" : "todo",
      badge: hasPublishedTimetable ? "배포 완료" : "미배포",
      detail: "수업 배당·자동/수동 배치 후 배포",
      href: `${base}/timetable${manageSuffix}`,
    },
    {
      id: "teaching",
      order: 6,
      title: "수업·평가 · 월중·주간 운영",
      status: teachingCount > 0 ? "done" : "draft",
      badge: teachingCount > 0 ? `${teachingCount}과목 진행` : "운영 대기",
      detail: "교수학습·평가계획 및 부서 업무 협업",
      href: `${base}/teaching${manageSuffix}`,
    },
  ];
}

export function Dashboard({
  context: c,
  today,
  homeWeather,
  homeMeal,
}: {
  context: Context;
  today: string;
  homeWeather?: ReactNode;
  homeMeal?: ReactNode;
}) {
  const isCoordinator =
    c.role === "admin" ||
    canPlan(c, "curriculum") ||
    canPlan(c, "calendar") ||
    canPlan(c, "timetable") ||
    canPlan(c, "staffing") ||
    canPlan(c, "assessment");
  const steps = isCoordinator ? buildCoordinatorSteps(c, today) : [];
  const doneCount = steps.filter((s) => s.status === "done").length;
  const hasRemaining = steps.length > 0 && doneCount < steps.length;

  return (
    <>
      <h1 className="sr-only">홈</h1>
      {hasRemaining && (
        <details className="ep-workflow-guide no-print">
          <summary>
            <span className="ep-workflow-guide-title">
              <ClipboardList size={15} aria-hidden="true" />
              <strong>{c.year ? `${c.year.year}학년도 ` : ""}업무 진행 순서 가이드</strong>
              <span className="ep-workflow-guide-count">
                {doneCount}/{steps.length}단계 완료
              </span>
            </span>
            <span className="ep-workflow-guide-hint">
              저장본을 공개·확정해야 다음 단계와 전 교사 홈에 반영됩니다.
            </span>
          </summary>
          <ol className="ep-workflow-guide-list">
            {steps.map((step) => (
              <li key={step.id} data-status={step.status}>
                <Link href={step.href}>
                  <span className="ep-workflow-step-icon" aria-hidden="true">
                    {step.status === "done" ? <CheckCircle2 size={15} /> : <Circle size={15} />}
                  </span>
                  <span className="ep-workflow-step-copy">
                    <strong>
                      {step.order}. {step.title}
                    </strong>
                    <small>{step.detail}</small>
                  </span>
                  <span className="ep-workflow-step-badge" data-status={step.status}>
                    {step.badge}
                  </span>
                  <ChevronRight size={14} aria-hidden="true" />
                </Link>
              </li>
            ))}
          </ol>
        </details>
      )}
      <PersonalDay context={c} today={today} headerWeather={homeWeather} mealData={homeMeal} />
    </>
  );
}
