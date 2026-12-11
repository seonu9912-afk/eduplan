"use client";
import { Disclosure } from "@/components/ui/disclosure";
import { canPlan } from "@/lib/planning-completion";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Check,
  CircleAlert,
  ClipboardCheck,
  Plus,
  Save,
  Sparkles,
  TableProperties,
} from "lucide-react";
import type { Context } from "@/lib/models";
import {
  addGroup,
  addSubject,
  createPlan,
  importMiddleCurriculumDefaults,
} from "@/app/actions";
import { middleRevisionForCohort } from "@/lib/middle-curriculum";
import { orderedCurriculumGroups } from "@/lib/curriculum-group-order";
import {
  classifyCurriculumArea,
  curriculumStandardFor,
  orderedCurriculumSubjectsV3,
  type CurriculumArea,
} from "@/lib/curriculum-standards";
import {
  CurriculumEnhanced,
  type CurriculumDesignActions,
  type CurriculumSelectionControls,
} from "./curriculum-enhanced";
import { canExcludeSubject, creativeActivityGroupName, CREATIVE_ACTIVITY_GROUPS, isCreativeActivityGroup, MIDDLE_2022_GROUPS, type AutonomyGroupKey } from "@/lib/curriculum-design";
import { CurriculumRowSubjectV4 } from "./curriculum-subject-row-v4";
import "./curriculum-simple-v5.css";
import { ManagementTabs } from "@/components/ui/management-tabs";

type Step = 1 | 2;
type ReviewScope = "cohort" | "operating";

export const curriculumCatalogActions = {
  addSubject,
  addGroup,
  createPlan,
  importDefaults: importMiddleCurriculumDefaults,
};
export type CurriculumCatalogActions = typeof curriculumCatalogActions;

const steps = [
  {
    id: 1 as const,
    title: "과목·시수 편성",
    caption: "과목 추가·제외 및 시수 입력",
    icon: TableProperties,
  },
  {
    id: 2 as const,
    title: "교육과정표",
    caption: "3개년·당해연도 확인·확정·출력",
    icon: ClipboardCheck,
  },
];

const AREA_CATALOG_SECTIONS: {
  area: CurriculumArea;
  title: string;
  ariaLabel: string;
  alwaysShow: boolean;
}[] = [
  {
    area: "subject",
    title: "교과·과목",
    ariaLabel: "교과 과목 선택",
    alwaysShow: true,
  },
  {
    area: "autonomy",
    title: "학교자율시간",
    ariaLabel: "학교자율시간 선택",
    alwaysShow: false,
  },
  {
    area: "creative",
    title: "창의적 체험활동",
    ariaLabel: "창의적 체험활동 선택",
    alwaysShow: true,
  },
  {
    area: "free",
    title: "자유학기 활동",
    ariaLabel: "자유학기 활동 선택",
    alwaysShow: false,
  },
];

const namesFrom = (input: string): string[] => [
  ...new Set(
    input
      .split(/[\n\r,;，]+/)
      .map((s) => s.trim())
      .filter(Boolean),
  ),
];

