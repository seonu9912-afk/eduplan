"use client";
import dynamic from "next/dynamic";
import { StatusText } from "@/components/ui/workspace-content";
import { PageToolbar, ToolbarGroup } from "@/components/ui/page-toolbar";

import "./reader-controls.css";
import { ContentSkeleton } from "@/components/ui/content-skeleton";
import { confirmDialog } from "@/components/ui/feedback-dialog";
import { useToast } from "@/components/ui/work-toast";
import { Modal } from "@/components/common";
const DailyOperationsWorkspace = dynamic(
  () =>
    import("./daily-operations-workspace").then(
      (m) => m.DailyOperationsWorkspace,
    ),
  { loading: () => <ContentSkeleton label="일일 수업 운영을 불러오는 중…" rows={4} /> },
);
import { canPlan } from "@/lib/planning-completion";
const PlanningResources = dynamic(
  () => import("./planning-resources").then((m) => m.PlanningResources),
  { loading: () => <ContentSkeleton label="시간표 자원을 불러오는 중…" rows={3} /> },
);

import { publishTimetable } from "@/app/operations-actions";

import { commonTimetableView, seoulClock } from "@/lib/school-operations";
import {
  useMemo,
  useCallback,
  useEffect, useEffectEvent,
  useRef,
  useState,
  useTransition,
  type ReactNode,
} from "react";
import { useRouter } from "next/navigation";
import { WandSparkles, Users, Settings2, ListChecks, SlidersHorizontal, Clock, ChartNoAxesColumn } from "lucide-react";
import { WorkSidebarLayout } from "@/components/ui/work-sidebar";
import { Button } from "@/components/ui/button";
import type { Context } from "@/lib/models";
import {
  newTimetableDocument,
  mergeTimetableDocument,
  legacyTimetableSpace,
  officialTimetableDayRules,
  timetableDocumentSchema,
  type TimetableDocument,
} from "@/lib/timetable-bridge";
import {
  loadTimetableDocument,
  saveTimetableDocument,
} from "@/app/timetable-actions";
const AcademicPlanner = dynamic(
  () => import("../../../legacy/workspace/components/AcademicPlanner"),
  { loading: () => <ContentSkeleton label="시간표 편성기를 불러오는 중…" rows={4} /> },
);
import "../../../legacy/workspace/app/academic.css";
import "../../../legacy/workspace/app/timetable.css";
import "../../../legacy/workspace/app/academic-rebuild.css";
import "./timetable.css";

