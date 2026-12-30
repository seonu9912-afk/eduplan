'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { DynamicTableEditor } from '../../../src/components/ui/dynamic-table';
import { Button } from '../../../src/components/ui/button';
import { Modal } from '../../../src/components/common';
import { confirmDialog } from '../../../src/components/ui/feedback-dialog';
import { toast } from '../../../src/lib/toast-store';
import {
  allocations,
  allocationReferenceDeltas,
  composeActivities,
  composeJoint,
  reconcileAllocationDraftLabels,
  syncAllocationRowIdentity,
} from '../../../src/lib/allocation-sheet';
import { timetableConfig } from '../lib/timetable-solver';
import { hasSpecialRules } from '../lib/teacher-hours-grid';

function label(items, id) {
  const name = items.find((i) => i.id === id)?.label;
  return items.filter((i) => i.label === name).length > 1 ? name + ' · ' + id : name;
}

function hydrate(plan, cfg) {
  const rows = new Map();
  const add = (lesson, key) => {
    const teacher = label(plan.teachers, lesson.teacherId);
    const subject = label(plan.subjects, lesson.subjectId);
    if (!teacher || !subject) return;
    let id = lesson.rowId ?? lesson.id;
    const existing = rows.get(id);
    if (
      existing &&
      (existing.cells[key] != null ||
        existing.cells.__teacherId !== lesson.teacherId ||
        existing.cells.__subjectId !== lesson.subjectId)
    ) {
      id = lesson.id;
    }
    const row = rows.get(id) ?? {
      id,
      cells: {
        teacher: [teacher],
        subject: [subject],
        short: lesson.short ?? '',
        __teacherId: lesson.teacherId,
        __teacherLabel: teacher,
        __subjectId: lesson.subjectId,
        __subjectLabel: subject,
      },
    };
    row.cells[key] = lesson.hours;
    rows.set(id, row);
  };
  cfg.lessons
    .filter((l) => !hasSpecialRules(l) && plan.classes.some((c) => c.id === l.scopeId))
    .forEach((l) => add(l, 'class-' + l.scopeId));
  (cfg.pendingActivities ?? []).forEach((l) => add(l, 'extra'));
  return [...rows.values()];
}

