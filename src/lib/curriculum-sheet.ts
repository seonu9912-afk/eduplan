import type { Context } from "./models";
import type { CurriculumDocument, PendingCellMap, SheetDraftIssue, SubjectEntryMeta } from "./curriculum-design";
import type { Rectangle } from "./dynamic-table-clipboard";
import { remapLayout } from "./curriculum-layout";
import { weekRule, withSubjectExcluded, displayCurriculumHours } from "./curriculum-design";
import {
  type CurriculumTableModel,
  type ResolvedRowIdentity,
  type WorksheetColumn,
  mergedGroupHours,
  resolveDraftIdentity,
} from "./curriculum-engine";
import {
  CURRICULUM_AREA_META,
  type CurriculumArea,
  areaFromLabel,
  defaultGroupForArea,
  isAutoDefaultGroup,
} from "./curriculum-standards";
import { type TableRow, type DynamicTable, fixedSheet } from "./dynamic-table";
import { normalizePresentation } from "./dynamic-table-presentation";
import { applyWorksheetEdits } from "./curriculum-worksheet-input";

export const areas = Object.values(CURRICULUM_AREA_META).map((item) => item.label);
export const termId = (col: WorksheetColumn) => [col.grade, col.semester, col.field].join(":");
export const fields = {
  total: "총시수",
  weekly: "주당 시수",
  freeTotal: "자유 총시수",
  freeWeekly: "자유 주당",
  freeAdjustment: "자유 조정",
  year: "연간",
};
export const summaryIds = ["standard", "normal", "delta", "free", "freeDelta"];
export const identities = ["area", "group", "subject"];

const signedDiff = (n: number | null) =>
  n == null ? "—" : (n > 0 ? "+" : "") + displayCurriculumHours(n);

const cellText = (v: unknown) =>
  (Array.isArray(v) ? String(v[0] ?? "") : v == null ? "" : String(v)).trim();

export function curriculumSheet(
  model: CurriculumTableModel,
  doc: CurriculumDocument,
  credits: boolean,
  collapsed: Set<string>,
) {
  const columns: Parameters<typeof fixedSheet>[0][number][] = [
    { id: "area", name: "영역", width: 106, type: "select", options: { choices: areas } },
    { id: "group", name: "교과(군)", width: 140 },
    { id: "subject", name: "교과목·활동", width: 170 },
  ];
  if (model.showReference) {
    columns.push(
      ...["기준 시수", "편성 시수", "증감", "편성 시수", "증감"].map((name, i) => ({
        id: summaryIds[i],
        name,
        width: 93,
        options: { appearance: { merge: false } },
      })),
    );
  }
  columns.push(
    ...model.columns.map((col) => ({
      id: termId(col),
      name: credits ? col.semester + "학기 학점" : fields[col.field],
      width: col.isFreeColumn ? 110 : 93,
      type: "number" as const,
      options: { appearance: { merge: false } },
    })),
  );

  const rawDraftsById = new Map((doc.sheet?.drafts ?? []).map((draft) => [draft.id, draft]));
  const pendingById = doc.sheet?.pendingCells ?? {};
  const rows: TableRow[] = [];
  const includedIds = new Set<string>();

  for (const section of model.sections) {
    let sectionFirstRendered = false;
    for (const group of section.groups) {
      const merged = mergedGroupHours(group);
      const fold = collapsed.has(group.groupId);
      for (const row of fold ? group.rows.slice(0, 1) : group.rows) {
        const first = row === group.rows[0];
        const firstInSection = !sectionFirstRendered;
        sectionFirstRendered = true;
        const values = fold ? merged.columns : row.values;

        // Creative shared standard (306) appears once at the creative section level;
        // custom subject groups without a national standard display "미확인".
        let standardText = "";
        let deltaText = "";
        let freeDeltaText = "";
        if (section.area === "creative") {
          if (firstInSection) {
            standardText = section.subtotal.standardHours != null ? String(section.subtotal.standardHours) : "—";
            deltaText = signedDiff(section.subtotal.normalDiff);
            freeDeltaText = signedDiff(section.subtotal.freeDiff);
          }
        } else if (first) {
          if (section.area === "subject" && group.standardKey === null) {
            standardText = "미확인";
            deltaText = "—";
            freeDeltaText = "—";
          } else {
            standardText = merged.standard != null ? String(merged.standard) : "—";
            deltaText = signedDiff(group.normalDiff);
            freeDeltaText = signedDiff(group.freeDiff);
          }
        }

        const rawDraft = row.isDraft ? rawDraftsById.get(row.subject.id) : undefined;
        const baseCells: TableRow["cells"] = rawDraft
          ? {
              ...rawDraft.cells,
              ...(model.showReference
                ? {
                    standard: standardText,
                    normal: displayCurriculumHours(fold ? merged.normal : row.normalTotal),
                    delta: deltaText,
                    free: displayCurriculumHours(fold ? merged.free : row.freeTotal),
                    freeDelta: freeDeltaText,
                  }
                : {}),
            }
          : {
              area: [CURRICULUM_AREA_META[row.area].label],
              group: row.groupName,
              subject: fold ? group.rows.map((r) => r.subject.name).join(" · ") : row.subject.name,
              ...(model.showReference
                ? {
                    standard: standardText,
                    normal: displayCurriculumHours(fold ? merged.normal : row.normalTotal),
                    delta: deltaText,
                    free: displayCurriculumHours(fold ? merged.free : row.freeTotal),
                    freeDelta: freeDeltaText,
                  }
                : {}),
              ...Object.fromEntries(model.columns.map((col, i) => [termId(col), values[i]])),
            };

        // Overlay raw pending edits (cleared cells or unresolved pair conflicts) in-place
        const pending = pendingById[row.subject.id];
        const finalCells = pending ? { ...baseCells, ...pending } : baseCells;

        rows.push({ id: row.subject.id, cells: finalCells });
        includedIds.add(row.subject.id);
      }
    }
  }

  for (const draft of doc.sheet?.drafts ?? []) {
    if (!includedIds.has(draft.id)) {
      rows.push(draft);
      includedIds.add(draft.id);
    }
  }

  const rank = new Map(doc.sheet?.order.map((id, index) => [id, index]));
  rows.sort((a, b) => (rank.get(a.id) ?? Infinity) - (rank.get(b.id) ?? Infinity));
  return normalizePresentation({ ...fixedSheet(columns, rows), presentation: doc.sheet?.presentation });
}

