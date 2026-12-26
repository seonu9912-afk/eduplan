"use client";

import { confirmDialog } from "@/components/ui/feedback-dialog";
import {
  useEffect,
  useState,
  useSyncExternalStore,
  useTransition,
  type MouseEvent,
  type ReactNode,
} from "react";
import {
  Building2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  LayoutList,
  Plus,
  Save,
  Settings2,
  ShieldCheck,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  previewNeisClassCounts,
  renameSchool,
  saveYear,
  setSchoolType,
} from "@/app/actions";
import {
  Field,
  InlineNotice,
  SubmitButton,
  useMutation,
} from "@/components/common";
import { Button } from "@/components/ui/button";
import { WorkSidebarLayout } from "@/components/ui/work-sidebar";
import { useToast } from "@/components/ui/work-toast";
import { buildInfo } from "@/lib/build-info";
import {
  academicYearOf,
  monthRange,
  schoolTypes,
  schoolYearSchema,
  seoulToday,
} from "@/lib/domain";
import type { Context } from "@/lib/models";
import type { NeisClassPreview } from "@/lib/neis";
import {
  isSettingsDetailHash,
  settingsAnchorFromHash,
  settingsSectionFromHash,
  type SettingsSection,
} from "@/lib/school-settings-sections";
import { SchoolInformationSettings } from "./school-information-settings";
import { SchoolMenuManager } from "./school-menu-manager";
import { YearTransfer } from "./year-transfer";
import "./school-settings-layout.css";

const subscribeHash = (callback: () => void) => {
  window.addEventListener("hashchange", callback);
  window.addEventListener("popstate", callback);
  return () => {
    window.removeEventListener("hashchange", callback);
    window.removeEventListener("popstate", callback);
  };
};
const readHash = () => window.location.hash;
const serverHash = () => "";

const settingsGroups: readonly {
  id: SettingsSection;
  name: string;
  description: string;
  group: string;
  icon: typeof Building2;
}[] = [
  {
    id: "school",
    name: "학교 정보",
    description: "학교명 · 학교급 · 나이스 · 날씨",
    group: "기본 설정",
    icon: Building2,
  },
  {
    id: "menus",
    name: "메뉴 관리",
    description: "상위 메뉴 · 기능 배치 · 학교 공통 외부 링크",
    group: "기본 설정",
    icon: LayoutList,
  },
  {
    id: "operations",
    name: "학교 운영",
    description: "학년도 · 학급 구성 · 이전 자료 이관 · 운영 기준",
    group: "운영 · 시스템",
    icon: Settings2,
  },
  {
    id: "system",
    name: "시스템 관리",
    description: "시스템 점검 · 계획 현황 · 앱 설치 · 버전 정보",
    group: "운영 · 시스템",
    icon: ShieldCheck,
  },
];