export function AllocationSheet({
  plan,
  cfg,
  editPlan,
  onDirty,
  canWrite = true,
  userId,
  references = [],
  draftReferences = null,
  toolbarActions = null,
}) {
  const [semester, setSemester] = useState(1);
  const [compareDraft, setCompareDraft] = useState(false);
  const activeReferences = useMemo(
    () => (compareDraft && draftReferences?.length ? draftReferences : references ?? []),
    [compareDraft, draftReferences, references],
  );
  const adapter = useMemo(
    () => allocations(plan, { references: activeReferences, semester }),
    [plan, activeReferences, semester],
  );
  const [draft, setDraft] = useState(null);
  const [message, setMessage] = useState('');
  const [externalConflict, setExternalConflict] = useState(false);
  const ownUpdate = useRef(false);
  const draftDirtyRef = useRef(false);

  const rows = useMemo(() => hydrate(plan, cfg), [plan, cfg]);
  const rosterSignature = useMemo(
    () =>
      JSON.stringify({
        teachers: plan.teachers ?? [],
        subjects: plan.subjects ?? [],
        classes: plan.classes ?? [],
      }),
    [plan.teachers, plan.subjects, plan.classes],
  );
  const lessonsSignature = useMemo(
    () =>
      JSON.stringify({
        lessons: cfg.lessons ?? [],
        pending: cfg.pendingActivities ?? [],
      }),
    [cfg.lessons, cfg.pendingActivities],
  );

  // When teacher/subject display names or references update, reconcile draft labels by ID without discarding edits.
  useEffect(() => {
    setDraft((prev) =>
      prev
        ? reconcileAllocationDraftLabels(prev, plan, {
            references: activeReferences,
            semester,
          })
        : null,
    );
  }, [rosterSignature, plan, activeReferences, semester]);

  // When external lesson allocations change, preserve unsaved conflicting drafts and offer explicit resolution.
  const prevLessonsSig = useRef(lessonsSignature);
  useEffect(() => {
    if (prevLessonsSig.current === lessonsSignature) return;
    prevLessonsSig.current = lessonsSignature;
    if (ownUpdate.current) {
      ownUpdate.current = false;
      return;
    }
    if (draftDirtyRef.current) {
      setExternalConflict(true);
      return;
    }
    setDraft(null);
    setMessage('');
    onDirty(false);
  }, [lessonsSignature, onDirty]);

  const table = draft ?? adapter.sheet(rows);
  const editableSet = useMemo(() => {
    const editableIds = new Set(rows.map((r) => r.id));
    return new Set(
      (cfg.lessons ?? []).filter(
        (l) =>
          !hasSpecialRules(l) &&
          editableIds.has(l.rowId ?? l.id) &&
          plan.classes.some((c) => c.id === l.scopeId),
      ),
    );
  }, [cfg.lessons, plan.classes, rows]);

  const deltaReport = useMemo(
    () =>
      allocationReferenceDeltas(
        table,
        plan,
        cfg.lessons ?? [],
        editableSet,
        activeReferences,
        semester,
      ),
    [table, plan, cfg.lessons, editableSet, activeReferences, semester],
  );

  const mismatchCount = useMemo(() => {
    let count = 0;
    for (const entry of deltaReport.byCellKey.values()) {
      if (entry.delta != null && entry.delta !== 0) count += 1;
    }
    return count;
  }, [deltaReport.byCellKey]);

  const summaryRows = useMemo(() => {
    const classTotals = {};
    let lockedExtra = 0;
    const groupById = new Map((plan.groups ?? []).map((g) => [g.id, g]));
    for (const l of cfg.lessons ?? []) {
      if (editableSet.has(l)) continue;
      const hours = Number(l.hours || 0);
      if (l.scope === 'class') {
        classTotals['class-' + l.scopeId] = (classTotals['class-' + l.scopeId] ?? 0) + hours;
        lockedExtra += hours;
      } else if (l.scope === 'group') {
        const group = groupById.get(l.scopeId);
        for (const cid of group?.classIds ?? []) {
          classTotals['class-' + cid] = (classTotals['class-' + cid] ?? 0) + hours;
        }
        lockedExtra += hours;
      }
    }
    const cells = { teacher: '학급별 합계 (특수·합반 포함)', subject: '', short: '' };
    let grand = lockedExtra;
    for (const cls of plan.classes ?? []) {
      const key = 'class-' + cls.id;
      const sheetSum = table.rows.reduce((sum, r) => sum + Number(r.cells[key] ?? 0), 0);
      const total = sheetSum + (classTotals[key] ?? 0);
      cells[key] = total;
      grand += sheetSum;
    }
    const extraSum = table.rows.reduce((sum, r) => sum + Number(r.cells.extra ?? 0), 0);
    cells.extra = extraSum;
    cells.total = grand + extraSum;
    return [{ id: 'allocation-summary', label: '학급별 합계', cells }];
  }, [cfg.lessons, editableSet, plan.classes, plan.groups, table.rows]);

  const update = (next) => {
    if (!canWrite) return;
    const synced = {
      ...next,
      rows: next.rows.map((row) => syncAllocationRowIdentity(row, plan)),
    };
    try {
      const { regular, pending } = adapter.decode(synced);
      // Existing demands keep their identifiers and detailed rules. Never flatten joint or blocked lessons.
      const editable = [...editableSet];
      const locked = (cfg.lessons ?? []).filter((l) => !editableSet.has(l));
      const lessons = regular.map((input) => {
        const old = editable.find(
          (l) => (l.rowId ?? l.id) === input.rowId && l.scopeId === input.scopeId,
        );
        return {
          scope: 'class',
          room: '',
          block: 1,
          syncKey: '',
          fixedDay: 0,
          fixedPeriod: 0,
          ...old,
          ...input,
          id: old?.id ?? input.id,
        };
      });
      if (new Set(lessons.map((l) => l.id)).size !== lessons.length) {
        throw Error('배당 ID가 겹칩니다. 행을 다시 확인하세요.');
      }
      ownUpdate.current = true;
      draftDirtyRef.current = false;
      editPlan((p) => ({
        ...p,
        timetableConfig: {
          ...timetableConfig(p),
          lessons: [...locked, ...lessons],
          pendingActivities: pending,
        },
      }));
      setMessage('');
      onDirty(false);
    } catch (error) {
      const errMsg = error instanceof Error ? error.message : '수업 배당 입력을 확인하세요.';
      draftDirtyRef.current = true;
      setMessage(errMsg);
      onDirty(true);
      toast.error(errMsg, { key: 'allocation-sheet-error' });
    }
    setDraft(synced);
  };

  const ribbonControls = (
    <>
      <select
        aria-label="교육과정 기준 학기"
        value={semester}
        onChange={(e) => setSemester(Number(e.target.value))}
      >
        <option value={1}>1학기 기준</option>
        <option value={2}>2학기 기준</option>
      </select>
      {draftReferences?.length > 0 && (
        <Button
          variant={compareDraft ? 'default' : 'outline'}
          size="sm"
          aria-pressed={compareDraft}
          onClick={() => setCompareDraft((v) => !v)}
        >
          {compareDraft ? '작업본 비교 중' : '작업본과 비교'}
        </Button>
      )}
      {toolbarActions}
    </>
  );

  return (
    <>
      <DynamicTableEditor
        mode={canWrite ? 'write' : 'read'}
        allowRows={canWrite}
        allowArchive={false}
        allowFormatting={false}
        userId={userId}
        extraToolbar={ribbonControls}
        calculated={adapter.calculated}
        summaryRows={summaryRows}
        table={table}
        renderDisplay={({ column, row, value }) => {
          if (!column.id.startsWith('class-')) return undefined;
          const subjectId =
            typeof row.cells.__subjectId === 'string' ? row.cells.__subjectId : '';
          if (!subjectId) return undefined;
          const classId = column.id.slice(6);
          const info = deltaReport.byCellKey.get(`${subjectId}|${classId}`);
          if (!info || info.target == null) return undefined;
          const numText = value == null || value === '' ? '' : String(value);
          const deltaLabel =
            info.delta === 0 ? `기준 ${info.target}` : `${info.delta > 0 ? '+' : ''}${info.delta}`;
          const tooltip = `교육과정(${compareDraft ? '작업본' : '공개본'} ${semester}학기) 기준 ${info.target}시간 · 학급 배당 ${info.actual}시간 (${info.delta === 0 ? '일치' : `차이 ${deltaLabel}`})`;
          return (
            <span className="tt-alloc-cell-ref" title={tooltip}>
              <span>{numText}</span>
              <small
                className={
                  info.delta === 0
                    ? 'tt-alloc-delta-ok'
                    : info.delta < 0
                      ? 'tt-alloc-delta-short'
                      : 'tt-alloc-delta-over'
                }
              >
                {deltaLabel}
              </small>
            </span>
          );
        }}
        onDeleteRows={
          canWrite
            ? async (targetRows, remove) => {
                if (
                  await confirmDialog(
                    `선택한 수업 배당 ${targetRows.length}개 행을 삭제할까요? 합반·특별실 조건이 있는 수업은 유지됩니다.`,
                  )
                ) {
                  remove();
                }
              }
            : undefined
        }
        onChange={update}
      />
      {message && (
        <span className="sr-only" role="alert">
          {message}
        </span>
      )}
      <p className="tt-caption">
        합반·특별실·연속수업 등 조건이 있는 수업은 상세 배정표에서 수정하며, 하단 합계에는 특수·합반 시수가 함께 집계됩니다.
        {activeReferences.length > 0 && (
          <>
            {' '}
            · 교육과정 {compareDraft ? '작업본' : '공개본'}({semester}학기) 기준 연결됨
            {mismatchCount > 0 ? ` (시수 차이 ${mismatchCount}칸)` : ' (전체 일치)'}
          </>
        )}
      </p>
      <Modal
        open={externalConflict}
        onOpenChange={setExternalConflict}
        title="외부 변경과 작성 중인 시수표가 겹쳤습니다"
        description="다른 영역(상세 배정표·엑셀 가져오기 등)에서 수업 배당이 변경되었습니다. 반영 방식을 선택하세요."
      >
        <div className="heading-actions" style={{ justifyContent: 'flex-end', marginTop: '12px' }}>
          <Button variant="ghost" onClick={() => setExternalConflict(false)}>
            취소
          </Button>
          <Button
            variant="outline"
            onClick={() => {
              setExternalConflict(false);
            }}
          >
            내 작성 유지
          </Button>
          <Button
            onClick={() => {
              draftDirtyRef.current = false;
              setDraft(null);
              setMessage('');
              setExternalConflict(false);
              onDirty(false);
            }}
          >
            외부 변경 유지
          </Button>
        </div>
      </Modal>
    </>
  );
}