export const isFilled = (row: TableRow) =>
  Object.entries(row.cells).some(
    ([key, v]) => !summaryIds.includes(key) && v != null && String(v).trim() !== "",
  );

/** Resolve a draft row's explicit A/B/C identity without copying A into B or overriding explicit A. */
export function draftSubject(
  row: TableRow,
  allRowsById?: ReadonlyMap<string, { area: string; group: string; subject: string }>,
  sheet?: CurriculumDocument["sheet"],
): ResolvedRowIdentity {
  const map =
    allRowsById ??
    new Map([
      [
        row.id,
        {
          area: cellText(row.cells.area),
          group: cellText(row.cells.group),
          subject: cellText(row.cells.subject),
        },
      ],
    ]);
  const resolved = resolveDraftIdentity(row, map, sheet);
  if (resolved) return resolved;

  const areaText = cellText(row.cells.area);
  const groupText = cellText(row.cells.group);
  const nameText = cellText(row.cells.subject);
  if (!areaFromLabel(areaText)) {
    throw Error("영역을 선택하거나 올바르게 입력하세요.");
  }
  if (!groupText || !nameText || groupText.length > 60 || nameText.length > 60) {
    throw Error("교과(군)과 교과목·활동명을 각각 1~60자로 입력하세요.");
  }
  throw Error("교과(군)과 교과목·활동명을 확인하세요.");
}

type Edit = Parameters<typeof applyWorksheetEdits>[3][number];

function isConsistentHourPair(total: number, weekly: number, weeks: number): boolean {
  if (Math.abs(total / weeks - weekly) < 1e-6) return true;
  if (Math.round(weekly * weeks) === total) return true;
  // Allow rounded display value (e.g., total 21 / 16w = 1.3125 -> display 1.3)
  if (Number(displayCurriculumHours(total / weeks)) === Number(displayCurriculumHours(weekly))) {
    return true;
  }
  return false;
}