export function SchoolSettings({
  context: c,
  overview,
  installPanel,
}: {
  context: Context;
  overview?: ReactNode;
  installPanel?: ReactNode;
}) {
  const editable = c.role === "admin";
  const hash = useSyncExternalStore(subscribeHash, readHash, serverHash);
  const groups = settingsGroups.filter(
    (g) => editable || g.id === "school" || g.id === "operations",
  );
  const requested = settingsSectionFromHash(hash);
  const active = groups.some((g) => g.id === requested) ? requested : "school";
  const current = groups.find((g) => g.id === active)!;
  const detail =
    isSettingsDetailHash(hash) && groups.some((g) => g.id === requested);

  function navigateSection(
    event: MouseEvent<HTMLAnchorElement>,
    nextHash: string,
  ) {
    if (
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey ||
      event.button !== 0
    ) {
      return;
    }
    const isMobile = window.matchMedia("(max-width:767px)").matches;
    if (!isMobile) return;
    event.preventDefault();
    if (window.location.hash !== nextHash) {
      window.history.pushState(
        null,
        "",
        window.location.pathname + window.location.search + nextHash,
      );
      window.dispatchEvent(new Event("hashchange"));
    }
    requestAnimationFrame(() => {
      window.scrollTo({ top: 0, behavior: "instant" });
      document
        .getElementById(
          nextHash ? "settings-mobile-detail-title" : "settings-mobile-list-title",
        )
        ?.focus({ preventScroll: true });
    });
  }

  useEffect(() => {
    const anchor = settingsAnchorFromHash(hash);
    if (anchor) {
      const frame = requestAnimationFrame(() =>
        document.getElementById(anchor)?.scrollIntoView({ block: "start" }),
      );
      return () => cancelAnimationFrame(frame);
    }
  }, [hash]);

  if (!c.year) return null;
  const base = `/app/${c.workspace.id}`;
  const yearQuery = `?year=${c.year.year}`;
  const envLabel =
    buildInfo.deployment === "production"
      ? "Production"
      : buildInfo.deployment === "preview"
        ? "Preview"
        : "Development";

  const links = (items: { href: string; name: string; description: string }[]) => (
    <div className="settings-destination-list">
      {items.map((item) => (
        <Link key={item.href} className="settings-destination" href={item.href}>
          <div>
            <strong>{item.name}</strong>
            <small>{item.description}</small>
          </div>
          <ChevronRight size={15} aria-hidden="true" />
        </Link>
      ))}
    </div>
  );

  return (
    <div
      className="school-settings-hub"
      data-mobile-detail={detail ? "true" : "false"}
    >
      <header className="page-heading settings-main-heading">
        <div>
          <h1 id="settings-mobile-list-title" tabIndex={-1}>
            학교 설정
          </h1>
          <p>학교 공통 기준과 학년도별 운영 설정을 관리합니다.</p>
        </div>
        <div className="settings-intro">
          <strong>{c.workspace.name}</strong>
          <span>
            {c.schoolType} · {c.year.year}학년도
          </span>
          {!editable && <span className="scope-tag">조회 전용</span>}
        </div>
      </header>

      <WorkSidebarLayout<SettingsSection>
        title="학교 설정"
        navLabel="학교 설정 분류"
        mobileVariant="list"
        className="settings-work-shell"
        mainClassName="settings-hub-content"
        value={active}
        items={groups.map((g) => ({
          id: g.id,
          label: g.name,
          description: g.description,
          group: g.group,
          icon: g.icon,
          href: `#settings-${g.id}`,
          onClick: (event) => navigateSection(event, `#settings-${g.id}`),
        }))}
      >
        <header className="settings-hub-heading">
          <a
            className="settings-mobile-back"
            href={yearQuery}
            onClick={(event) => navigateSection(event, "")}
          >
            <ChevronLeft size={18} aria-hidden="true" />
            학교 설정
          </a>
          <div className="settings-hub-heading-row">
            <div>
              <h2 id="settings-mobile-detail-title" tabIndex={-1}>
                {current.name}
              </h2>
              <p>{current.description}</p>
            </div>
            <div className="settings-desktop-meta">
              <strong>{c.workspace.name}</strong>
              <span>
                {c.schoolType} · {c.year.year}학년도
              </span>
              {!editable && <span className="scope-tag">조회 전용</span>}
            </div>
          </div>
        </header>

        {/* 1. 학교 정보 */}
        <div
          className="settings-hub-group"
          id="settings-school"
          hidden={active !== "school"}
        >
          <section
            className="settings-subgroup"
            aria-labelledby="settings-school-type-title"
          >
            <h3 id="settings-school-type-title" className="settings-subgroup-title">
              학교 기본 정보
            </h3>
            <div className="school-basic-fields">
              <SchoolNameForm context={c} />
              <SchoolTypeForm key={c.schoolType} context={c} />
            </div>
          </section>

          {editable && (
            <section
              className="settings-subgroup"
              id="settings-connections"
              aria-labelledby="settings-connections-title"
            >
              <h3
                id="settings-connections-title"
                className="settings-subgroup-title"
              >
                외부 서비스 연동
              </h3>
              <SchoolInformationSettings context={c} />
            </section>
          )}
        </div>

        {/* 2. 메뉴 관리 */}
        {editable && (
          <div
            className="settings-hub-group"
            id="settings-menus"
            hidden={active !== "menus"}
          >
            <SchoolMenuManager
              key={`${c.workspace.id}:${JSON.stringify(c.schoolMenu?.groups ?? [])}:${JSON.stringify(c.schoolMenu?.items ?? [])}`}
              context={c}
            />
          </div>
        )}

        {/* 3. 학교 운영 */}
        <div
          className="settings-hub-group"
          id="settings-operations"
          hidden={active !== "operations"}
        >
          <section
            className="settings-subgroup"
            id="settings-year"
            aria-labelledby="settings-year-title"
          >
            <h3 id="settings-year-title" className="settings-subgroup-title">
              학년도 및 학급 구성
            </h3>
            <AcademicYearSettings
              key={`${c.year.id}-${c.schoolType}-${c.year.version}`}
              context={c}
              editable={editable}
            />
          </section>

          {editable && (
            <section
              className="settings-subgroup"
              aria-labelledby="settings-operations-title"
            >
              <h3
                id="settings-operations-title"
                className="settings-subgroup-title"
              >
                업무별 운영 기준 바로가기
              </h3>
              <p className="field-hint settings-section-hint">
                학기·방학, 시정표, 부서 및 담당 업무는 각 담당 관리 화면에서 직접 설정합니다.
              </p>
              {links([
                {
                  href: base + "/calendar" + yearQuery + "&view=manage",
                  name: "학기·방학·수업일",
                  description:
                    "선택한 학년도의 학기 기간, 방학 및 수업일수를 설정합니다.",
                },
                {
                  href: base + "/timetable" + yearQuery + "&view=manage",
                  name: "시정표·시간표 운영",
                  description:
                    "시간표 편성에서 기본 시정표와 수업 운영 기준을 설정합니다.",
                },
                {
                  href: base + "/plans" + yearQuery + "&view=manage",
                  name: "부서·운영 업무",
                  description:
                    "업무계획 관리에서 학교 부서와 공통 운영 업무 항목을 설정합니다.",
                },
              ])}
            </section>
          )}
        </div>

        {/* 4. 시스템 관리 (우선순위: 점검 -> 계획 현황 -> 앱 설치 -> 버전 요약) */}
        {editable && (
          <section
            className="settings-hub-group"
            id="settings-system"
            hidden={active !== "system"}
          >
            {links([{href:base+"/teachers"+yearQuery+"&staff=accounts",name:"계정 연결 및 권한 관리",description:"교직원 계정과 업무별 추가 권한을 관리합니다."}])}
            <section
              className="settings-subgroup"
              id="settings-overview"
              aria-labelledby="settings-overview-title"
            >
              <h3
                id="settings-overview-title"
                className="settings-subgroup-title sr-only"
              >
                시스템 점검 및 계획 현황
              </h3>
              {overview ?? (
                <div className="settings-hub-note">
                  <p>시스템 점검 및 계획 수립 현황을 불러오지 못했습니다.</p>
                </div>
              )}
            </section>

            <section
              className="settings-subgroup"
              aria-labelledby="settings-app-title"
            >
              <h3 id="settings-app-title" className="settings-subgroup-title">
                앱 설치 및 이용 환경
              </h3>
              <div className="settings-list">
                {installPanel && (
                  <div className="settings-row settings-row-block">
                    {installPanel}
                  </div>
                )}
                <div className="settings-row settings-row-block">
                  <details className="settings-version-details">
                    <summary>
                      <span className="settings-version-summary-copy">
                        <strong>버전 및 배포 정보</strong>
                        <small>
                          v{buildInfo.version} · {envLabel}
                        </small>
                      </span>
                      <span className="settings-version-toggle">
                        상세 정보
                        <ChevronDown size={14} aria-hidden="true" />
                      </span>
                    </summary>
                    <dl className="build-info settings-build-info">
                      <dt>버전</dt>
                      <dd>{buildInfo.version}</dd>
                      <dt>환경</dt>
                      <dd>{envLabel}</dd>
                      <dt>배포 빌드 시각</dt>
                      <dd>
                        {buildInfo.builtAt
                          ? new Intl.DateTimeFormat("ko-KR", {
                              dateStyle: "medium",
                              timeStyle: "medium",
                              timeZone: "Asia/Seoul",
                            }).format(new Date(buildInfo.builtAt))
                          : "개발 실행"}
                      </dd>
                      <dt>Git 커밋</dt>
                      <dd>
                        {buildInfo.commit ? (
                          <code title={buildInfo.commit}>
                            {buildInfo.commit.slice(0, 12)}
                          </code>
                        ) : (
                          "제공되지 않음"
                        )}
                      </dd>
                      {buildInfo.id && (
                        <>
                          <dt>Vercel 배포 ID</dt>
                          <dd>
                            <code>{buildInfo.id}</code>
                          </dd>
                        </>
                      )}
                    </dl>
                  </details>
                </div>
              </div>
              <p className="field-hint settings-privacy-note">
                학생 이름이나 성적 등 민감한 개인정보는 입력하지 않습니다.
              </p>
            </section>
          </section>
        )}
      </WorkSidebarLayout>
    </div>
  );
}