export function ActivityBuilder({ plan, cfg, editPlan, canWrite = true }) {
  const [selected, setSelected] = useState([]);
  const [classes, setClasses] = useState([]);
  const [error, setError] = useState('');
  const choices = cfg.pendingActivities ?? [];
  const toggle = (set, id) =>
    set((old) => (old.includes(id) ? old.filter((x) => x !== id) : [...old, id]));
  if (!choices.length) return null;
  function submit() {
    if (!canWrite) return;
    try {
      const bundle = composeActivities(
        choices.filter((x) => selected.includes(x.id)),
        classes,
        crypto.randomUUID(),
      );
      const picked = new Set(selected);
      editPlan((p) => {
        const currentCfg = timetableConfig(p);
        return {
          ...p,
          timetableModelVersion: 2,
          groups: [...p.groups, ...bundle.groups],
          groupSplits: { ...p.groupSplits, ...bundle.groupSplits },
          timetableConfig: {
            ...currentCfg,
            lessons: [...(currentCfg.lessons ?? []), ...bundle.lessons],
            pendingActivities: (currentCfg.pendingActivities ?? []).filter(
              (x) => !picked.has(x.id),
            ),
          },
        };
      });
      setClasses([]);
      setSelected([]);
      setError('');
    } catch (e) {
      const msg = e instanceof Error ? e.message : '활동반 구성 오류';
      setError(msg);
      toast.error(msg, { key: 'activity-builder-error' });
    }
  }
  return (
    <section className="tt-panel">
      <h3>N+1 수업 구성</h3>
      {choices.map((row) => (
        <label key={row.id}>
          <input
            type="checkbox"
            disabled={!canWrite}
            checked={selected.includes(row.id)}
            onChange={() => toggle(setSelected, row.id)}
          />
          {label(plan.teachers, row.teacherId)} · {label(plan.subjects, row.subjectId)} · {row.hours}시간
        </label>
      ))}
      {[...new Set(plan.classes.map((c) => c.grade))].map((grade) => (
        <div key={grade} className="heading-actions">
          <strong>{grade}학년</strong>
          {plan.classes
            .filter((c) => c.grade === grade)
            .map((c) => (
              <Button
                key={c.id}
                disabled={!canWrite}
                variant={classes.includes(c.id) ? 'default' : 'outline'}
                aria-pressed={classes.includes(c.id)}
                onClick={() => toggle(setClasses, c.id)}
              >
                {c.label}
              </Button>
            ))}
        </div>
      ))}
      <Button disabled={!canWrite} onClick={submit}>
        {classes.length}학급 → {selected.length}개 활동반 구성
      </Button>
      {error && (
        <span className="sr-only" role="alert">
          {error}
        </span>
      )}
    </section>
  );
}