export function collectHourEdits(
  row: TableRow,
  previous: TableRow | undefined,
  columns: WorksheetColumn[],
  subjectId = row.id,
  doc?: CurriculumDocument,
  written?: Set<string>,
): { edits: Edit[]; issues: SheetDraftIssue[] } {
  const omit = new Set<string>();
  const issues: SheetDraftIssue[] = [];
  const supplied = (id: string) => (written ? written.has(id) : row.cells[id] !== previous?.cells[id]);
  const rowLabel = cellText(row.cells.subject) || "새 과목";

  for (const col of columns) {
    if (col.field !== "total" && col.field !== "freeTotal") continue;
    const totalId = termId(col);
    const weeklyId = termId({ ...col, field: col.field === "total" ? "weekly" : "freeWeekly" });
    if (!supplied(totalId) || !supplied(weeklyId)) continue;
    const total = row.cells[totalId];
    const weekly = row.cells[weeklyId];
    if (weekly == null || weekly === "") {
      omit.add(weeklyId);
      continue;
    }
    if (total == null || total === "") {
      omit.add(totalId);
      continue;
    }
    if (typeof total !== "number" || !Number.isFinite(total)) {
      issues.push({ rowId: row.id, colId: totalId, message: `${rowLabel} ${col.grade}학년 ${col.semester}학기 시수는 숫자로 입력하세요.` });
      omit.add(totalId);
      omit.add(weeklyId);
      continue;
    }
    if (typeof weekly !== "number" || !Number.isFinite(weekly)) {
      issues.push({ rowId: row.id, colId: weeklyId, message: `${rowLabel} ${col.grade}학년 ${col.semester}학기 시수는 숫자로 입력하세요.` });
      omit.add(totalId);
      omit.add(weeklyId);
      continue;
    }
    const weeks = doc ? weekRule(doc, col.grade, col.semester).count : 16;
    const basis = doc?.inputBasis?.[[subjectId, col.grade, col.semester].join("|")];
    if (
      Math.abs(total / weeks - weekly) < 1e-6 &&
      Number.isInteger(weekly * weeks) &&
      basis !== "total" &&
      (basis === "weekly" || Number.isInteger(weekly))
    ) {
      omit.add(totalId);
    } else if (isConsistentHourPair(total, weekly, weeks)) {
      // Preserve exact integer total when weekly matches the rounded display (e.g. 21 & 1.3 at 16w)
      omit.add(weeklyId);
    } else {
      const msg = `${rowLabel} ${col.grade}학년 ${col.semester}학기 총시수(${total})와 주당 시수(${weekly})가 ${weeks}주 기준과 맞지 않습니다.`;
      issues.push({ rowId: row.id, colId: totalId, message: msg });
      issues.push({ rowId: row.id, colId: weeklyId, message: msg });
      omit.add(totalId);
      omit.add(weeklyId);
    }
  }

  const edits: Edit[] = [];
  for (const column of columns) {
    const id = termId(column);
    const value = row.cells[id];
    const explicit =
      written?.has(id) &&
      value != null &&
      value !== "" &&
      (column.field === "total" || column.field === "weekly");
    if (omit.has(id) || (!explicit && value === previous?.cells[id]) || (!previous && (value == null || value === ""))) {
      continue;
    }
    if (value != null && value !== "") {
      if (typeof value !== "number" || !Number.isFinite(value)) {
        issues.push({ rowId: row.id, colId: id, message: `${rowLabel} ${column.grade}학년 ${column.semester}학기 시수는 숫자로 입력하세요.` });
        continue;
      }
      const isWeekly = column.field.toLowerCase().includes("weekly");
      const min = column.field === "freeAdjustment" ? -2000 : 0;
      if (isWeekly && (value < 0 || value > 100)) {
        issues.push({ rowId: row.id, colId: id, message: `${rowLabel} 주당 시수는 0~100 범위로 입력하세요.` });
        continue;
      }
      if (!isWeekly && (value < min || value > 2000 || !Number.isInteger(value))) {
        issues.push({ rowId: row.id, colId: id, message: `${rowLabel} 총시수는 ${min}~2000 범위의 정수로 입력하세요.` });
        continue;
      }
    }
    edits.push({ subjectId, column, value: Number(value ?? 0) });
  }
  return { edits, issues };
}

export function hourEdits(
  row: TableRow,
  previous: TableRow | undefined,
  columns: WorksheetColumn[],
  subjectId = row.id,
  doc?: CurriculumDocument,
  written?: Set<string>,
) {
  const { edits, issues } = collectHourEdits(row, previous, columns, subjectId, doc, written);
  if (issues.length > 0) throw Error(issues[0].message);
  return edits;
}