function AcademicYearSettings({
  context: c,
  editable,
}: {
  context: Context;
  editable: boolean;
}) {
  const router = useRouter();
  const [dirty, setDirty] = useState(false);
  const [moving, setMoving] = useState(false);
  if (!c.year) return null;
  const year = c.year.year;
  const current = academicYearOf(seoulToday());
  const years = [...new Set([...c.years.map((item) => item.year), year])].sort(
    (a, b) => b - a,
  );
  const next = current + 1;
  const canPrepare =
    editable && schoolYearSchema.safeParse(next).success && !years.includes(next);
  const isCurrentYear = year === current;

  async function switchYear(target: number, prepare = false) {
    if (
      target === year ||
      moving ||
      !schoolYearSchema.safeParse(target).success
    )
      return;
    if (!years.includes(target) && !(prepare && canPrepare && target === next))
      return;
    if (
      dirty &&
      !(await confirmDialog({
        title: "저장하지 않은 학급 구성 변경 사항이 있습니다.",
        description: "변경 내용을 버리고 학년도를 이동할까요?",
        confirmLabel: "이동",
        tone: "destructive",
      }))
    )
      return;
    if (
      prepare &&
      !(await confirmDialog({
        title: `${target}학년도 자료를 준비할까요?`,
        description:
          "새 학년도 작업 공간을 생성합니다. 기존 학년도 자료는 그대로 보존됩니다.",
        confirmLabel: "준비 시작",
      }))
    )
      return;
    setMoving(true);
    router.push(`/app/${c.workspace.id}/settings?year=${target}#settings-operations`);
  }

  return (
    <div className="academic-year-settings" data-edit-year={year}>
      <div className="settings-list">
        <div className="settings-row settings-row-block">
          <div className="academic-year-meta-bar">
            <span className="settings-status-tag" data-state={isCurrentYear ? "ok" : "info"}>
              {isCurrentYear
                ? `현재 운영 학년도 (${current}학년도)`
                : `현재 운영 ${current}학년도 · ${year}학년도 조회·편집 중`}
            </span>
          </div>
          <div className="academic-year-selector">
            <Field id="settings-edit-year" label="관리할 학년도">
              <select
                id="settings-edit-year"
                value={year}
                disabled={moving}
                onChange={(e) => void switchYear(Number(e.target.value))}
              >
                {years.map((y) => (
                  <option key={y} value={y}>
                    {y}학년도{y === current ? " (현재)" : ""}
                  </option>
                ))}
              </select>
            </Field>
            {canPrepare && (
              <Button
                type="button"
                variant="outline"
                className="academic-year-prepare"
                disabled={moving}
                onClick={() => void switchYear(next, true)}
              >
                <Plus size={15} aria-hidden="true" />
                {next}학년도 준비
              </Button>
            )}
            <p className="academic-year-range">
              <span>
                {year}. 3. 1. ~ {year + 1}. 2.{" "}
                {Number(monthRange(`${year + 1}-02`).end.slice(8))}.
              </span>
              <span>
                학년도를 전환하면 해당 학년도의 학급·자료만 조회·편집하며, 기존 학년도 데이터는 변경되지 않습니다.
              </span>
            </p>
            {moving && (
              <p role="status" className="muted">
                학년도를 불러오는 중…
              </p>
            )}
          </div>
        </div>

        <div className="settings-row settings-row-block">
          <YearForm
            context={c}
            year={year}
            editable={editable && !moving}
            onDirty={setDirty}
          />
        </div>

        {editable && (
          <div className="settings-row settings-row-block">
            <YearTransfer key={c.year.id} context={c} />
          </div>
        )}
      </div>
    </div>
  );
}

