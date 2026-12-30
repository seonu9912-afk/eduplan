"use client";

import { useMemo, useState, type ReactNode } from "react";
import { CurriculumExcel } from "./curriculum-excel";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/common";
import { confirmDialog } from "@/components/ui/feedback-dialog";
import type { Context, Row } from "@/lib/models";
import type { TableRow } from "@/lib/dynamic-table";
import {
  freeSemesterKeys,
  resolveSubjectArea,
  resolveSubjectGroup,
  resolveSubjectName,
  withSubjectExcluded,
  displayCurriculumHours as fmt,
  type CurriculumDocument,
} from "@/lib/curriculum-design";
import { type CurriculumTableModel } from "@/lib/curriculum-engine";
import {
  analyzeSubjectRemovalImpact,
  curriculumSheet,
  isFilled,
  remapDocumentIds,
  removeSubjects,
} from "@/lib/curriculum-sheet";
import { areaFromLabel, recommendedGroupsForArea } from "@/lib/curriculum-standards";
import type { RibbonAction } from "@/lib/sheet-engine/curriculum";

type Props = {
  editor: {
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
  const [totals,setTotals]=useState(false);
  const [replaceChoice, setReplaceChoice] = useState<ReplaceChoice | null>(null);

  const table = useMemo(() => {
    const built = curriculumSheet(model, doc, credits, new Set());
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
  }, [model, doc, credits, c.groups, c.subjects, c.schoolType, plan.cohort_year]);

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

  return (
    <section className="curriculum-sheet" aria-label="교육과정 통합 시수 편성표">
        <CurriculumExcel
          editable={editable}
          canClose={editor.canClose}
          userId={c.userId}
          titleBar={titleBar}
          flushEditRef={flushEditRef}
          ribbon={(action) => action==="groups"?setTotals(true):editor.ribbon(action)}
          source={{ doc, table, model, mode, planId: plan.id }}
          history={history}
          remove={remove}
          change={(next) => commitNextDoc(next)}
          focusTarget={focusTarget}
          adjust={(trigger, subjectId, grade, semester) =>
            onAdjust({ trigger, subjectId, grade, semester, planId: plan.id })
          }
        />
      {totals&&<Modal open onOpenChange={setTotals} title="교과군 시수 합계">
        <table><thead><tr><th>교과군</th><th>일반</th><th>자유학기</th></tr></thead>
          <tbody>{model.sections.flatMap(section=>section.groups.map(group=>
            <tr key={group.area+group.groupId}><th scope="row">{group.groupName}</th>
              <td>{fmt(group.normalTotal)}</td><td>{fmt(group.freeTotal)}</td></tr>))}</tbody>
        </table>
      </Modal>}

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