export function changeCurriculumSheet(
  doc: CurriculumDocument,
  before: DynamicTable,
  next: DynamicTable,
  columns: WorksheetColumn[],
  planId: string,
  mode: Parameters<typeof applyWorksheetEdits>[2],
  written?: Rectangle | Map<string, Set<string>>,
): CurriculumDocument {
  const rect = written instanceof Map ? undefined : written;
  const supplied = rect
    ? new Set(next.columns.slice(rect.left, rect.right + 1).map((c) => c.id))
    : undefined;

  const draftIdSet = new Set((doc.sheet?.drafts ?? []).map((r) => r.id));
  const registeredCellIds = new Set(doc.cells.map((c) => c.subjectId));
  const isRegistered = (id: string) =>
    !draftIdSet.has(id) && (registeredCellIds.has(id) || Boolean(doc.subjectMeta?.[id]));

  const old = new Map(before.rows.map((r) => [r.id, r]));
  const existingDrafts = new Map((doc.sheet?.drafts ?? []).map((row) => [row.id, row]));
  const nextSubjectMeta: Record<string, SubjectEntryMeta> = { ...(doc.subjectMeta ?? {}) };
  const nextPendingCells: PendingCellMap = Object.fromEntries(
    Object.entries(doc.sheet?.pendingCells ?? {}).map(([k, v]) => [k, { ...v }]),
  );

  // Build row text index for resolving explicit A/B vertical & B:C horizontal merges
  const allRowsById = new Map<string, { area: string; group: string; subject: string }>();
  for (const row of next.rows) {
    allRowsById.set(row.id, {
      area: cellText(row.cells.area),
      group: cellText(row.cells.group),
      subject: cellText(row.cells.subject),
    });
  }
  const sheetForResolve: CurriculumDocument["sheet"] = {
    ...(doc.sheet ?? { order: [], drafts: [] }),
    presentation: next.presentation,
  };

  const untouchedIssues = new Map<string, SheetDraftIssue[]>();
  for (const issue of doc.sheet?.draftIssues ?? []) {
    const list = untouchedIssues.get(issue.rowId) ?? [];
    list.push(issue);
    untouchedIssues.set(issue.rowId, list);
  }

  const drafts: TableRow[] = [];
  const registeredHourEdits: Edit[] = [];
  const batchHourIssues: SheetDraftIssue[] = [];
  const newIssuesByRow = new Map<string, SheetDraftIssue[]>();
  const touchedRowIds = new Set<string>();
  const writtenHourCellsByRegisteredRow = new Map<string, Record<string, string | number | string[] | null>>();
  const clearedPendingHourRows = new Set<string>();

  const pushRowIssue = (issue: SheetDraftIssue) => {
    const list = newIssuesByRow.get(issue.rowId) ?? [];
    list.push(issue);
    newIssuesByRow.set(issue.rowId, list);
  };

  for (const [i, row] of next.rows.entries()) {
    const rowWritten =
      written instanceof Map
        ? written.get(row.id)
        : rect && i >= rect.top && i <= rect.bottom
          ? supplied
          : undefined;
    const prev = old.get(row.id);

    if (!isRegistered(row.id)) {
      const cells = { ...existingDrafts.get(row.id)?.cells };
      let changed = Boolean(rowWritten?.size);
      for (const col of next.columns) {
        if (summaryIds.includes(col.id)) continue;
        if (row.cells[col.id] === undefined) {
          if (col.id in cells) changed = true;
          delete cells[col.id];
        } else {
          if (cells[col.id] !== row.cells[col.id]) changed = true;
          cells[col.id] = row.cells[col.id];
        }
      }
      // If area changed on a draft row without explicit group write, replace ONLY prior auto-default group
      if (prev && (!rowWritten || (rowWritten.has("area") && !rowWritten.has("group")))) {
        const prevArea = areaFromLabel(cellText(prev.cells.area));
        const nextArea = areaFromLabel(cellText(cells.area));
        const prevGroup = cellText(prev.cells.group);
        if (prevArea && nextArea && prevArea !== nextArea && isAutoDefaultGroup(prevArea, prevGroup)) {
          cells.group = defaultGroupForArea(nextArea);
        }
      }
      const nextDraft: TableRow = { id: row.id, cells };
      drafts.push(nextDraft);

      if (changed || untouchedIssues.has(row.id)) {
        touchedRowIds.add(row.id);
        // Validate hours on this draft row without throwing away raw values
        const writtenHours = rowWritten
          ? new Set([...rowWritten].filter((id) => !identities.includes(id) && !summaryIds.includes(id)))
          : undefined;
        // Re-check all populated hour pairs on draft row if it had prior issues or was edited
        const effectiveWritten = new Set<string>(writtenHours ?? []);
        for (const col of columns) {
          const cid = termId(col);
          if (cells[cid] != null && cells[cid] !== "") effectiveWritten.add(cid);
        }
        const { issues } = collectHourEdits(nextDraft, undefined, columns, row.id, doc, effectiveWritten);
        for (const issue of issues) {
          pushRowIssue(issue);
          batchHourIssues.push(issue);
        }
        // Validate identity completeness only if row is partially filled or has invalid text
        const areaText = cellText(cells.area);
        const groupText = cellText(cells.group);
        const subjectText = cellText(cells.subject);
        if (areaText && !areaFromLabel(areaText)) {
          pushRowIssue({ rowId: row.id, colId: "area", message: `영역 '${areaText}'을(를) 목록에서 선택하세요.` });
        }
        if (groupText.length > 60) {
          pushRowIssue({ rowId: row.id, colId: "group", message: "교과(군)은 60자 이내로 입력하세요." });
        }
        if (subjectText.length > 60) {
          pushRowIssue({ rowId: row.id, colId: "subject", message: "교과목·활동명은 60자 이내로 입력하세요." });
        }
      }
      continue;
    }

    // Registered row — identity edits AND hour edits are allowed!
    const hadPending = Boolean(nextPendingCells[row.id] && Object.keys(nextPendingCells[row.id]).length > 0);
    const identityChanged =
      prev &&
      identities.some((id) => cellText(prev.cells[id]) !== cellText(row.cells[id]));
    const hourChanged =
      Boolean(rowWritten && [...rowWritten].some((id) => !identities.includes(id) && !summaryIds.includes(id))) ||
      columns.some((col) => {
        const id = termId(col);
        return row.cells[id] !== prev?.cells[id];
      });

    if (!identityChanged && !hourChanged && !hadPending) continue;
    touchedRowIds.add(row.id);

    // 1) Identity editing on registered row (updates doc.subjectMeta or stores cleared/incomplete state in pendingCells)
    if (identityChanged || identities.some((id) => id in (nextPendingCells[row.id] ?? {}))) {
      const areaText = cellText(row.cells.area);
      let groupText = cellText(row.cells.group);
      const subjectText = cellText(row.cells.subject);
      const prevArea = prev ? areaFromLabel(cellText(prev.cells.area)) : null;
      const prevGroup = prev ? cellText(prev.cells.group) : "";
      const nextArea = areaFromLabel(areaText);

      // If area changed without explicit group edit, replace only auto-default group
      if (
        prevArea &&
        nextArea &&
        prevArea !== nextArea &&
        (!rowWritten || !rowWritten.has("group")) &&
        groupText === prevGroup &&
        isAutoDefaultGroup(prevArea, prevGroup)
      ) {
        groupText = defaultGroupForArea(nextArea);
      }

      const rowForResolve: TableRow = {
        id: row.id,
        cells: { ...row.cells, area: areaText ? [areaText] : null, group: groupText, subject: subjectText },
      };
      allRowsById.set(row.id, { area: areaText, group: groupText, subject: subjectText });
      const resolved = resolveDraftIdentity(rowForResolve, allRowsById, sheetForResolve);

      if (resolved) {
        nextSubjectMeta[row.id] = {
          area: resolved.area,
          group: resolved.group,
          name: resolved.name,
        };
        if (nextPendingCells[row.id]) {
          delete nextPendingCells[row.id].area;
          delete nextPendingCells[row.id].group;
          delete nextPendingCells[row.id].subject;
        }
      } else {
        // Preserve cleared / incomplete registered row identity in pendingCells without deleting row.id
        nextPendingCells[row.id] = {
          ...(nextPendingCells[row.id] ?? {}),
          area: areaText ? [areaText] : "",
          group: groupText,
          subject: subjectText,
        };
        if (!areaText) {
          pushRowIssue({ rowId: row.id, colId: "area", message: "영역을 입력하세요." });
        } else if (!nextArea) {
          pushRowIssue({ rowId: row.id, colId: "area", message: `영역 '${areaText}'을(를) 목록에서 선택하세요.` });
        }
        if (!groupText) {
          pushRowIssue({ rowId: row.id, colId: "group", message: "교과(군)을 입력하세요." });
        } else if (groupText.length > 60) {
          pushRowIssue({ rowId: row.id, colId: "group", message: "교과(군)은 60자 이내로 입력하세요." });
        }
        if (!subjectText) {
          pushRowIssue({ rowId: row.id, colId: "subject", message: "교과목·활동명을 입력하세요." });
        } else if (subjectText.length > 60) {
          pushRowIssue({ rowId: row.id, colId: "subject", message: "교과목·활동명은 60자 이내로 입력하세요." });
        }
      }
    }

    // 2) Hour editing on registered row
    const pendingHourKeys = Object.keys(nextPendingCells[row.id] ?? {}).filter(
      (k) => !identities.includes(k) && !summaryIds.includes(k),
    );
    if (hourChanged || pendingHourKeys.length > 0) {
      const effectiveWritten = new Set<string>(rowWritten ?? []);
      for (const k of pendingHourKeys) effectiveWritten.add(k);
      if (!rowWritten) {
        for (const col of columns) {
          const cid = termId(col);
          if (row.cells[cid] !== prev?.cells[cid]) effectiveWritten.add(cid);
        }
      }
      const { edits, issues } = collectHourEdits(
        row,
        prev,
        columns,
        row.id,
        doc,
        effectiveWritten.size > 0 ? effectiveWritten : undefined,
      );
      if (issues.length > 0) {
        for (const issue of issues) {
          pushRowIssue(issue);
          batchHourIssues.push(issue);
        }
      } else {
        registeredHourEdits.push(...edits);
        clearedPendingHourRows.add(row.id);
      }
      // Snapshot written hour cells in case ANY row in this batch conflicts (do not silently commit partial batch!)
      const snap: Record<string, string | number | string[] | null> = {};
      for (const k of effectiveWritten) {
        if (!identities.includes(k) && !summaryIds.includes(k)) {
          const raw = row.cells[k];
          snap[k] =
            typeof raw === "string" || typeof raw === "number" || Array.isArray(raw)
              ? raw
              : raw == null
                ? null
                : String(raw);
        }
      }
      if (Object.keys(snap).length > 0) {
        writtenHourCellsByRegisteredRow.set(row.id, snap);
      }
    }
  }

  // Merge final draftIssues (keep issues from untouched rows + newly detected issues for touched rows)
  const finalIssues: SheetDraftIssue[] = [];
  for (const [rowId, list] of untouchedIssues) {
    if (!touchedRowIds.has(rowId)) finalIssues.push(...list);
  }
  for (const list of newIssuesByRow.values()) {
    finalIssues.push(...list);
  }

  let baseDoc: CurriculumDocument = {
    ...doc,
    subjectMeta: Object.keys(nextSubjectMeta).length > 0 ? nextSubjectMeta : undefined,
  };

  if (batchHourIssues.length > 0) {
    // Do NOT commit valid hour cells from a conflicting batch; keep raw editable values in pendingCells/drafts!
    for (const [rowId, snap] of writtenHourCellsByRegisteredRow) {
      nextPendingCells[rowId] = { ...(nextPendingCells[rowId] ?? {}), ...snap };
    }
  } else {
    // Apply all valid hour edits atomically
    if (registeredHourEdits.length > 0) {
      const changed = applyWorksheetEdits(baseDoc, planId, mode, registeredHourEdits);
      if (!changed) {
        // Fallback: preserve written raw values in pendingCells and flag issue instead of throwing away input
        for (const [rowId, snap] of writtenHourCellsByRegisteredRow) {
          nextPendingCells[rowId] = { ...(nextPendingCells[rowId] ?? {}), ...snap };
          const firstCol = Object.keys(snap)[0] ?? "subject";
          finalIssues.push({
            rowId,
            colId: firstCol,
            message: "시수 입력 범위를 확인하세요. 변경사항은 초안에 임시 보존되었습니다.",
          });
        }
      } else {
        baseDoc = changed;
        for (const rowId of clearedPendingHourRows) {
          if (!nextPendingCells[rowId]) continue;
          for (const k of Object.keys(nextPendingCells[rowId])) {
            if (!identities.includes(k)) delete nextPendingCells[rowId][k];
          }
        }
      }
    }
  }

  // Prune empty pendingCells entries
  for (const rowId of Object.keys(nextPendingCells)) {
    if (Object.keys(nextPendingCells[rowId]).length === 0) {
      delete nextPendingCells[rowId];
    }
  }

  return {
    ...baseDoc,
    sheet: {
      ...doc.sheet,
      order: next.rows.map((r) => r.id),
      drafts,
      presentation: next.presentation,
      pendingCells: Object.keys(nextPendingCells).length > 0 ? nextPendingCells : undefined,
      draftIssues: finalIssues.length > 0 ? finalIssues : undefined,
    },
  };
}