function YearForm({
  context: c,
  year,
  editable,
  onDirty,
}: {
  context: Context;
  year: number;
  editable: boolean;
  onDirty: (dirty: boolean) => void;
}) {
  const m = useMutation();
  const router = useRouter();
  const toast = useToast();
  const [counts, setCounts] = useState(() =>
    c.grades.map((g) => String(c.classes.filter((x) => x.grade === g).length)),
  );
  const [preview, setPreview] = useState<NeisClassPreview | null>(null);
  const [importError, setImportError] = useState("");
  const [importing, startImport] = useTransition();
  const linked = !!(c.school?.neis_office_code && c.school?.neis_school_code);

  function updateCounts(next: string[]) {
    setCounts(next);
    onDirty(
      c.grades.some(
        (g, i) => next[i] !== String(c.classes.filter((x) => x.grade === g).length),
      ),
    );
  }
  const term = (n: number) => c.semesters.find((s) => s.number === n);
  const defaults = [
    { start_date: `${year}-03-01`, end_date: `${year}-07-20` },
    { start_date: `${year}-08-17`, end_date: monthRange(`${year + 1}-02`).end },
  ];

  return (
    <form
      className="settings-form academic-year-class-form"
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        m.execute(
          () =>
            saveYear({
              target: c.workspace.id,
              school_year: year,
              expected_version: c.year!.version,
              terms: [1, 2].map((n) => ({
                start_date: term(n)?.start_date ?? defaults[n - 1].start_date,
                end_date: term(n)?.end_date ?? defaults[n - 1].end_date,
              })),
              class_counts: c.grades.map((n) => Number(f.get(`classes-${n}`))),
            }),
          () => {
            onDirty(false);
            toast.success(`${year}학년도 학급 구성을 저장했습니다.`);
            router.refresh();
          },
          `${year}학년도 학급 구성을 저장했습니다.`,
        );
      }}
    >
      <fieldset disabled={!editable || m.pending || importing}>
        <div className="settings-section">
          <div className="settings-inline-subhead">
            <div>
              <h4>학급 구성</h4>
              <p className="field-hint">
                {year}학년도의 학년별 학급 수를 설정합니다.
              </p>
            </div>
            {editable && (
              <div className="class-import-tools">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={!linked || importing || m.pending}
                  onClick={() => {
                    setPreview(null);
                    setImportError("");
                    startImport(async () => {
                      try {
                        const result = await previewNeisClassCounts(
                          c.workspace.id,
                          year,
                        );
                        if (result.ok) setPreview(result.data);
                        else setImportError(result.error);
                      } catch {
                        setImportError("나이스 학급정보를 불러오지 못했습니다.");
                      }
                    });
                  }}
                >
                  <Download size={14} aria-hidden="true" />
                  {importing ? "조회 중…" : "나이스 학급정보 가져오기"}
                </Button>
                <a
                  href="https://www.schoolinfo.go.kr/"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  학교알리미 공시자료 확인{" "}
                  <ExternalLink size={12} aria-hidden="true" />
                </a>
              </div>
            )}
          </div>

          {editable && !linked && (
            <p className="field-hint">
              학교 정보에서 나이스 학교를 먼저 연결하면 학급 수를 불러올 수 있습니다.
            </p>
          )}
          {importError && (
            <p role="alert" className="field-hint">
              {importError}
            </p>
          )}
          {preview && (
            <div className="class-import-preview">
              <strong>
                {preview.schoolName} · {preview.year}학년도 공개 학급정보
              </strong>
              <p className="field-hint">
                현재 입력값과 비교한 결과입니다. 확인되지 않은 학년은 기존 값을 유지합니다.
              </p>
              <div
                className="class-import-table"
                role="table"
                aria-label="학급 수 비교"
              >
                <div role="row">
                  <span role="columnheader">학년</span>
                  <span role="columnheader">현재 입력</span>
                  <span role="columnheader">나이스</span>
                </div>
                {preview.grades.map((row, i) => (
                  <div role="row" key={row.grade}>
                    <span role="cell">{row.grade}학년</span>
                    <span role="cell">{counts[i] || "—"}</span>
                    <strong role="cell">
                      {row.count === null ? "확인 필요" : row.count + "학급"}
                    </strong>
                  </div>
                ))}
              </div>
              {preview.excluded > 0 && (
                <p className="field-hint">
                  일반 숫자 학급으로 확인할 수 없는 자료 {preview.excluded}건은
                  제외했습니다. 실제 학급 편성을 확인하세요.
                </p>
              )}
              <div className="class-import-actions">
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => setPreview(null)}
                >
                  취소
                </Button>
                <Button
                  type="button"
                  size="sm"
                  disabled={preview.grades.every((row) => row.count === null)}
                  onClick={() => {
                    updateCounts(
                      counts.map((v, i) =>
                        preview.grades[i]?.count != null
                          ? String(preview.grades[i].count)
                          : v,
                      ),
                    );
                    setPreview(null);
                  }}
                >
                  입력칸에 반영
                </Button>
              </div>
              <p className="field-hint">
                아래 학급 구성 저장을 눌러야 실제 학교 자료에 적용됩니다.
              </p>
            </div>
          )}

          <div className="class-counts">
            {c.grades.map((n, i) => (
              <Field key={n} label={`${n}학년 학급 수`} id={`class-count-${n}`}>
                <div className="unit-input">
                  <input
                    id={`class-count-${n}`}
                    name={`classes-${n}`}
                    type="number"
                    min={0}
                    max={30}
                    value={counts[i]}
                    onChange={(e) =>
                      updateCounts(
                        counts.map((v, j) => (j === i ? e.target.value : v)),
                      )
                    }
                    required
                  />
                  <span>학급</span>
                </div>
              </Field>
            ))}
          </div>
        </div>
      </fieldset>

      <div className="settings-save">
        <InlineNotice mutation={m} />
        {editable ? (
          <SubmitButton pending={m.pending}>
            <Save size={15} />
            학급 구성 저장
          </SubmitButton>
        ) : (
          <p className="muted">관리자에게 설정 변경을 요청해 주세요.</p>
        )}
      </div>
    </form>
  );
}