type Space = ReturnType<typeof legacyTimetableSpace>;
type DocumentMessage = { text: string; error?: boolean };
export function Timetable({
  context: c,
  onDirtyChange,
  summaryTools,
  operations = false,
  initialDate,
}: {
  context: Context;
  onDirtyChange: (value: boolean) => void;
  summaryTools?: ReactNode;
  operations?: boolean;
  initialDate?: string;
}) {
  const router = useRouter();
  const year = c.year?.year ?? 2027;
  const [space, setSpace] = useState<Space>(() =>
    legacyTimetableSpace(c, newTimetableDocument(c)),
  );
  const [version, setVersion] = useState(0);
  const [effectiveDate, setEffectiveDate] = useState(() => {
    const today = seoulClock(new Date()).date;
    return today >= `${year}-03-01` && today < `${year + 1}-03-01`
      ? today
      : `${year}-03-01`;
  });
  const [publishOpen, setPublishOpen] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [matrixDirty, setMatrixDirty] = useState(false);
  const [tab, setTab] = useState(operations ? "overview" : "settings");
  const stage = ["solve", "timetable"].includes(tab) ? "compose" : tab.startsWith("settings") ? "settings" : tab.startsWith("audit") ? "audit" : tab;
  const [loading, setLoading] = useState(!!c.year&&!operations);
  const toast = useToast();
  const [loadFailed, setLoadFailed] = useState(false);
  const [saving, startTransition] = useTransition();
  const [publishError, setPublishError] = useState("");
  const setMessage = useCallback(
    (next: DocumentMessage) => {
      if (!next.text.trim()) {
        setPublishError("");
        return;
      }
      if (next.error) {
        toast.error(next.text);
      } else {
        setPublishError("");
        toast.success(next.text);
      }
    },
    [toast],
  );
  const revision = useRef(0);
  const attempted = useRef(-1);
  const [retry,setRetry]=useState(false);
  const [conflict,setConflict]=useState(false);
  const canWrite = canPlan(c, "timetable") && !loadFailed;
  const document = useMemo(
    () => mergeTimetableDocument(c, space.academics[String(year)]),
    [c, space, year],
  );
  const liveSpace = useMemo(
    () => legacyTimetableSpace(c, document),
    [c, document],
  );
  const commonView = useMemo(
    () => commonTimetableView(c, document),
    [c, document],
  );
  const updateSpace = useCallback(
    (updater: (previous: Space) => Space) => {
      if (!canWrite) {
        setMessage({
          text: "조회 권한으로는 시간표를 수정할 수 없습니다.",
          error: true,
        });
        return;
      }
      setSpace((previous) =>
        updater(
          legacyTimetableSpace(
            c,
            mergeTimetableDocument(c, previous.academics[String(year)]),
          ),
        ),
      );
      revision.current += 1;
      setDirty(true);
    },
    [canWrite, c, year, setMessage],
  );
  useEffect(() => {
    onDirtyChange(dirty || matrixDirty);
  }, [dirty, matrixDirty, onDirtyChange]);
  const reloadLatest = useCallback(async (askConfirm = false) => {
    if (!c.year) return;
    if (
      askConfirm &&
      !(await confirmDialog({
        title: "최신 저장본을 다시 불러올까요?",
        description:
          "다른 교사가 저장한 최신 시간표로 새로 불러옵니다. 현재 화면에서 저장하지 못한 변경 내용은 사라집니다.",
        confirmLabel: "최신본 불러오기",
        tone: "destructive",
      }))
    ) {
      return;
    }
    setLoading(true);
    try {
      const result = await loadTimetableDocument({
        workspaceId: c.workspace.id,
        yearId: c.year.id,
      });
      if (!result.ok) {
        setMessage({ text: result.error, error: true });
        setLoadFailed(true);
        return;
      }
      const existing = result.data?.document as TimetableDocument | undefined;
      const plan = existing
        ? mergeTimetableDocument(c, { ...existing, status: "draft" })
        : newTimetableDocument(c);
      setSpace(legacyTimetableSpace(c, plan));
      setVersion(result.data?.version ?? 0);
      setDirty(false);
      setMatrixDirty(false);
      setRetry(false);
      setConflict(false);
      revision.current = 0;
      attempted.current = -1;
      setLoadFailed(false);
      if (askConfirm) setMessage({ text: "최신 시간표 저장본을 불러왔습니다." });
    } catch {
      setMessage({
        text: "시간표를 불러오지 못했습니다. 페이지를 새로고침해 주세요.",
        error: true,
      });
      setLoadFailed(true);
    } finally {
      setLoading(false);
    }
  }, [c, setMessage]);
  useEffect(() => {
    if (!c.year||operations) return;
    let active = true;
    void loadTimetableDocument({
      workspaceId: c.workspace.id,
      yearId: c.year.id,
    })
      .then((result) => {
        if (!active) return;
        if (!result.ok) {
          setMessage({ text: result.error, error: true });
          setLoadFailed(true);
          setLoading(false);
          return;
        }
        const existing = result.data?.document as TimetableDocument | undefined;
        const plan = existing
          ? mergeTimetableDocument(c, {...existing,status:"draft"})
          : newTimetableDocument(c);
        setSpace(legacyTimetableSpace(c, plan));
        setVersion(result.data?.version ?? 0);
        setDirty(false);
        setMatrixDirty(false);
        setConflict(false);
        revision.current = 0;
        attempted.current=-1;
        setLoadFailed(false);
        setLoading(false);
      })
      .catch(() => {
        if (active) {
          setMessage({
            text: "시간표를 불러오지 못했습니다. 페이지를 새로고침해 주세요.",
            error: true,
          });
          setLoadFailed(true);
          setLoading(false);
        }
      });
    return () => {
      active = false;
    };
    // The active workspace/year identifies the saved document. Refreshing context
    // does not discard a locally edited timetable.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [c.workspace.id, c.year?.id, operations]);

  async function save() {
    if (!c.year || !document || !canWrite || saving || !dirty) return;
    if (matrixDirty) {
      setMessage({
        text: "교사별 시수표의 미적용 변경 내용을 먼저 '적용'해 주세요.",
        error: true,
      });
      return;
    }
    const parsed = timetableDocumentSchema.safeParse({
      ...document,
      year,
      dayRules: officialTimetableDayRules(c),
    });
    if (!parsed.success) {
      setMessage({
        text:
          "시간표 입력 확인: " +
          (parsed.error.issues[0]?.message ?? "형식을 확인해 주세요."),
        error: true,
      });
      return;
    }
    const savedRevision = revision.current;
    attempted.current=savedRevision;
    setRetry(false);
    setConflict(false);
    startTransition(async () => {
      try {
        const result = await saveTimetableDocument({
          workspaceId: c.workspace.id,
          yearId: c.year!.id,
          expectedVersion: version,
          document: parsed.data,
        });
        if (!result.ok) {
          setRetry(true);
          setMessage({ text: result.error, error: true });
          return;
        }
        if (!result.data.ok) {
          setRetry(true);
          setConflict(true);
          setMessage({
            text: "다른 교사가 먼저 시간표를 저장했습니다. 최신 저장본을 다시 불러온 뒤 수정해 주세요.",
            error: true,
          });
          return;
        }
        setVersion(result.data.version);
        if (revision.current === savedRevision) setDirty(false);
      } catch {
        setRetry(true);
        setMessage({
          text: "시간표를 저장하지 못했습니다. 현재 입력은 유지됩니다. 다시 시도해 주세요.",
          error: true,
        });
      }
    });
  }
  const savePending = useEffectEvent(() => {
    if (attempted.current !== revision.current) void save();
  });
  useEffect(() => {
    if (operations || !canWrite || saving || loading || !dirty || matrixDirty || conflict) return;
    const timer = window.setTimeout(savePending, 900);
    return () => window.clearTimeout(timer);
  }, [document, dirty, canWrite, saving, loading, operations, matrixDirty, conflict]);

  async function resetDraft() {
    if (!canWrite || saving || loading || !await confirmDialog("작성 중인 배당·활동반·편성 조건과 배치를 초기화할까요? 배포본과 학교 공통 일과는 유지합니다.")) return;
    updateSpace(previous => {
      const old=previous.academics[String(year)];
      const clean=newTimetableDocument(c);
      return {...previous,academics:{...previous.academics,[String(year)]:{
        ...clean, dayRules:old.dayRules,
        overrides:(old.overrides ?? []).filter(o => o.scope !== "group"),
        referenceLinks:old.referenceLinks,
        timetableConfig:{lessons:[],unavailable:[],periods:old.timetableConfig?.periods??{},
          bell:old.timetableConfig?.bell,starts:old.timetableConfig?.starts,gradePeriods:old.timetableConfig?.gradePeriods},
      }}};
    });
  }
  if (!c.year)
    return (
      <section className="panel">
        <h1>시간표</h1>
        <p>작업공간 설정에서 학년도를 먼저 생성해 주세요.</p>
      </section>
    );
  return (
    <div className={`timetable-module${operations?" tt-operations-module":""}`}>
      <h1 className="ep-screen-reader-title">{operations?"수업 운영":"시간표 편성"}</h1>
      <WorkSidebarLayout
        title={operations?"수업 운영":"시간표 편성"}
        navLabel={operations?"수업 운영 단계":"시간표 편성 단계"}
        numbered
        mainClassName="tt-stage-main"
        items={operations ? [{id:"overview",label:"일과 작업표",icon:ListChecks},{id:"special",label:"특별 시정표",icon:Clock},{id:"summary",label:"운영 시수 확인",icon:ChartNoAxesColumn}] : [{id:"settings",label:"기본 설정",icon:Settings2},{id:"assign",label:"수업 배당",icon:Users},{id:"groups",label:"수업 구성",icon:Users},{id:"rules",label:"편성 조건",icon:SlidersHorizontal},{id:"compose",label:"시간표 편성",icon:WandSparkles},{id:"review",label:"시간표 확인",icon:ListChecks},{id:"audit",label:"편성 점검",icon:ListChecks}]}
        value={stage}
        onChange={id=>{if(id!==stage){setTab(id==="compose"?"solve":id);}}}
        disabled={loading || saving || matrixDirty}
      >
      {!operations && (() => {
        const pubVersion = c.operations?.publication?.source_version ?? 0;
        const hasUnpublished = version > 0 && (pubVersion === 0 || version > pubVersion);
        const canQuickPublish =
          canWrite &&
          ["compose", "review"].includes(stage) &&
          version > 0 &&
          !loading &&
          !saving &&
          !dirty &&
          !matrixDirty;
        return (
          <>
            <PageToolbar className="tt-workspace-actions ep-management-workbar no-print" slots={{
              period: (
                <div className="tt-compact-status">
                  <StatusText
                    visuallyHidden={!(loading || loadFailed || saving || dirty || matrixDirty || !canWrite || hasUnpublished)}
                    tone={loadFailed || conflict ? "danger" : loading || saving ? "progress" : dirty || matrixDirty || hasUnpublished ? "warning" : "neutral"}
                  >
                    {loading
                      ? "불러오는 중…"
                      : loadFailed
                        ? "불러오기 실패"
                        : saving
                          ? "저장 중…"
                          : matrixDirty
                            ? "배정표 미적용 · '배당 적용' 후 다른 단계로 이동할 수 있습니다"
                            : conflict
                              ? "동시 수정 충돌"
                              : dirty
                                ? (retry ? "저장 실패" : "자동 저장 대기")
                                : !canWrite
                                  ? "조회 전용"
                                  : hasUnpublished
                                    ? (pubVersion === 0 ? "저장됨 · 미배포" : "저장됨 · 미배포 변경 있음")
                                    : version === 0
                                      ? "저장본 없음"
                                      : "최신 배포됨"}
                  </StatusText>
                </div>
              ),
              actions: (retry || conflict || canQuickPublish) && (
                <ToolbarGroup>
                  {conflict ? (
                    <Button variant="outline" disabled={loading || saving} onClick={() => void reloadLatest(true)}>
                      최신 저장본 다시 불러오기
                    </Button>
                  ) : retry ? (
                    <Button disabled={loading || saving || matrixDirty} onClick={save}>
                      저장 다시 시도
                    </Button>
                  ) : null}
                  {canQuickPublish && (
                    <Button
                      size="sm"
                      variant={hasUnpublished ? "default" : "outline"}
                      onClick={() => {
                        setPublishError("");
                        setPublishOpen(true);
                      }}
                    >
                      확정·배포
                    </Button>
                  )}
                </ToolbarGroup>
              ),
            }} />
            {matrixDirty && (
              <div className="ep-coordinator-callout no-print" role="status">
                <span>
                  수업 배당표에 아직 반영되지 않은 수정이 있어 왼쪽 단계 이동이 잠겼습니다. 상단의 <strong>배당 적용</strong>을 누르거나 되돌린 뒤 이동하세요.
                </span>
              </div>
            )}
          </>
        );
      })()}
      <Modal open={publishOpen} onOpenChange={open=>{if(!saving)setPublishOpen(open);}} title="시간표 확정·배포" description="저장된 시간표를 확정본으로 보존하고 교원에게 안내합니다. 적용 시작일을 확인하세요."><div className="tt-publish-dialog">            <label className="tt-effective-date">
              <span>확정 시간표 적용 시작일</span>
              <input
                type="date"
                min={`${year}-03-01`}
                max={new Date(Date.UTC(year + 1, 2, 0))
                  .toISOString()
                  .slice(0, 10)}
                value={effectiveDate}
                onChange={(e) => setEffectiveDate(e.target.value)}
              />
            </label>
            <Button
              variant="default"
              loading={saving}
              disabled={
                loading || dirty || matrixDirty || version === 0 || !effectiveDate || effectiveDate < `${year}-03-01` || effectiveDate >= `${year+1}-03-01`
              }
              onClick={() => {
                setPublishError("");
                startTransition(async () => {
                  try {
                    const result = await publishTimetable({
                      workspaceId: c.workspace.id,
                      yearId: c.year!.id,
                      version,
                      effectiveDate,
                    });
                    if (!result.ok) setPublishError(result.error);
                    setMessage({
                      text: result.ok
                        ? "시간표를 확정·배포했습니다. 개인 시간표와 알림함에 반영됩니다."
                        : result.error,
                      error: !result.ok,
                    });
                    if (result.ok) {setPublishOpen(false);router.refresh();}
                  } catch {
                    const text = "배포하지 못했습니다. 저장한 시간표는 유지됩니다.";
                    setPublishError(text);
                    setMessage({
                      text,
                      error: true,
                    });
                  }
                });
              }}
            >
              확정·배포
            </Button>
{publishError&&<p role="alert" className="tt-server-error">{publishError}</p>}</div></Modal>
      {operations && stage === "overview" && <DailyOperationsWorkspace context={c} initialDate={initialDate} direct={{document,editable:canWrite,onBusyChange:setMatrixDirty}}/> }
      {operations && stage === "special" && <PlanningResources context={c} document={document} section="operations" onLinks={()=>{}}/>}
      {!operations && (loading || loadFailed ? (
        <section className="panel">{loading?<ContentSkeleton label="시간표 자료를 불러오고 있습니다." rows={5}/>:<>학교 저장본을 불러오지 못해 편집을 잠갔습니다. <Button variant="outline" onClick={()=>window.location.reload()}>불러오기 재시도</Button></>}</section>
      ) : (
        <div hidden={["ledger","summary","exceptions"].includes(stage)}
          className={saving ? "tt-save-locked" : ""}
        >
          <AcademicPlanner
            key={year}
            mode="timetable"
            canWrite={canWrite}
            controlledTab={tab}
            onTabChange={id=>{if(!operations && id==="exceptions"){router.push(`/app/${c.workspace.id}/lesson-operations?year=${year}&view=manage`);return;}setTab(id);}}
            unified
            commonView={commonView}

            settingsResources={<PlanningResources
          section={stage === "special" ? "operations" : "settings"}
          key={year}
          context={c}
          document={document}
          onLinks={(links) => {
            updateSpace((previous) => ({
              ...previous,
              academics: {
                ...previous.academics,
                [String(year)]: {
                  ...previous.academics[String(year)],
                  referenceLinks: links,
                },
              },
            }));
          }}
        />}
            schoolName={c.workspace.name}
            space={liveSpace}
            updateSpace={updateSpace}
            notify={(text: string) => setMessage({ text })}
            onOpenCalendar={() =>
              router.push("/app/" + c.workspace.id + "/calendar?year=" + year + (canPlan(c,"calendar") ? "&view=manage" : ""))
            }
            onOpenCurriculum={() =>
              router.push("/app/" + c.workspace.id + "/curriculum?year=" + year + (canPlan(c,"curriculum") ? "&view=manage" : ""))
            }
            onDirtyChange={setMatrixDirty}
          />
        </div>
      ))}
      {!operations && stage==="audit" && canWrite && <div className="tt-final-actions">
        <Button variant="outline" disabled={loading||saving||matrixDirty} onClick={resetDraft}>전체 시간표 초기화 (배당·활동반·조건·배치)</Button>
        <Button disabled={loading||saving||dirty||matrixDirty||version===0} onClick={()=>{setPublishError("");setPublishOpen(true);}}>확정·배포</Button>
      </div>}
      {!loading && !loadFailed && stage === "summary" && summaryTools && <div className="workspace-related-tools tt-stage-resources">{summaryTools}</div>}
      </WorkSidebarLayout>
    </div>
  );
}