export type CompletedDraftPromotion = {
  tempId: string;
  area: CurriculumArea;
  group: string;
  name: string;
  edits: Edit[];
};

/** Extract all completed, issue-free draft rows ready for atomic promotion on save. */
export function extractCompletedDrafts(
  doc: CurriculumDocument,
  model: CurriculumTableModel,
  context: Context,
): CompletedDraftPromotion[] {
  const drafts = doc.sheet?.drafts ?? [];
  if (drafts.length === 0) return [];
  const issueRowIds = new Set((doc.sheet?.draftIssues ?? []).map((item) => item.rowId));
  const allRowsById = new Map<string, { area: string; group: string; subject: string }>();
  const groupNameById = new Map(context.groups.map((g) => [g.id, g.name]));
  for (const row of model.allRows) {
    if (row.isDraft) continue;
    allRowsById.set(row.subject.id, {
      area: CURRICULUM_AREA_META[row.area].label,
      group: row.groupName,
      subject: row.subject.name,
    });
  }
  for (const subject of context.subjects) {
    if (allRowsById.has(subject.id)) continue;
    const catalogGroup = groupNameById.get(subject.group_id) ?? "";
    const meta = doc.subjectMeta?.[subject.id];
    allRowsById.set(subject.id, {
      area: meta?.area ? CURRICULUM_AREA_META[meta.area].label : "",
      group: meta?.group ?? catalogGroup,
      subject: meta?.name ?? subject.name,
    });
  }
  for (const draft of drafts) {
    allRowsById.set(draft.id, {
      area: cellText(draft.cells.area),
      group: cellText(draft.cells.group),
      subject: cellText(draft.cells.subject),
    });
  }

  const promoted: CompletedDraftPromotion[] = [];
  for (const draft of drafts) {
    if (issueRowIds.has(draft.id)) continue;
    const resolved = resolveDraftIdentity(draft, allRowsById, doc.sheet);
    if (!resolved) continue;
    const written = new Set<string>();
    for (const col of model.columns) {
      const id = termId(col);
      if (draft.cells[id] != null && draft.cells[id] !== "") written.add(id);
    }
    const { edits, issues } = collectHourEdits(
      draft,
      undefined,
      model.columns,
      draft.id,
      doc,
      written.size > 0 ? written : undefined,
    );
    if (issues.length > 0) continue;
    promoted.push({
      tempId: draft.id,
      area: resolved.area,
      group: resolved.group,
      name: resolved.name,
      edits,
    });
  }
  return promoted;
}