export function JointBuilder({ plan, cfg, editPlan, canWrite = true }) {
  const [selected, setSelected] = useState([]);
  const [error, setError] = useState('');
  const choices = cfg.lessons.filter(
    (l) =>
      l.scope === 'class' &&
      !l.syncKey &&
      !l.additionalTeachers?.length &&
      !l.leadPolicy,
  );
  const joints = plan.groups.filter((g) => Array.isArray(g.jointSources));
  const bundles = [
    ...new Set(Object.values(plan.groupSplits ?? {}).map((s) => s.bundleId)),
  ];
  const placed = (items) =>
    [...plan.weekly, ...(plan.overrides ?? [])].some((s) =>
      items.some(
        (l) =>
          s.allocationId === l.id ||
          (s.scope === l.scope &&
            s.scopeId === l.scopeId &&
            (!s.allocationId || l.scope === 'group')),
      ),
    );
  const reportError = (msg) => {
    setError(msg);
    toast.error(msg, { key: 'joint-builder-error' });
  };
  function build() {
    if (!canWrite) return;
    try {
      const rows = choices.filter((l) => selected.includes(l.id));
      if (rows.length !== selected.length || placed(rows)) {
        throw Error('배당이 변경되었거나 배치된 수업입니다. 배치를 먼저 해제하세요.');
      }
      const { group, lesson } = composeJoint(
        rows,
        crypto.randomUUID(),
        '합반 · ' + rows.map((l) => label(plan.classes, l.scopeId)).join(', '),
      );
      const picked = new Set(selected);
      editPlan((p) => {
        const currentCfg = timetableConfig(p);
        return {
          ...p,
          timetableModelVersion: 2,
          groups: [...p.groups, group],
          timetableConfig: {
            ...currentCfg,
            lessons: [
              ...(currentCfg.lessons ?? []).filter((l) => !picked.has(l.id)),
              lesson,
            ],
          },
        };
      });
      setSelected([]);
      setError('');
    } catch (e) {
      reportError(e instanceof Error ? e.message : '합반 구성 오류');
    }
  }
  function undo(groups, originals) {
    if (!canWrite) return;
    const ids = new Set(groups.map((g) => g.id));
    const items = cfg.lessons.filter((l) => l.scope === 'group' && ids.has(l.scopeId));
    const remaining = cfg.lessons.filter((l) => !items.includes(l));
    if (
      items.length !== groups.length ||
      groups.some(
        (g) => items.filter((l) => l.scopeId === g.id && l.id === g.id).length !== 1,
      ) ||
      placed(items)
    ) {
      return reportError('구성에 연결된 배당과 기존 배치를 먼저 확인해 주세요.');
    }
    const pending = cfg.pendingActivities ?? [];
    if (
      originals
        ? originals.some((r) => remaining.some((l) => l.id === r.id))
        : items.some(
            (l) => !l.allocationId || pending.some((r) => r.id === l.allocationId),
          )
    ) {
      return reportError('원본 배당의 식별자를 확인해 주세요.');
    }
    editPlan((p) => {
      const currentCfg = timetableConfig(p);
      const currentPending = currentCfg.pendingActivities ?? [];
      const currentRemaining = (currentCfg.lessons ?? []).filter(
        (l) => !(l.scope === 'group' && ids.has(l.scopeId)),
      );
      return {
        ...p,
        groups: p.groups.filter((g) => !ids.has(g.id)),
        groupSplits: Object.fromEntries(
          Object.entries(p.groupSplits ?? {}).filter(([key]) => !ids.has(key)),
        ),
        timetableConfig: {
          ...currentCfg,
          lessons: [...currentRemaining, ...(originals ?? [])],
          pendingActivities: originals
            ? currentPending
            : [
                ...currentPending,
                ...items.map((l) => ({
                  id: l.allocationId,
                  subjectId: l.subjectId,
                  teacherId: l.teacherId,
                  short: l.short ?? '',
                  hours: l.hours,
                })),
              ],
        },
      };
    });
    setError('');
  }
  if (choices.length < 2 && !joints.length && !bundles.length) return null;
  return (
    <section className="tt-panel">
      <h3>일반 배당 합반</h3>
      <p>같은 과목과 시수의 학급을 묶습니다. 해제하면 합반 전의 배당과 조건으로 돌아갑니다.</p>
      <div className="tt-class-checks">
        {choices.map((l) => (
          <label key={l.id}>
            <input
              type="checkbox"
              disabled={!canWrite}
              checked={selected.includes(l.id)}
              onChange={() =>
                setSelected((ids) =>
                  ids.includes(l.id)
                    ? ids.filter((id) => id !== l.id)
                    : [...ids, l.id],
                )
              }
            />
            {label(plan.classes, l.scopeId)} · {label(plan.subjects, l.subjectId)} ·{' '}
            {label(plan.teachers, l.teacherId)} · {l.hours}시간
          </label>
        ))}
      </div>
      <div className="heading-actions">
        <Button disabled={!canWrite || selected.length < 2} onClick={build}>
          선택한 배당 합반
        </Button>
        {joints.map((g) => (
          <Button
            variant="outline"
            disabled={!canWrite}
            key={g.id}
            onClick={() => undo([g], g.jointSources)}
          >
            {g.label} 해제
          </Button>
        ))}
        {bundles.map((id) => {
          const groups = plan.groups.filter((g) => plan.groupSplits?.[g.id]?.bundleId === id);
          if (
            !groups.length ||
            !groups.every((g) =>
              cfg.lessons.some((l) => l.id === g.id && l.allocationId && l.syncKey === id),
            )
          ) {
            return null;
          }
          return (
            <Button
              key={id}
              variant="outline"
              disabled={!canWrite}
              onClick={() => undo(groups)}
            >
              {groups[0].classIds.map((cid) => label(plan.classes, cid)).join(', ')} · 활동반{' '}
              {groups.length}개 해제
            </Button>
          );
        })}
      </div>
      {error && (
        <span className="sr-only" role="alert">
          {error}
        </span>
      )}
    </section>
  );
}