function SchoolNameForm({ context: c }: { context: Context }) {
  const m = useMutation();
  const router = useRouter();
  const toast = useToast();
  const [draft, setDraft] = useState<{ name: string; original: string } | null>(
    null,
  );
  const name = draft?.name ?? c.workspace.name;
  const saved = draft?.original ?? c.workspace.name;
  const editable = c.role === "admin";
  const changed = name.trim() !== saved;

  return (
    <form
      className="school-name-settings school-basic-field-form"
      onSubmit={(e) => {
        e.preventDefault();
        const next = name.trim();
        if (!editable || !next || !changed || m.pending) return;
        m.execute(
          () =>
            renameSchool({
              workspaceId: c.workspace.id,
              name: next,
              previousName: saved,
            }),
          () => {
            setDraft(null);
            toast.success("학교명을 변경했습니다.");
            router.refresh();
          },
          "학교명을 변경했습니다.",
        );
      }}
    >
      <div className="school-basic-field-row">
        <Field id="settings-school-name" label="학교명">
          <input
            id="settings-school-name"
            name="school_name"
            value={name}
            onChange={(e) => {
              const next = e.target.value;
              setDraft((current) =>
                next === c.workspace.name
                  ? null
                  : { name: next, original: current?.original ?? c.workspace.name },
              );
            }}
            maxLength={80}
            required
            disabled={!editable || m.pending}
            autoComplete="off"
          />
        </Field>
        {editable && (
          <Button
            type="submit"
            variant="outline"
            disabled={m.pending || !changed || !name.trim()}
          >
            학교명 저장
          </Button>
        )}
      </div>
      <p className="field-hint">
        학교명만 변경되며 기존 학년도 자료와 구성원, 나이스 연결은 유지됩니다.
      </p>
      <InlineNotice mutation={m} />
    </form>
  );
}