/** Remap temporary draft row IDs to persisted catalog subject IDs across the entire document (including merges, styles, choiceSets, and order). */
export function remapDocumentIds(
  doc: CurriculumDocument,
  idMap: Readonly<Record<string, string>>,
): CurriculumDocument {
  const keys = Object.keys(idMap);
  if (keys.length === 0) return doc;
  const mapId = (id: string) => idMap[id] ?? id;
  const mappedTempIds = new Set(keys);

  const cells = doc.cells.map((cell) =>
    cell.subjectId in idMap ? { ...cell, subjectId: idMap[cell.subjectId] } : cell,
  );
  const excludedSubjectIds = doc.excludedSubjectIds?.map(mapId);
  const subjectMeta = doc.subjectMeta
    ? Object.fromEntries(
        Object.entries(doc.subjectMeta).map(([id, meta]) => [mapId(id), meta]),
      )
    : undefined;
  const inputBasis = doc.inputBasis
    ? Object.fromEntries(
        Object.entries(doc.inputBasis).map(([key, basis]) => {
          const [sid, ...rest] = key.split("|");
          return [[mapId(sid), ...rest].join("|"), basis];
        }),
      )
    : undefined;
  const autonomyGroupKeys = doc.autonomyGroupKeys
    ? Object.fromEntries(
        Object.entries(doc.autonomyGroupKeys).map(([id, key]) => [mapId(id), key]),
      )
    : undefined;
  const choiceSets = doc.choiceSets?.map((set) => ({
    ...set,
    subjectIds: set.subjectIds.map(mapId),
  }));
  const sheet = doc.sheet
    ? {
        ...doc.sheet,
        layout: remapLayout(doc.sheet.layout, (id) => mapId(id)),
        order: doc.sheet.order.map(mapId),
        drafts: doc.sheet.drafts.filter((row) => !mappedTempIds.has(row.id)),
        pendingCells: doc.sheet.pendingCells
          ? Object.fromEntries(
              Object.entries(doc.sheet.pendingCells).map(([id, val]) => [mapId(id), val]),
            )
          : undefined,
        draftIssues: doc.sheet.draftIssues?.map((issue) => ({
          ...issue,
          rowId: mapId(issue.rowId),
        })),
        presentation: doc.sheet.presentation && {
          merges: doc.sheet.presentation.merges.map((m) => ({
            ...m,
            rowIds: m.rowIds.map(mapId),
          })),
          styles: doc.sheet.presentation.styles.map((s) => ({
            ...s,
            rowId: mapId(s.rowId),
          })),
        },
      }
    : undefined;

  return {
    ...doc,
    cells,
    excludedSubjectIds,
    subjectMeta,
    inputBasis,
    autonomyGroupKeys,
    choiceSets,
    sheet,
  };
}