function GroupEditor({
  context: c,
  groupId,
  activityGroup,
  selection,
  onUpdated,
  actions,
  renameEnabled,
  onDraftChange,
}: {
  context: Context;
  groupId: string;
  activityGroup?:string;
  selection: CurriculumSelectionControls;
  onUpdated: () => void;
  actions: CurriculumCatalogActions;
  renameEnabled: boolean;
  onDraftChange: (id: string, dirty: boolean) => void;
}) {
  const group = c.groups.find((g) => g.id === groupId)!;
  const creative=classifyCurriculumArea(group.name,"")==="creative";
  const [newActivityGroup,setNewActivityGroup]=useState(activityGroup??"");
  const subjects = orderedCurriculumSubjectsV3(c.subjects, c.groups).filter(
    (s) => s.group_id === groupId && (!activityGroup||creativeActivityGroupName(s.name,group.name,selection.document.creativeActivityGroups?.[s.id])===activityGroup||!isCreativeActivityGroup(creativeActivityGroupName(s.name,group.name,selection.document.creativeActivityGroups?.[s.id]))),
  );
  const [adding, setAdding] = useState(false);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const enabled = selection.editable;
  const selected = new Set(
    c.subjects
      .filter(
        (subject) => !selection.document.excludedSubjectIds?.includes(subject.id),
      )
      .map((subject) => subject.id),
  );
  useEffect(() => {
    onDraftChange(groupId, !!input.trim() || busy);
  }, [input, busy, groupId, onDraftChange]);
  useEffect(() => () => onDraftChange(groupId, false), [groupId, onDraftChange]);

  async function createSubjects() {
    const names = namesFrom(input);
    if(creative&&!isCreativeActivityGroup(newActivityGroup)){setError("소속 영역을 지정해 주세요.");return;}
    if (!names.length) {
      setError("추가할 과목명을 입력해 주세요.");
      return;
    }
    if (names.some((n) => n.length > 60)) {
      setError("과목명은 60자 이내로 입력해 주세요.");
      return;
    }
    if (names.length > 30) {
      setError("한 번에 30개 과목까지 등록할 수 있어요.");
      return;
    }
    const existing = new Set(c.subjects.filter(s=>s.group_id===groupId).map((s) => s.name.trim()));
    const additions = names.filter((n) => !existing.has(n));
    if (!additions.length) {
      setError("이미 등록된 과목입니다.");
      return;
    }
    setBusy(true);
    setError("");
    let created = 0;
    for (const name of additions) {
      try {
        const response = await actions.addSubject({
          workspace_id: c.workspace.id,
          group_id: groupId,
          name,
        });
        if (!response.ok) {
          setError(name + " 등록 실패: " + response.error);
          break;
        }
        created++;
      } catch {
        setError(name + " 등록 중 연결이 끊어졌습니다.");
        break;
      }
    }
    setBusy(false);
    if (created) {
      selection.includeNewSubjectNames?.(additions.slice(0, created),groupId,creative?newActivityGroup:undefined);
      setInput(additions.slice(created).join("\n"));
      if (created === additions.length) setAdding(false);
      onUpdated();
    }
  }

  return (
    <section className="c5-group" aria-label={group.name + " 교과군"}>
      <header className="c5-group-header">
        <div>
          <strong>{activityGroup??group.name}</strong>
          <span>
            {subjects.filter((subject) => selected.has(subject.id)).length}/
            {subjects.length}개 선택
          </span>
        </div>
        {enabled && !adding && (
          <button
            type="button"
            className="c5-subtle-btn"
            onClick={() => setAdding(true)}
          >
            <Plus size={14} />
            {creative?"활동 추가":"과목 추가"}
          </button>
        )}
      </header>
      {subjects.length ? (
        <div className="c5-subject-list">
          {subjects.map((subject) => {
            const excludable = canExcludeSubject(selection.document, subject.id);
            return (
              <div
                className={
                  "c5-subject" + (selected.has(subject.id) ? " selected" : "")
                }
                key={subject.id}
              >
                <input
                  type="checkbox"
                  aria-label={subject.name + " 편성 과목 선택"}
                  checked={selected.has(subject.id)}
                  disabled={!enabled || busy || (selected.has(subject.id) && !excludable)}
                  title={
                    excludable
                      ? "이번 입학년도 편성에 포함"
                      : "시수 또는 선택과목군이 연결된 과목입니다. 편성을 정리한 뒤 선택 해제할 수 있습니다."
                  }
                  onChange={(event) =>
                    selection.select(subject.id, event.target.checked)
                  }
                />
                <CurriculumRowSubjectV4
                  context={c}
                  subjectId={subject.id}
                  disabled={!enabled || busy || !renameEnabled}
                  canDelete={renameEnabled && enabled && excludable}
                  onSaved={onUpdated}
                />
                {creative && <select aria-label={subject.name+" 소속 영역"} disabled={!enabled||busy||!selected.has(subject.id)||isCreativeActivityGroup(creativeActivityGroupName(subject.name,group.name))} value={creativeActivityGroupName(subject.name,group.name,selection.document.creativeActivityGroups?.[subject.id])} onChange={event=>selection.setCreativeActivityGroup?.(subject.id,event.target.value)}>
                  <option value="소속 미지정" disabled>소속 영역 지정</option>
                  {CREATIVE_ACTIVITY_GROUPS.map(key=><option key={key} value={key}>{key}</option>)}
                </select>}
                {classifyCurriculumArea(group.name,"")==="autonomy" && (
                  <select aria-label={subject.name+" 소속 교과군"} disabled={!enabled||busy||!selected.has(subject.id)}
                    value={selection.document.autonomyGroupKeys?.[subject.id]??""}
                    onChange={event=>selection.setAutonomyGroup?.(subject.id,event.target.value as AutonomyGroupKey|"")}>
                    <option value="">소속 교과군 지정</option>
                    {MIDDLE_2022_GROUPS.filter(rule=>rule.key!=="창체").map(rule=>
                      <option key={rule.key} value={rule.key}>{rule.label}</option>)}
                  </select>
                )}
                {!excludable && <small className="c5-in-use">편성 중</small>}
              </div>
            );
          })}
        </div>
      ) : (
        <p className="c5-group-empty">
          등록된 과목이 없습니다. 오른쪽의 ‘과목 추가’를 눌러 주세요.
        </p>
      )}
      {adding && enabled && (
        <div className="c5-inline-add">
          {creative&&!activityGroup&&<label>소속 영역 <select value={newActivityGroup} onChange={e=>setNewActivityGroup(e.target.value)}><option value="">영역 선택</option>{CREATIVE_ACTIVITY_GROUPS.map(key=><option key={key} value={key}>{key}</option>)}</select></label>}
          <label htmlFor={"c5-add-" + groupId}>{creative?"새 활동명":"새 과목명"}</label>
          <textarea
            id={"c5-add-" + groupId}
            rows={2}
            value={input}
            autoFocus
            onChange={(e) => setInput(e.target.value)}
            placeholder={
              "과목명을 적어 주세요.\n여러 과목은 줄바꿈으로 한꺼번에 입력할 수 있어요."
            }
          />
          <div>
            <button
              type="button"
              className="c5-primary c5-small"
              disabled={busy || !input.trim() || (creative&&!isCreativeActivityGroup(newActivityGroup))}
              onClick={() => void createSubjects()}
            >
              <Plus size={13} />
              {busy ? "등록 중…" : creative?"활동 등록":"과목 등록"}
            </button>
            <button
              type="button"
              className="c5-text-btn"
              disabled={busy}
              onClick={() => {
                setAdding(false);
                setError("");
                setInput("");
              }}
            >
              취소
            </button>
          </div>
        </div>
      )}
      {error && (
        <p className="c5-error" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}

export function CurriculumSimpleV5({
  context: c,
  initialCohort,
  onDirtyChange,
  actions,
  catalogActions = curriculumCatalogActions,
  catalogEditable = true,
  onRefresh,
}: {
  context: Context;
  initialCohort?: string;
  onDirtyChange: (dirty: boolean) => void;
  actions?: CurriculumDesignActions;
  catalogActions?: CurriculumCatalogActions;
  catalogEditable?: boolean;
  onRefresh?: () => void;
}) {
  const router = useRouter();
  const [step, setStep] = useState<Step>(1);
  const [reviewScope, setReviewScope] = useState<ReviewScope>("cohort");
  const seeded = useRef(false);
  const flushRef = useRef<(() => Promise<boolean>) | null>(null);
  const pendingAreaSeedRef = useRef<{
    groupName: string;
    subjects: string[];
    includeFn?: (names: string[],groupId?: string) => void;
  } | null>(null);

  const [cohort, setCohort] = useState(
    Number(initialCohort) || c.year?.year || c.plans[0]?.cohort_year || 2026,
  );
  const [createYear, setCreateYear] = useState(false);
  const [draftYear, setDraftYear] = useState(String(cohort + 1));
  const [newGroup, setNewGroup] = useState("");
  const [showGroupInput, setShowGroupInput] = useState(false);
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [catalogDrafts, setCatalogDrafts] = useState<Record<string, boolean>>({});
  const [selectedCount, setSelectedCount] = useState(0);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const plan = c.plans.find((p) => p.cohort_year === cohort);
  const credits = plan?.unit === "credits";
  const duration = c.grades.length + "개년";
  const currentYear = c.year?.year ?? cohort;
  const groups = orderedCurriculumGroups(c.groups);
  const editable = canPlan(c, "curriculum");
  const hasCatalogDraft =
    !!newGroup.trim() || Object.values(catalogDrafts).some(Boolean);
  const pending = dirty || busy || hasCatalogDraft;
  const cohortYears = Array.from(
    new Set([cohort, ...c.plans.map((p) => p.cohort_year)]),
  ).sort((a, b) => b - a);

  const markCatalogDraft = useCallback(
    (id: string, value: boolean) =>
      setCatalogDrafts((old) => (!!old[id] === value ? old : { ...old, [id]: value })),
    [],
  );

  useEffect(() => {
    onDirtyChange(pending);
  }, [pending, onDirtyChange]);

  useEffect(() => {
    const guard = (event: BeforeUnloadEvent) => {
      if (pending) {
        event.preventDefault();
        event.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", guard);
    return () => window.removeEventListener("beforeunload", guard);
  }, [pending]);

  const refresh = useCallback(() => {
    if (onRefresh) onRefresh();
    else router.refresh();
  }, [onRefresh, router]);

  useEffect(() => {
    if (
      seeded.current ||
      c.schoolType !== "중학교" ||
      !editable ||
      c.subjects.length ||
      c.groups.length
    )
      return;
    seeded.current = true;
    void catalogActions
      .importDefaults({
        workspaceId: c.workspace.id,
        revision: middleRevisionForCohort(cohort),
      })
      .then((result) => {
        if (result.ok) refresh();
        else setError(result.error);
      })
      .catch(() =>
        setError("기본 과목을 불러오지 못했습니다. 다시 불러오기를 이용해 주세요."),
      );
    // Initialize only an empty editable school catalog, without touching hours.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [c.workspace.id, c.schoolType, c.subjects.length, editable]);

  // Complete pending area seed once newly created group appears in context
  useEffect(() => {
    const task = pendingAreaSeedRef.current;
    if (!task) return;
    const targetGroup = c.groups.find((g) => g.name.trim() === task.groupName);
    if (!targetGroup) return;
    pendingAreaSeedRef.current = null;
    void (async () => {
      setBusy(true);
      const existing = new Set(
        c.subjects
          .filter((s) => s.group_id === targetGroup.id)
          .map((s) => s.name.trim()),
      );
      const createdNames: string[] = [];
      for (const name of task.subjects) {
        if (existing.has(name)) continue;
        const res = await catalogActions.addSubject({
          workspace_id: c.workspace.id,
          group_id: targetGroup.id,
          name,
        });
        if (res.ok) createdNames.push(name);
      }
      setBusy(false);
      if (createdNames.length) {
        task.includeFn?.(createdNames,targetGroup.id);
        setNotice(`${task.groupName} 영역(${createdNames.join(", ")})을 추가했습니다.`);
        refresh();
      }
    })();
  }, [c.groups, c.subjects, c.workspace.id, catalogActions, refresh]);

  async function ensureFlushed(): Promise<boolean> {
    if (busy || hasCatalogDraft) {
      setError(
        "입력 중인 과목·교과군 내용이 있습니다. 등록을 마치거나 취소한 뒤 이동해 주세요.",
      );
      return false;
    }
    if (dirty && flushRef.current) {
      const ok = await flushRef.current();
      if (!ok) {
        setError("변경사항을 저장하지 못했습니다. 오류를 확인한 뒤 다시 시도해 주세요.");
        return false;
      }
    }
    return true;
  }

  async function chooseYear(year: number) {
    if (!(await ensureFlushed())) return;
    if (!Number.isInteger(year) || year < 2000 || year > 2100) {
      setError("입학년도는 2000~2100년 사이로 지정해 주세요.");
      return;
    }
    setCohort(year);
    setSelectedCount(0);
    setStep(1);
    setReviewScope("cohort");
    setError("");
    setNotice("");
    setCreateYear(false);
  }

  async function startPlan() {
    if (!editable || busy) return;
    setBusy(true);
    setError("");
    try {
      const result = await catalogActions.createPlan(c.workspace.id, cohort);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      refresh();
      setNotice("편성표를 준비했습니다. 사용할 과목을 선택해 주세요.");
    } catch {
      setError("편성표를 만들지 못했습니다. 다시 시도해 주세요.");
    } finally {
      setBusy(false);
    }
  }

  async function importDefaults(revision: "2015" | "2022") {
    if (!editable || pending) return;
    setBusy(true);
    setError("");
    try {
      const result = await catalogActions.importDefaults({
        workspaceId: c.workspace.id,
        revision,
      });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setNotice(
        "기본 과목 목록을 보완했습니다. 이번 편성에 사용할 과목을 확인해 주세요.",
      );
      refresh();
    } catch {
      setError("기본 과목을 불러오지 못했습니다.");
    } finally {
      setBusy(false);
    }
  }

  async function seedAreaTemplate(
    groupName: string,
    subjectNames: string[],
    selection: CurriculumSelectionControls,
  ) {
    if (!editable || busy) return;
    setBusy(true);
    setError("");
    try {
      const existingGroup = c.groups.find((g) => g.name.trim() === groupName);
      if (existingGroup) {
        const existingSubjects = new Set(
          c.subjects
            .filter((s) => s.group_id === existingGroup.id)
            .map((s) => s.name.trim()),
        );
        for (const subject of c.subjects.filter(s=>s.group_id===existingGroup.id && subjectNames.includes(s.name.trim()))) {
          if (selection.document.excludedSubjectIds?.includes(subject.id)) selection.select(subject.id,true);
        }
        const createdNames: string[] = [];
        for (const name of subjectNames) {
          if (existingSubjects.has(name)) continue;
          const res = await catalogActions.addSubject({
            workspace_id: c.workspace.id,
            group_id: existingGroup.id,
            name,
          });
          if (!res.ok) {
            setError(`${name} 추가 실패: ${res.error}`);
            break;
          }
          createdNames.push(name);
        }
        if (createdNames.length) {
          selection.includeNewSubjectNames?.(createdNames,existingGroup.id);
          setNotice(`${groupName} 영역을 보완했습니다.`);
          refresh();
        } else {
          setNotice(`${groupName} 기본 항목이 이미 등록되어 있습니다.`);
        }
      } else {
        const res = await catalogActions.addGroup(c.workspace.id, groupName);
        if (!res.ok) {
          setError(`${groupName} 교과군 추가 실패: ${res.error}`);
          return;
        }
        pendingAreaSeedRef.current = {
          groupName,
          subjects: subjectNames,
          includeFn: selection.includeNewSubjectNames,
        };
        refresh();
      }
    } catch {
      setError(`${groupName} 항목을 추가하지 못했습니다.`);
    } finally {
      setBusy(false);
    }
  }

  async function addNewGroup() {
    if (!editable || busy || !newGroup.trim()) return;
    setBusy(true);
    setError("");
    try {
      const result = await catalogActions.addGroup(
        c.workspace.id,
        newGroup.trim(),
      );
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setNewGroup("");
      setShowGroupInput(false);
      refresh();
    } catch {
      setError("교과군을 추가하지 못했습니다.");
    } finally {
      setBusy(false);
    }
  }

  async function advance(target: Step) {
    if (target === step) return;
    if (!(await ensureFlushed())) return;
    if (target > 1 && reviewScope === "cohort" && (!plan || !selectedCount)) {
      setError("먼저 편성할 과목을 한 개 이상 선택해 주세요.");
      return;
    }
    setStep(target);
    setError("");
    setNotice("");
  }

  const standardProfile = curriculumStandardFor(c.schoolType, cohort, credits);
  const freeActivityDefaults = standardProfile?.freeActivities ?? [
    "주제선택활동",
    "진로탐색활동",
  ];
  const revisionCaption = standardProfile?.label ?? `${c.schoolType} 교육과정`;
  const hasAutonomyGroup = groups.some(
    (g) => classifyCurriculumArea(g.name, "") === "autonomy",
  );
  const hasFreeGroup = groups.some(
    (g) => classifyCurriculumArea(g.name, "") === "free",
  );

  const renderSubjects = (selection: CurriculumSelectionControls, groupId?: string,activityGroup?:string) => groupId ? (
    <GroupEditor key={groupId+"|"+(activityGroup??"")} context={c} groupId={groupId} activityGroup={activityGroup} selection={selection}
      actions={catalogActions} renameEnabled={false} onUpdated={refresh} onDraftChange={markCatalogDraft} />
  ) : (
    <>
      <p className="c5-selection-help">
        체크한 과목만 편성표와 교육과정표에 표시됩니다. 시수나 선택과목군이 연결된
        과목은 기존 입력을 보호하기 위해 선택 해제가 제한됩니다.
      </p>
      {c.schoolType === "중학교" && editable && (
        <Disclosure
          className="c5-catalog-import no-print"
          compact
          label="기본 과목·영역 빠른 보완"
        >
          <div>
            <button
              type="button"
              disabled={pending}
              onClick={() => void importDefaults("2015")}
            >
              2015 개정 불러오기
            </button>
            <button
              type="button"
              disabled={pending}
              onClick={() => void importDefaults("2022")}
            >
              2022 개정 불러오기
            </button>
            <button
              type="button"
              disabled={pending}
              onClick={() =>
                void seedAreaTemplate(
                  "학교자율시간",
                  ["학교자율시간"],
                  selection,
                )
              }
            >
              <Sparkles size={12} />
              학교자율시간 추가
            </button>
            <button
              type="button"
              disabled={pending}
              onClick={() =>
                void seedAreaTemplate(
                  "자유학기 활동",
                  [...freeActivityDefaults],
                  selection,
                )
              }
            >
              <Sparkles size={12} />
              자유학기 활동 추가 ({revisionCaption})
            </button>
          </div>
        </Disclosure>
      )}
      {AREA_CATALOG_SECTIONS.map((sec) => {
        const areaGroups = groups.filter(
          (g) => classifyCurriculumArea(g.name, "") === sec.area,
        );
        if (!areaGroups.length && !sec.alwaysShow) return null;
        return (
          <section key={sec.area} aria-label={sec.ariaLabel}>
            <h3 className="c5-selection-heading">{sec.title}</h3>
            <div className="c5-group-grid">
              {areaGroups.map((group) => (
                <GroupEditor
                  key={group.id}
                  context={c}
                  groupId={group.id}
                  selection={selection}
                  actions={catalogActions}
                  renameEnabled={catalogEditable}
                  onUpdated={refresh}
                  onDraftChange={markCatalogDraft}
                />
              ))}
            </div>
          </section>
        );
      })}
      {c.schoolType === "중학교" &&
        editable &&
        (!hasAutonomyGroup || !hasFreeGroup) && (
          <div className="c5-quick-areas no-print">
            {!hasAutonomyGroup && (
              <button
                type="button"
                className="c5-subtle-btn"
                disabled={pending}
                onClick={() =>
                  void seedAreaTemplate(
                    "학교자율시간",
                    ["학교자율시간"],
                    selection,
                  )
                }
              >
                <Plus size={13} />
                학교자율시간 영역 만들기
              </button>
            )}
            {!hasFreeGroup && (
              <button
                type="button"
                className="c5-subtle-btn"
                disabled={pending}
                onClick={() =>
                  void seedAreaTemplate(
                    "자유학기 활동",
                    [...freeActivityDefaults],
                    selection,
                  )
                }
              >
                <Plus size={13} />
                자유학기 활동 영역 만들기
              </button>
            )}
          </div>
        )}
      {editable && (
        <div className="c5-add-group no-print">
          {!showGroupInput ? (
            <button type="button" onClick={() => setShowGroupInput(true)}>
              <Plus size={16} />
              교과군 추가
            </button>
          ) : (
            <form
              onSubmit={(event) => {
                event.preventDefault();
                void addNewGroup();
              }}
            >
              <label htmlFor="c5-group-name">새 교과군 이름</label>
              <input
                id="c5-group-name"
                value={newGroup}
                maxLength={60}
                onChange={(event) => setNewGroup(event.target.value)}
              />
              <div>
                <button
                  type="submit"
                  className="c5-primary"
                  disabled={busy || !newGroup.trim()}
                >
                  교과군 등록
                </button>
                <button
                  type="button"
                  className="c5-text-btn"
                  onClick={() => {
                    setShowGroupInput(false);
                    setNewGroup("");
                  }}
                >
                  취소
                </button>
              </div>
            </form>
          )}
        </div>
      )}
    </>
  );

  const effectiveView: ReviewScope = step === 2 ? reviewScope : "cohort";
  const showEditor = !!plan || effectiveView === "operating";

  return (
    <div className="c5-page" data-step={step}>
      <ManagementTabs
        label="교육과정 편성 단계"
        items={steps.map((item) => ({
          id: item.id,
          label: item.title,
          icon: item.icon,
          description:
            credits && item.id === 1 ? "과목 및 학기별 학점 입력" : item.caption,
        }))}
        value={step}
        onChange={(next) => void advance(next)}
        disabled={busy}
      />

      {/* Compact single-row cohort & scope header (Spec VIII-8) */}
      <header className="c5-hero ep-workbar ep-management-workbar">
        <h1 className="ep-screen-reader-title">교육과정 편성</h1>
        <div className="c5-year-control no-print">
          <label className="sr-only" htmlFor="c5-year-select">
            입학년도
          </label>
          <div className="c5-year-row">
            <select
              id="c5-year-select"
              value={cohort}
              disabled={effectiveView === "operating"}
              onChange={(event) => void chooseYear(Number(event.target.value))}
            >
              {cohortYears.map((year) => (
                <option key={year} value={year}>
                  {year}학년도 입학생
                </option>
              ))}
            </select>
            {step === 1 && editable && effectiveView === "cohort" && (
              <button
                type="button"
                className="c5-icon-button"
                title="새 입학년도 선택"
                onClick={() => setCreateYear((value) => !value)}
              >
                <Plus size={16} />
              </button>
            )}
          </div>
          {step === 1 && createYear && (
            <div className="c5-year-new">
              <input
                aria-label="새 입학년도"
                type="number"
                min="2000"
                max="2100"
                value={draftYear}
                onChange={(event) => setDraftYear(event.target.value)}
              />
              <button
                type="button"
                onClick={() => void chooseYear(Number(draftYear))}
              >
                선택
              </button>
            </div>
          )}
        </div>

        {step === 2 && (
          <div
            className="c5-scope-toggle no-print"
            role="group"
            aria-label="교육과정표 보기 범위"
          >
            <button
              type="button"
              aria-pressed={reviewScope === "cohort"}
              className={reviewScope === "cohort" ? "active" : ""}
              onClick={() => setReviewScope("cohort")}
            >
              입학년도별 {duration}
            </button>
            <button
              type="button"
              aria-pressed={reviewScope === "operating"}
              className={reviewScope === "operating" ? "active" : ""}
              onClick={() => setReviewScope("operating")}
            >
              당해연도 ({currentYear}학년도)
            </button>
          </div>
        )}

        <div className="c5-hero-meta">
          <span className="c5-count">
            {effectiveView === "operating"
              ? `${currentYear}학년도 전체 학년 통합`
              : `${revisionCaption} · ${duration} · ${selectedCount}개 과목`}
          </span>
          {(busy || pending) && (
            <span
              className="ep-status"
              role="status"
              data-tone={busy ? "neutral" : "warning"}
            >
              {busy ? "처리 중" : "저장 필요"}
            </span>
          )}
        </div>
      </header>

      {error && (
        <div className="c5-banner c5-banner-error" role="alert">
          <CircleAlert size={16} />
          {error}
          <button
            type="button"
            aria-label="오류 닫기"
            onClick={() => setError("")}
          >
            ×
          </button>
        </div>
      )}
      {notice && (
        <div className="c5-banner" role="status">
          <Check size={15} />
          {notice}
        </div>
      )}

      <section className={"c5-stage" + (step === 1 ? " c5-stage-edit" : "")}>
        <h2 className="sr-only">
          {step === 1
            ? credits
              ? "과목 및 학점 편성"
              : "과목 및 시수 편성"
            : effectiveView === "operating"
              ? `${currentYear}학년도 당해연도 교육과정표`
              : `${cohort}학년도 입학생 교육과정표`}
        </h2>

        {showEditor ? (
          <div className="c5-editor-holder">
            <CurriculumEnhanced
              key={effectiveView === "operating" ? `operating-${currentYear}` : plan!.id}
              context={c}
              view={effectiveView}
              cohort={cohort}
              simpleStep={step === 1 ? "hours" : "review"}
              actions={actions}
              catalogEditable={catalogEditable}
              renderSubjects={renderSubjects}
              onEnableFreeActivities={selection=>void seedAreaTemplate("자유학기 활동",[...freeActivityDefaults],selection)}
              onSelectionCount={setSelectedCount}
              onDirtyChange={setDirty}
              flushRef={flushRef}
            />
          </div>
        ) : (
          <div className="c5-wait">
            <BookOpen size={24} />
            <strong>{cohort}학년도 입학생 편성 시작</strong>
            <p>편성표를 준비한 뒤 과목 목록에서 사용할 과목을 선택합니다.</p>
            {editable && (
              <button
                type="button"
                className="c5-primary"
                disabled={busy}
                onClick={() => void startPlan()}
              >
                편성 시작
              </button>
            )}
          </div>
        )}

        <div className="c5-stage-footer no-print">
          {step > 1 && (
            <button
              type="button"
              className="c5-secondary"
              onClick={() => void advance(1)}
            >
              <ArrowLeft size={15} />
              편성 화면으로
            </button>
          )}
          <span>
            {pending ? (
              <>
                <Save size={14} />
                입력 중이거나 저장되지 않은 변경사항이 있습니다.
              </>
            ) : step === 1 ? (
              "과목 선택과 시수는 이 입학년도에만 적용됩니다."
            ) : effectiveView === "operating" ? (
              `${currentYear}학년도에 재학 중인 각 학년 입학년도 편성을 자동 조합하여 표시합니다.`
            ) : (
              "입력 내용이 저장되어 있습니다."
            )}
          </span>
          {step === 1 && (
            <button
              type="button"
              className="c5-primary"
              disabled={busy || !plan || !selectedCount}
              onClick={() => void advance(2)}
            >
              교육과정표 보기
              <ArrowRight size={16} />
            </button>
          )}
        </div>
      </section>
    </div>
  );
}
