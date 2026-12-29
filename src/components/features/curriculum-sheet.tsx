"use client";

import { useMemo, useState, type ReactNode } from "react";
import { Combine, Split } from "lucide-react";
import { CurriculumExcel } from "./curriculum-excel";
import type { Rectangle } from "@/lib/dynamic-table-clipboard";
import { DynamicTableEditor } from "@/components/ui/dynamic-table";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/common";
import { confirmDialog } from "@/components/ui/feedback-dialog";
import type { Context, Row } from "@/lib/models";
import { type DynamicTable, type TableRow } from "@/lib/dynamic-table";
import {
  freeSemesterKeys,
  resolveSubjectArea,
  resolveSubjectGroup,
  resolveSubjectName,
  weekRule,
  withSubjectExcluded,
  withTermWeeks,
  displayCurriculumHours as fmt,
  type CurriculumDocument,
} from "@/lib/curriculum-design";
import { type CurriculumTableModel } from "@/lib/curriculum-engine";
import {
  analyzeSubjectRemovalImpact,
  changeCurriculumSheet,
  curriculumSheet,
  identities,
  isFilled,
  remapDocumentIds,
  removeSubjects,
  summaryIds,
  termId,
} from "@/lib/curriculum-sheet";
import { areaFromLabel, recommendedGroupsForArea } from "@/lib/curriculum-standards";
import { WeekCountInput } from "./curriculum-enhanced-controls";
import type { RibbonAction } from "@/lib/sheet-engine/curriculum";

type Props = {
  editor: {
    view: "classic" | "excel";
    setView: (view: "classic" | "excel") => void;
    ribbon: (action: RibbonAction) => void;
    canClose: boolean;
  };
  context: Context;
  model: CurriculumTableModel;
  plan: Row<"curriculum_plans">;
  doc: CurriculumDocument;
  mode: "scenario" | "paired" | "direct";
  credits: boolean;
  editable: boolean;
  titleBar?: ReactNode;
  flushEditRef?: React.MutableRefObject<(() => void) | null>;
  onChange: (update: (doc: CurriculumDocument) => CurriculumDocument, continuing?: boolean) => void;
  history: { undo: boolean; redo: boolean; move: (undo: boolean) => void };
  focusTarget?: { subjectId: string; colId?: string; seq: number } | null;
  onAdjust: (target: {
    trigger: HTMLButtonElement;
    planId: string;
    subjectId: string;
    grade: number;
    semester: number;
  }) => void;
  onPromptFreeSemester?: () => void;
  onError: (message: string) => void;
};

type ReplaceChoice = {
  rowId: string;
  previousName: string;
  targetSubjectId: string;
  targetName: string;
  nextDocWithRename: CurriculumDocument;
  continuing?: boolean;
};

const label = {
  total: "최종 시수",
  weekly: "주당 시수",
  freeTotal: "자유학기 총시수",
  freeWeekly: "자유학기 주당 시수",
  freeAdjustment: "자유학기 조정 시수",
  year: "연간 시수",
};
const stop = (e: React.SyntheticEvent) => e.stopPropagation();

function textOf(value: unknown): string {
  return (Array.isArray(value) ? String(value[0] ?? "") : value == null ? "" : String(value)).trim();
}