export type SubjectRemovalImpact = {
  choiceSets: { id: string; name: string; grade: number; semester: number }[];
  staffingCount: number;
  allocationCount: number;
};

export function analyzeSubjectRemovalImpact(
  context: Pick<Context, "hours" | "operations" | "teaching">,
  doc: CurriculumDocument,
  rows: readonly TableRow[],
): SubjectRemovalImpact {
  const ids = new Set(rows.map((r) => r.id));
  const choiceSets = (doc.choiceSets ?? [])
    .filter((set) => set.subjectIds.some((id) => ids.has(id)))
    .map((set) => ({ id: set.id, name: set.name, grade: set.grade, semester: set.semester }));
  const staffingCount = (context.operations?.scenarios ?? []).filter((sc) => {
    const raw = JSON.stringify(sc.document ?? {});
    return [...ids].some((id) => raw.includes(id));
  }).length;
  const timetableRaw = context.operations?.timetable ? JSON.stringify(context.operations.timetable) : "";
  const timetableMatches = timetableRaw ? [...ids].filter((id) => timetableRaw.includes(id)).length : 0;
  const allocationCount =
    (context.hours ?? []).filter((h) => ids.has(h.subject_id) && h.hours > 0).length +
    timetableMatches +
    (context.teaching?.courses ?? []).filter((course) => course.subject_id && ids.has(course.subject_id)).length;
  return { choiceSets, staffingCount, allocationCount };
}