function SchoolTypeForm({ context: c }: { context: Context }) {
  const m = useMutation();
  const router = useRouter();
  const toast = useToast();
  const [schoolType, setType] = useState<string>(c.schoolType);

  return (
    <form
      className="school-type-settings school-basic-field-form"
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        m.execute(
          () => setSchoolType(c.workspace.id, String(f.get("school_type"))),
          () => {
            toast.success("학교급을 변경했습니다.");
            router.refresh();
          },
          "학교급을 변경했습니다.",
        );
      }}
    >
      <div className="school-basic-field-row">
        <Field id="settings-school-type" label="학교급">
          <select
            id="settings-school-type"
            name="school_type"
            value={schoolType}
            onChange={(e) => setType(e.target.value)}
            disabled={c.role !== "admin" || m.pending}
          >
            {schoolTypes.map((type) => (
              <option key={type}>{type}</option>
            ))}
          </select>
        </Field>
        {c.role === "admin" && (
          <Button
            type="submit"
            variant="outline"
            disabled={m.pending || schoolType === c.schoolType}
          >
            학교급 저장
          </Button>
        )}
      </div>
      <p className="field-hint">
        초등학교는 1~6학년, 중·고등학교는 1~3학년으로 구성됩니다.
      </p>
      <InlineNotice mutation={m} />
    </form>
  );
}