export function CurriculumSheet({
  context: c,
  model,
  plan,
  doc,
  credits,
  mode,
  editable,
  titleBar,
  flushEditRef,
  history,
  onChange,
  focusTarget,
  onAdjust,
  onPromptFreeSemester,
  onError,
  editor,
}: Props) {
  const view = editor.view;
  const [collapsed, setCollapsed] = useState(new Set<string>());
  const [replaceChoice, setReplaceChoice] = useState<ReplaceChoice | null>(null);

  const table = useMemo(() => {
    const built = curriculumSheet(model, doc, credits, view === "classic" ? collapsed : new Set());
    const existingGroupNames = c.groups.map((item) => item.name);
    const groupChoices = [
      ...new Set([
        ...recommendedGroupsForArea("subject", c.schoolType, plan.cohort_year, existingGroupNames),
        ...recommendedGroupsForArea("creative", c.schoolType, plan.cohort_year),
        ...recommendedGroupsForArea("autonomy", c.schoolType, plan.cohort_year),
        ...recommendedGroupsForArea("free", c.schoolType, plan.cohort_year),
      ]),
    ];
    const subjectChoices = [...new Set(c.subjects.map((item) => item.name))];
    return {
      ...built,
      columns: built.columns.map((col) =>
        col.id === "group" || col.id === "subject"
          ? {
              ...col,
              options: {
                ...col.options,
                allowCustom: true,
                choices: col.id === "group" ? groupChoices : subjectChoices,
              },
            }
          : col,
      ),
    };
  }, [model, doc, credits, view, collapsed, c.groups, c.subjects, c.schoolType, plan.cohort_year]);

  const terms = new Map(model.columns.map((col) => [termId(col), col]));
  const subjects = new Map(model.allRows.map((row) => [row.subject.id, row]));
  const groups = new Map(
    model.sections.flatMap((section) => section.groups.map((group) => [group.groupId, group] as const)),
  );
  const editing = editable;
  const initial = identities.length + (model.showReference ? summaryIds.length : 0);
  const grades = [...new Set(model.columns.map((col) => col.grade))];
  const total = model.grandTotal;
  const printRows = model.sections.flatMap((section) => section.groups.flatMap((g) => g.rows));
  const reordered =
    !collapsed.size &&
    table.rows
      .filter((r) => subjects.has(r.id))
      .some((r, i) => r.id !== printRows[i]?.subject.id);

  const prefix = (row: TableRow, id: string) => {
    const col = terms.get(id);
    return col
      ? [row.cells.subject || "새 과목", col.grade + "학년", col.semester + "학기", credits ? "학점" : label[col.field]].join(
          " ",
        )
      : undefined;
  };

  function checkFreeSemesterPrompt(beforeDoc: CurriculumDocument, nextDoc: CurriculumDocument) {
    if (mode !== "scenario" || freeSemesterKeys(nextDoc).length > 0 || !onPromptFreeSemester) return;
    const hadFreeDraft = (beforeDoc.sheet?.drafts ?? []).some(
      (r) => areaFromLabel(textOf(r.cells.area)) === "free",
    );
    const hasFreeDraft = (nextDoc.sheet?.drafts ?? []).some(
      (r) => areaFromLabel(textOf(r.cells.area)) === "free",
    );
    const hadFreeMeta = Object.values(beforeDoc.subjectMeta ?? {}).some((m) => m.area === "free");
    const hasFreeMeta = Object.values(nextDoc.subjectMeta ?? {}).some((m) => m.area === "free");
    if ((!hadFreeDraft && hasFreeDraft) || (!hadFreeMeta && hasFreeMeta)) {
      onPromptFreeSemester();
    }
  }

  function detectCatalogReplacement(
    beforeDoc: CurriculumDocument,
    nextDoc: CurriculumDocument,
  ): ReplaceChoice | null {
    const groupNames = new Map(c.groups.map((g) => [g.id, g.name]));
    const activeIds = new Set(model.allRows.filter((r) => !r.isDraft).map((r) => r.subject.id));
    for (const [rowId, nextMeta] of Object.entries(nextDoc.subjectMeta ?? {})) {
      if (!activeIds.has(rowId) || !nextMeta.name) continue;
      const subj = c.subjects.find((s) => s.id === rowId);
      if (!subj) continue;
      const prevName = resolveSubjectName(beforeDoc, rowId, subj.name);
      if (prevName === nextMeta.name) continue;
      const targetArea = nextMeta.area ?? resolveSubjectArea(beforeDoc, rowId, groupNames.get(subj.group_id) ?? "", subj.name);
      const targetGroup = nextMeta.group ?? resolveSubjectGroup(beforeDoc, rowId, groupNames.get(subj.group_id) ?? "", subj.name);
      const match = c.subjects.find((other) => {
        if (other.id === rowId || activeIds.has(other.id)) return false;
        const otherCatalogGroup = groupNames.get(other.group_id) ?? "";
        const otherArea = resolveSubjectArea(beforeDoc, other.id, otherCatalogGroup, other.name);
        const otherGroup = resolveSubjectGroup(beforeDoc, other.id, otherCatalogGroup, other.name);
        return other.name.trim() === nextMeta.name?.trim() && otherArea === targetArea && otherGroup === targetGroup;
      });
      if (match) {
        return {
          rowId,
          previousName: prevName,
          targetSubjectId: match.id,
          targetName: match.name,
          nextDocWithRename: nextDoc,
        };
      }
    }
    return null;
  }

  function commitNextDoc(nextDoc: CurriculumDocument, continuing?: boolean) {
    const replacement = detectCatalogReplacement(doc, nextDoc);
    if (replacement) {
      setReplaceChoice({ ...replacement, continuing });
      return;
    }
    checkFreeSemesterPrompt(doc, nextDoc);
    onChange(() => nextDoc, continuing);
  }

  function applyReplaceWithCatalogSubject(choice: ReplaceChoice) {
    const { rowId, targetSubjectId, nextDocWithRename, continuing } = choice;
    // Transfer hours & order from rowId to targetSubjectId and exclude old rowId in this cohort
    const transferredCells = nextDocWithRename.cells.filter((cell) => cell.subjectId !== targetSubjectId);
    const remapped = remapDocumentIds(
      { ...nextDocWithRename, cells: transferredCells },
      { [rowId]: targetSubjectId },
    );
    const zeroOldCells = c.grades.flatMap((grade) =>
      [1, 2].map((semester) => ({
        subjectId: rowId,
        grade,
        semester,
        weekly: 0,
        manual: 0,
        adjustments: [],
      })),
    );
    let finalDoc: CurriculumDocument = {
      ...remapped,
      cells: [...remapped.cells, ...zeroOldCells],
    };
    finalDoc = withSubjectExcluded(finalDoc, targetSubjectId, false);
    finalDoc = withSubjectExcluded(finalDoc, rowId, true);
    setReplaceChoice(null);
    checkFreeSemesterPrompt(doc, finalDoc);
    onChange(() => finalDoc, continuing);
  }

  function update(next: DynamicTable, continuing?: boolean, written?: Rectangle) {
    if (!editing) return;
    if (collapsed.size) {
      // Automatically expand collapsed groups when editing begins
      setCollapsed(new Set());
    }
    const nextDoc = changeCurriculumSheet(doc, table, next, model.columns, plan.id, mode, written);
    commitNextDoc(nextDoc, continuing);
  }

  async function remove(rows: TableRow[]) {
    try {
      const filled = rows.filter(isFilled);
      const impact = analyzeSubjectRemovalImpact(c, doc, rows);
      const impactNotes: string[] = [];
      if (impact.choiceSets.length > 0) {
        impactNotes.push(
          `선택과목군 ${impact.choiceSets.length}건(${impact.choiceSets.map((s) => s.name).join(", ")}) 연결이 함께 해제됩니다.`,
        );
      }
      if (impact.staffingCount > 0) {
        impactNotes.push(`교원 수급안 ${impact.staffingCount}건에서 연결 확인이 필요합니다.`);
      }
      if (impact.allocationCount > 0) {
        impactNotes.push(`수업 배당 ${impact.allocationCount}건에서 연결 확인이 필요합니다.`);
      }

      if (filled.length || impactNotes.length) {
        const names = filled.map((r) => textOf(r.cells.subject) || "입력 중인 과목").join(", ");
        const baseDesc =
          (names ? `${names}의 ${c.grades.length}개년 시수와 조정 설정이 현재 입학년도 편성에서 제외됩니다. ` : "") +
          "학교 공용 과목 기록과 과거 공개본은 그대로 유지되며 실행 취소로 복원할 수 있습니다." +
          (impactNotes.length ? `\n\n연결 영향:\n• ${impactNotes.join("\n• ")}` : "");
        const confirmed = await confirmDialog({
          title: `${Math.max(1, filled.length || rows.length)}개 행을 현재 편성에서 삭제할까요?`,
          description: baseDesc,
          confirmLabel: "행 삭제",
          tone: "destructive",
        });
        if (!confirmed) return;
      }

      const next = removeSubjects(doc, rows, { unlinkChoiceSets: impact.choiceSets.length > 0 });
      onChange(() => next);
    } catch (error) {
      onError(error instanceof Error ? error.message : "과목 설정을 확인하세요.");
    }
  }

  function sumRow(title: string, summary: typeof total | NonNullable<typeof model.studentTotal>) {
    return (
      <tr key={title}>
        <th scope="row" colSpan={3 + (editing ? 1 : 0)}>
          {title}
        </th>
        {model.showReference &&
          [
            "standardHours" in summary ? summary.standardHours : null,
            summary.normalTotal,
            summary.normalDiff,
            summary.freeTotal,
            summary.freeDiff,
          ].map((n, i) => <td key={i}>{n == null ? "—" : fmt(n)}</td>)}
        {summary.columnTotals.map((n, i) => (
          <td key={i}>{n == null ? "—" : fmt(n)}</td>
        ))}
      </tr>
    );
  }

  return (
    <section className="curriculum-sheet" aria-label="교육과정 통합 시수 편성표">
      {view === "classic" && titleBar}
      {view === "classic" && reordered && (
        <details>
          <summary>편집 순서와 다른 출력 순서 확인</summary>
          <p className="muted-small">인쇄와 엑셀 파일에서는 교과군별로 정리됩니다.</p>
          {printRows.map((r) => r.subject.name).join(" · ")}
        </details>
      )}
      {view === "excel" ? (
        <CurriculumExcel
          editable={editing}
          canClose={editor.canClose}
          userId={c.userId}
          titleBar={titleBar}
          flushEditRef={flushEditRef}
          ribbon={(action) => {
            if (action === "classic") editor.setView("classic");
            else if (action === "groups") {
              setCollapsed(new Set([...groups.values()].filter((g) => g.rows.length > 1).map((g) => g.groupId)));
              editor.setView("classic");
            } else editor.ribbon(action);
          }}
          source={{ doc, table, model, mode, planId: plan.id }}
          history={history}
          remove={remove}
          change={(next) => commitNextDoc(next)}
          focusTarget={focusTarget}
          adjust={(trigger, subjectId, grade, semester) =>
            onAdjust({ trigger, subjectId, grade, semester, planId: plan.id })
          }
        />
      ) : (
        <DynamicTableEditor
          derivedIds={summaryIds}
          table={table}
          mode={editing ? "write" : "read"}
          userId={c.userId}
          frameless
          allowRows
          allowArchive={false}
          historyKey={plan.id}
          rowAnchorPrefix="curriculum-"
          historyControl={history}
          onChange={update}
          onDeleteRows={collapsed.size ? undefined : remove}
          cellLocked={(_row, col) => summaryIds.includes(col.id)}
          cellLabel={(row, col) => prefix(row, col.id)}
          extraToolbar={
            <>
              <Button size="sm" variant="ghost" onClick={() => { editor.setView("excel"); setCollapsed(new Set()); }}>
                엑셀 편집기
              </Button>
              {editing && mode !== "direct" && (
                <Button size="sm" variant="ghost" onClick={() => editor.ribbon("settings")}>
                  편성 설정
                </Button>
              )}
              {editing && (
                <Button size="sm" variant="ghost" onClick={() => editor.ribbon("save")}>
                  저장
                </Button>
              )}
              {editor.canClose && (
                <Button size="sm" variant="ghost" onClick={() => editor.ribbon("close")}>
                  {doc.closed ? "마감 취소" : "마감"}
                </Button>
              )}
            </>
          }
          headerRows={
            <>
              <tr className="dt-header-bands">
                {editing && <th rowSpan={2} aria-hidden />}
                <th className="dt-group-label" colSpan={initial}>
                  기준 및 편성 결과
                </th>
                {grades.map((grade) => (
                  <th
                    key={grade}
                    className="dt-group-label"
                    scope="colgroup"
                    colSpan={model.columns.filter((col) => col.grade === grade).length}
                  >
                    {grade}학년 · {plan.cohort_year + grade - 1}학년도
                  </th>
                ))}
              </tr>
              <tr>
                <th colSpan={3}>과목 및 활동</th>
                {model.showReference && (
                  <>
                    <th>기준</th>
                    <th colSpan={2}>학기제</th>
                    <th colSpan={2}>자유학기제</th>
                  </>
                )}
                {model.columns.map((col) => {
                  const rule = weekRule(doc, col.grade, col.semester);
                  return (
                    <th key={termId(col)}>
                      {col.field === "weekly" ? (
                        <WeekCountInput
                          ariaLabel={col.grade + "학년 " + col.semester + "학기 편성 주수"}
                          disabled={!editing}
                          title={rule.status === "confirmed" ? "확정 주수" : "잠정 주수"}
                          value={rule.count}
                          onChange={(count) =>
                            onChange((current) =>
                              withTermWeeks(
                                current,
                                doc.cohortYear + col.grade - 1,
                                col.semester as 1 | 2,
                                { ...rule, count },
                                c,
                              ),
                            )
                          }
                        />
                      ) : col.isFreeColumn ? (
                        "자유학기"
                      ) : (
                        col.semester + "학기"
                      )}
                    </th>
                  );
                })}
              </tr>
            </>
          }
          summaryRows={
            <>
              {model.sections.map((s) => sumRow(s.subtotal.label, s.subtotal))}
              {sumRow("전체 합계", total)}
              {model.studentTotal && sumRow("학생 이수 합계", model.studentTotal)}
              <tr>
                <th colSpan={initial + (editing ? 1 : 0)} scope="row">
                  학기당 과목 수
                </th>
                {model.subjectCounts.columns.map((n, i) => (
                  <td key={i}>{n?.student ?? n?.offered ?? "—"}</td>
                ))}
              </tr>
            </>
          }
          renderCell={({ row, column, value, change }) => {
            if (terms.has(column.id))
              return (
                <input
                  type="number"
                  step="any"
                  aria-label={prefix(row, column.id)}
                  value={value == null || value === "" ? "" : Number(value)}
                  onChange={(e) => {
                    if (e.target.value === "") {
                      change(null);
                      return;
                    }
                    const next = e.target.valueAsNumber;
                    if (Number.isFinite(next)) change(next);
                  }}
                />
              );
          }}
          renderDisplay={({ row, column, value }) => {
            const item = subjects.get(row.id);
            const group = item && groups.get(item.groupId);
            if (
              column.id === "group" &&
              group &&
              group.rows.length > 1 &&
              group.rows[0].subject.id === row.id
            ) {
              const folded = collapsed.has(group.groupId);
              return (
                <>
                  {group.groupName}{" "}
                  <button
                    type="button"
                    className="op-linked"
                    aria-pressed={folded}
                    aria-label={group.groupName + (folded ? " 시수 병합 해제" : " 시수 병합")}
                    onPointerDown={stop}
                    onClick={() =>
                      setCollapsed((prev) => {
                        const next = new Set(prev);
                        if (folded) next.delete(group.groupId);
                        else next.add(group.groupId);
                        return next;
                      })
                    }
                  >
                    {folded ? <Split size={14} /> : <Combine size={14} />}
                  </button>
                </>
              );
            }
            const col = terms.get(column.id);
            if (!col || typeof value !== "number") return;
            return (
              <>
                <span className="dt-display-value">{fmt(value)}</span>
                {item && !item.isDraft && editing && !collapsed.size && !credits && col.field === "total" && (
                  <button
                    type="button"
                    className="curriculum-adjust"
                    aria-label={
                      item.subject.name + " " + col.grade + "학년 " + col.semester + "학기 조정 시수 설정"
                    }
                    onKeyDown={stop}
                    onPointerDown={stop}
                    onMouseDown={stop}
                    onPointerUp={stop}
                    onClick={(e) => {
                      e.stopPropagation();
                      onAdjust({
                        trigger: e.currentTarget,
                        planId: plan.id,
                        subjectId: row.id,
                        grade: col.grade,
                        semester: col.semester,
                      });
                    }}
                  >
                    ◥
                  </button>
                )}
              </>
            );
          }}
        />
      )}

      <Modal
        open={!!replaceChoice}
        onOpenChange={(open) => {
          if (!open) setReplaceChoice(null);
        }}
        title="동일한 이름의 과목이 학교에 있습니다"
        description={
          replaceChoice
            ? `‘${replaceChoice.previousName}’을(를) ‘${replaceChoice.targetName}’(으)로 바꾸려 합니다. 기존 과목 연결을 유지할지, 학교의 ‘${replaceChoice.targetName}’ 과목으로 교체할지 선택하세요.`
            : ""
        }
      >
        {replaceChoice && (
          <div className="ep-closing-review">
            <div className="ep-merge-options">
              <button
                type="button"
                className="ep-merge-option"
                onClick={() => {
                  const chosen = replaceChoice;
                  setReplaceChoice(null);
                  checkFreeSemesterPrompt(doc, chosen.nextDocWithRename);
                  onChange(() => chosen.nextDocWithRename, chosen.continuing);
                }}
              >
                <span className="ep-merge-option-head">
                  <strong>기존 연결 유지 (표시명만 변경)</strong>
                </span>
                <span className="ep-merge-option-desc">
                  이 입학년도의 표시명만 바꾸고 기존 수급·배당 참조 ID를 유지합니다.
                </span>
              </button>
              <button
                type="button"
                className="ep-merge-option"
                onClick={() => applyReplaceWithCatalogSubject(replaceChoice)}
              >
                <span className="ep-merge-option-head">
                  <strong>새 과목으로 교체</strong>
                </span>
                <span className="ep-merge-option-desc">
                  현재 행을 학교에 등록된 ‘{replaceChoice.targetName}’ 과목 ID로 연결합니다.
                </span>
              </button>
            </div>
            <div className="ep-closing-footer">
              <Button size="sm" variant="ghost" onClick={() => setReplaceChoice(null)}>
                취소
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </section>
  );
}