export function removeSubjects(
  doc: CurriculumDocument,
  rows: TableRow[],
  options?: { unlinkChoiceSets?: boolean },
) {
  const ids = new Set(rows.map((r) => r.id));
  const hasChoiceLink = doc.choiceSets?.some((set) => set.subjectIds.some((id) => ids.has(id)));
  if (hasChoiceLink && !options?.unlinkChoiceSets) {
    throw Error("선택과목군 연결을 먼저 확인하고 해제하세요.");
  }
  const choiceSets =
    hasChoiceLink && options?.unlinkChoiceSets
      ? (doc.choiceSets ?? [])
          .map((set) => {
            const remaining = set.subjectIds.filter((id) => !ids.has(id));
            return {
              ...set,
              subjectIds: remaining,
              requiredCount: Math.min(set.requiredCount, Math.max(1, remaining.length - 1)),
            };
          })
          .filter((set) => set.subjectIds.length >= 2)
      : doc.choiceSets;

  const registered = new Set(doc.cells.map((c) => c.subjectId));
  const nextSubjectMeta = doc.subjectMeta
    ? Object.fromEntries(Object.entries(doc.subjectMeta).filter(([id]) => !ids.has(id)))
    : undefined;
  const nextPendingCells = doc.sheet?.pendingCells
    ? Object.fromEntries(Object.entries(doc.sheet.pendingCells).filter(([id]) => !ids.has(id)))
    : undefined;
  const nextDraftIssues = doc.sheet?.draftIssues?.filter((issue) => !ids.has(issue.rowId));

  let next: CurriculumDocument = {
    ...doc,
    choiceSets,
    cells: doc.cells.map((cell) =>
      ids.has(cell.subjectId) ? { ...cell, weekly: 0, manual: 0, adjustments: [] } : cell,
    ),
    subjectMeta: nextSubjectMeta && Object.keys(nextSubjectMeta).length > 0 ? nextSubjectMeta : undefined,
    inputBasis: Object.fromEntries(
      Object.entries(doc.inputBasis ?? {}).filter(([id]) => !ids.has(id.split("|")[0])),
    ),
    autonomyGroupKeys: Object.fromEntries(
      Object.entries(doc.autonomyGroupKeys ?? {}).filter(([id]) => !ids.has(id)),
    ),
    sheet: {
      layout: remapLayout(doc.sheet?.layout, (id) => (ids.has(id) ? null : id)),
      order: doc.sheet?.order.filter((id) => !ids.has(id)) ?? [],
      drafts: doc.sheet?.drafts.filter((row) => !ids.has(row.id)) ?? [],
      pendingCells: nextPendingCells && Object.keys(nextPendingCells).length > 0 ? nextPendingCells : undefined,
      draftIssues: nextDraftIssues && nextDraftIssues.length > 0 ? nextDraftIssues : undefined,
      presentation: doc.sheet?.presentation && {
        merges: doc.sheet.presentation.merges.filter((m) => !m.rowIds.some((id) => ids.has(id))),
        styles: doc.sheet.presentation.styles.filter((s) => !ids.has(s.rowId)),
      },
    },
  };
  for (const id of ids) {
    if (registered.has(id)) next = withSubjectExcluded(next, id, true);
  }
  return next;
}
