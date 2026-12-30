import {
  CommandType,
  DataValidationRenderMode,
  type ICommand,
  type IRange,
  type IWorksheetData,
} from "@univerjs/core";
import {
  AddWorksheetMergeAllCommand,
  AddWorksheetMergeCommand,
  AddWorksheetMergeHorizontalCommand,
  AddWorksheetMergeMutation,
  AddWorksheetMergeVerticalCommand,
  InsertRowMutation,
  MoveRangeMutation,
  RemoveRowByRangeCommand,
  RemoveRowCommand,
  RemoveRowMutation,
  RemoveWorksheetMergeCommand,
  RemoveWorksheetMergeMutation,
  SetRangeValuesMutation,
  type IMoveRangeMutationParams,
  type ISetRangeValuesMutationParams,
} from "@univerjs/sheets";
import {
  ContextMenuGroup,
  ContextMenuPosition,
  MenuItemType,
  RibbonStartGroup,
} from "@univerjs/ui";
import { BehaviorSubject, combineLatest, map, of } from "rxjs";
import {
  bodyMergeEntries,
  changeGridColumns,
  curriculumGrid,
  editGrid,
  firstBodyRow,
  inspectMergeSelection,
  mergeLayout,
  orderGridRows,
  rowLimit,
  sortGrid,
  withLayout,
  workbookData,
  type GridChange,
  type GridMergeRange,
  type GridSource,
} from "../curriculum-grid";
import type { CurriculumDocument } from "../curriculum-design";
import type { TableRow } from "../dynamic-table";
import { parseTSV } from "../dynamic-table-clipboard";
import { restoreColumns } from "../curriculum-layout";
import { mountWorkbook } from "./workbook";

type Position = { row: number; col: number; height: number; width: number };
export type RibbonAction = "save" | "settings" | "adjust" | "close" | "free" | "review" | "groups";

export type MergeDecisionRequest =
  | {
      kind: "numeric";
      range: IRange;
      normalPreview: string | number | null;
      sumPreview: number;
      apply: (mode: "normal" | "sum") => void;
      cancel: () => void;
    }
  | {
      kind: "text-confirm";
      range: IRange;
      normalPreview: string | number | null;
      apply: () => void;
      cancel: () => void;
    };

type Events = {
  editable: boolean;
  canClose: boolean;
  ribbon: (action: RibbonAction) => void;
  change: (doc: CurriculumDocument) => void;
  remove: (rows: TableRow[]) => Promise<void>;
  history: (undo: boolean) => void;
  select: (selection: Position & { address: string }) => void;
  requestMerge: (request: MergeDecisionRequest) => void;
  error: (message: string) => void;
  reset: (error?: string) => void;
};

const structural = new Set([
  "insert-col",
  "remove-col",
  "move-columns",
  "insert-row",
  "remove-rows",
  "move-rows",
  "reorder-range",
]);
const geometry = new Set(["set-worksheet-col-width", "set-worksheet-row-height"]);
const blocked = new Set([
  "insert-sheet",
  "remove-sheet",
  "set-worksheet-column-count",
  "set-worksheet-row-count",
]);
const nativeMergeCommands = new Set([
  AddWorksheetMergeCommand.id,
  AddWorksheetMergeAllCommand.id,
  AddWorksheetMergeVerticalCommand.id,
  AddWorksheetMergeHorizontalCommand.id,
]);
const key = (data?: { custom?: Record<string, unknown> | null | void }) =>
  typeof data?.custom?.key === "string" ? data.custom.key : null;

const rangeKey = (r: IRange) =>
  `${r.startRow}:${r.endRow}:${r.startColumn}:${r.endColumn}`;

export function startCurriculum(
  container: HTMLElement,
  source: GridSource,
  events: Events,
  position: Position,
) {
  const spare = Array.from({ length: 16 }, () => crypto.randomUUID());
  let grid = curriculumGrid(source, spare);
  // Register capture-phase keydown BEFORE mountWorkbook so Ctrl+Z/Ctrl+Y/Alt+Arrow run before Univer's ShortcutService.
  let activeKeyboard: ((event: KeyboardEvent) => void) | null = null;
  const dispatchKeyboard = (event: KeyboardEvent) => activeKeyboard?.(event);
  window.addEventListener("keydown", dispatchKeyboard, true);
  let session: ReturnType<typeof mountWorkbook>;
  try {
    session = mountWorkbook(container, workbookData(grid), true);
  } catch (err) {
    window.removeEventListener("keydown", dispatchKeyboard, true);
    throw err;
  }
  const { api, book, handles, menu, commandService } = session;
  const sheet = book.getActiveSheet();

  let disposed = false;
  let internal = false;
  let restarting = false;
  let currentEditable = events.editable;
  let currentClosed = !!source.doc.closed;
  let currentCanClose = events.canClose;

  const editable$ = new BehaviorSubject(currentEditable && !currentClosed);
  const closed$ = new BehaviorSubject(currentClosed);
  const canClose$ = new BehaviorSubject(currentCanClose);
  const mergeDisabled$ = new BehaviorSubject(true);
  const mergeActivated$ = new BehaviorSubject(false);
  const mergeCanNormal$ = new BehaviorSubject(false);
  const mergeCanSum$ = new BehaviorSubject(false);
  const mergeCanUnmerge$ = new BehaviorSubject(false);
  const hasRemovedCols$ = new BehaviorSubject(grid.layout.removed.length > 0);
  let lastMergeTooltip = "병합할 2개 이상의 셀을 선택하세요.";

  const writes = new Map<string, { row: number; col: number; write: boolean; format: boolean }>();
  let structure = "";
  let order: Record<number, number> = {};
  let resize = false;
  let pending: ReturnType<typeof setTimeout> | undefined;
  let touched = new Set<string>();
  let moved: Position | undefined;

  function canWrite() {
    return currentEditable && !currentClosed;
  }

  function syncMergeButtonAccessibility() {
    const btn = container.querySelector<HTMLElement>('[data-u-command="eduplan.merge-toggle"]');
    if (!btn) return;
    btn.setAttribute("title", lastMergeTooltip);
    btn.setAttribute("aria-label", lastMergeTooltip);
  }

  function updateMergeState(range: IRange | null | undefined) {
    if (!canWrite()) {
      mergeDisabled$.next(true);
      mergeActivated$.next(false);
      mergeCanNormal$.next(false);
      mergeCanSum$.next(false);
      mergeCanUnmerge$.next(false);
      lastMergeTooltip = currentClosed ? "마감된 문서에서는 병합할 수 없습니다." : "읽기 전용 모드에서는 병합할 수 없습니다.";
      syncMergeButtonAccessibility();
      return;
    }
    const inspection = inspectMergeSelection(grid, range);
    mergeDisabled$.next(!inspection.allowed);
    mergeActivated$.next(inspection.isUnmerge);
    mergeCanUnmerge$.next(inspection.allowed && inspection.isUnmerge);
    mergeCanNormal$.next(inspection.allowed && !inspection.isUnmerge);
    mergeCanSum$.next(inspection.allowed && !inspection.isUnmerge && inspection.canSum);
    lastMergeTooltip = !inspection.allowed
      ? (inspection.reason ?? "선택 범위는 병합할 수 없습니다.")
      : inspection.isUnmerge
        ? "셀 병합 해제"
        : "셀 병합";
    syncMergeButtonAccessibility();
  }

  function commit(next: CurriculumDocument) {
    events.change(next);
  }

  function restoreSelection(range: IRange) {
    if (disposed) return;
    try {
      sheet.setActiveRange(
        sheet.getRange(
          range.startRow,
          range.startColumn,
          range.endRow - range.startRow + 1,
          range.endColumn - range.startColumn + 1,
        ),
      );
      select();
    } catch {
      // Ignore if range is out of bounds after a concurrent edit
    }
  }

  /** Apply merge/unmerge + changed display cells in-place without destroying the canvas. */
  function applyInPlaceDiff(before: typeof grid, after: typeof grid) {
    const unitId = book.getId();
    const subUnitId = sheet.getSheetId();
    const prevMerges = bodyMergeEntries(before);
    const nextMerges = bodyMergeEntries(after);
    const prevMap = new Map(prevMerges.map((m) => [rangeKey(m), m]));
    const nextMap = new Map(nextMerges.map((m) => [rangeKey(m), m]));

    const toRemove: IRange[] = [];
    for (const [k, m] of prevMap) {
      if (!nextMap.has(k)) {
        toRemove.push({
          startRow: m.startRow,
          endRow: m.endRow,
          startColumn: m.startColumn,
          endColumn: m.endColumn,
        });
      }
    }
    const toAdd: IRange[] = [];
    for (const [k, m] of nextMap) {
      if (!prevMap.has(k)) {
        toAdd.push({
          startRow: m.startRow,
          endRow: m.endRow,
          startColumn: m.startColumn,
          endColumn: m.endColumn,
        });
      }
    }

    const beforeWb = workbookData(before).sheets?.plan?.cellData ?? {};
    const afterWb = workbookData(after).sheets?.plan?.cellData ?? {};
    const cells: IWorksheetData["cellData"] = {};
    const rowCount = after.all.length + firstBodyRow;
    for (let r = firstBodyRow; r < rowCount; r++) {
      for (let c = 0; c < after.columns.length; c++) {
        const prevCell = beforeWb[r]?.[c];
        const nextCell = afterWb[r]?.[c];
        const prevVal = prevCell?.v ?? null;
        const nextVal = nextCell?.v ?? null;
        const prevBg = typeof prevCell?.s === "object" ? prevCell?.s?.bg?.rgb : undefined;
        const nextBg = typeof nextCell?.s === "object" ? nextCell?.s?.bg?.rgb : undefined;
        const prevInk = typeof prevCell?.s === "object" ? prevCell?.s?.cl?.rgb : undefined;
        const nextInk = typeof nextCell?.s === "object" ? nextCell?.s?.cl?.rgb : undefined;
        const wasTouched = touched.has(`${r}:${c}`);
        if (prevVal !== nextVal || prevBg !== nextBg || prevInk !== nextInk || wasTouched) {
          (cells[r] ??= {})[c] = {
            v: nextVal,
            p: null,
            f: null,
            t: typeof nextVal === "number" ? 2 : typeof nextVal === "boolean" ? 3 : 1,
            ...(typeof nextCell?.s === "object" && nextCell.s ? { s: nextCell.s } : {}),
          };
        }
      }
    }

    internal = true;
    try {
      if (toRemove.length) {
        api.syncExecuteCommand(RemoveWorksheetMergeMutation.id, {
          unitId,
          subUnitId,
          ranges: toRemove,
        });
      }
      if (Object.keys(cells).length) {
        api.syncExecuteCommand(SetRangeValuesMutation.id, {
          unitId,
          subUnitId,
          cellValue: cells,
        });
      }
      if (toAdd.length) {
        api.syncExecuteCommand(AddWorksheetMergeMutation.id, {
          unitId,
          subUnitId,
          ranges: toAdd,
        });
      }
    } finally {
      internal = false;
    }
  }

  function applyMergeRanges(nextRanges: GridMergeRange[], focusRange: IRange) {
    try {
      const nextDoc = mergeLayout(grid, nextRanges);
      const after = curriculumGrid({ ...grid.source, doc: nextDoc }, spare);
      applyInPlaceDiff(grid, after);
      grid = after;
      commit(nextDoc);
      restoreSelection(focusRange);
      updateMergeState(focusRange);
    } catch (e) {
      events.error(e instanceof Error ? e.message : "셀 병합을 적용하지 못했습니다.");
      restoreSelection(focusRange);
    }
  }

  function applyMergeMode(range: IRange, mode: "normal" | "sum") {
    const existing: GridMergeRange[] = bodyMergeEntries(grid).map((m) => ({
      startRow: m.startRow,
      endRow: m.endRow,
      startColumn: m.startColumn,
      endColumn: m.endColumn,
      mode: m.mode,
    }));
    applyMergeRanges([...existing, { ...range, mode }], range);
  }

  function applyUnmerge(range: IRange) {
    const inspection = inspectMergeSelection(grid, range);
    if (!inspection.allowed || !inspection.isUnmerge) return;
    const removeSet = new Set(inspection.overlappingIndexes);
    const remaining: GridMergeRange[] = bodyMergeEntries(grid)
      .filter((_, idx) => !removeSet.has(idx))
      .map((m) => ({
        startRow: m.startRow,
        endRow: m.endRow,
        startColumn: m.startColumn,
        endColumn: m.endColumn,
        mode: m.mode,
      }));
    applyMergeRanges(remaining, range);
  }

  function requestMergeToggle(explicitMode?: "normal" | "sum") {
    if (!canWrite() || disposed || book.isCellEditing()) return;
    if (pending) flush();
    const rawRange = sheet.getActiveRange()?.getRange();
    if (!rawRange) return;
    const range: IRange = {
      startRow: Math.min(rawRange.startRow, rawRange.endRow),
      endRow: Math.max(rawRange.startRow, rawRange.endRow),
      startColumn: Math.min(rawRange.startColumn, rawRange.endColumn),
      endColumn: Math.max(rawRange.startColumn, rawRange.endColumn),
    };
    const inspection = inspectMergeSelection(grid, range);
    if (!inspection.allowed) {
      events.error(inspection.reason ?? "선택한 범위는 병합할 수 없습니다.");
      return;
    }
    if (inspection.isUnmerge) {
      applyUnmerge(range);
      return;
    }
    if (explicitMode === "sum" && !inspection.canSum) {
      events.error("합산 병합은 같은 단위의 숫자 범위에서만 사용할 수 있습니다.");
      return;
    }
    if (explicitMode) {
      if (explicitMode === "normal" && !inspection.canSum && inspection.hidesValues) {
        events.requestMerge({
          kind: "text-confirm",
          range,
          normalPreview: inspection.normalPreview,
          apply: () => applyMergeMode(range, "normal"),
          cancel: () => restoreSelection(range),
        });
      } else {
        applyMergeMode(range, explicitMode);
      }
      return;
    }
    if (inspection.canSum) {
      events.requestMerge({
        kind: "numeric",
        range,
        normalPreview: inspection.normalPreview,
        sumPreview: inspection.sumPreview!,
        apply: (mode) => applyMergeMode(range, mode),
        cancel: () => restoreSelection(range),
      });
    } else if (inspection.hidesValues) {
      events.requestMerge({
        kind: "text-confirm",
        range,
        normalPreview: inspection.normalPreview,
        apply: () => applyMergeMode(range, "normal"),
        cancel: () => restoreSelection(range),
      });
    } else {
      applyMergeMode(range, "normal");
    }
  }

  function revertTouchedCells() {
    if (!writes.size) return;
    const wb = workbookData(grid).sheets?.plan?.cellData ?? {};
    const cells: IWorksheetData["cellData"] = {};
    for (const { row, col } of writes.values()) {
      const orig = wb[row]?.[col];
      (cells[row] ??= {})[col] = orig
        ? {
            v: orig.v ?? null,
            p: null,
            f: null,
            t: typeof orig.v === "number" ? 2 : typeof orig.v === "boolean" ? 3 : 1,
            ...(typeof orig.s === "object" && orig.s ? { s: orig.s } : {}),
          }
        : { v: null, p: null, f: null };
    }
    internal = true;
    try {
      api.syncExecuteCommand(SetRangeValuesMutation.id, {
        unitId: book.getId(),
        subUnitId: sheet.getSheetId(),
        cellValue: cells,
      });
    } finally {
      internal = false;
    }
  }

  function readStructure(snapshot: Partial<IWorksheetData>) {
    if (structure === "reorder-range")
      return commit(
        sortGrid(
          grid,
          Object.fromEntries(Object.entries(order).map(([k, v]) => [Number(k) - 1, v - 1])),
        ),
      );
    if (structure.includes("col")) {
      const ids = Array.from({ length: snapshot.columnCount ?? 0 }, (_, j) =>
        key(snapshot.columnData?.[j]),
      );
      if (structure !== "insert-col" && ids.includes(null)) throw Error("열 연결을 확인하세요.");
      return commit(changeGridColumns(grid, ids));
    }
    const ids = Array.from({ length: snapshot.rowCount ?? 0 }, (_, i) =>
      key(snapshot.rowData?.[i]),
    );
    const footer = grid.all.slice(grid.rows.length).map((r) => r.id);
    if (
      ids[0] !== "band" ||
      ids[1] !== "header" ||
      !footer.every((id, i) => ids[ids.length - footer.length + i] === id)
    )
      throw Error("머리글과 합계는 이동하거나 삭제할 수 없습니다.");
    const body = ids.slice(2, -footer.length);
    if (structure === "remove-rows") {
      const deleted = grid.source.table.rows.filter((r) => !body.includes(r.id));
      if (!deleted.length) return;
      void events.remove(deleted);
      return;
    }
    commit(orderGridRows(grid, body));
  }

  function flush() {
    if (pending) clearTimeout(pending);
    pending = undefined;
    if (disposed) return;
    try {
      const data = book.save();
      const snapshot = data.sheets.plan;
      if (!snapshot) throw Error("편성표를 다시 열어 주세요.");
      if (structure) {
        if (moved) {
          const movedRange = sheet.getRange(moved.row, moved.col, moved.height, moved.width);
          events.select({ ...moved, address: movedRange.getA1Notation() ?? "" });
        }
        readStructure(snapshot);
        return;
      }
      const changes: GridChange[] = [];
      for (const { row, col, write, format } of writes.values()) {
        const value = snapshot.cellData?.[row]?.[col];
        const s = value?.s;
        const style = typeof s === "string" ? data.styles[s] : s;
        changes.push({ row: row - 1, col, write, value: value ?? null, style: format ? style ?? {} : undefined });
      }
      const prevIssues = new Set(
        (grid.source.doc.sheet?.draftIssues ?? []).map(
          (item) => `${item.rowId}|${item.colId ?? ""}|${item.message}`,
        ),
      );
      let next = changes.length ? editGrid(grid, changes) : grid.source.doc;
      if (resize) {
        const layout = structuredClone(next.sheet?.layout ?? grid.layout);
        grid.columns.forEach((c, i) => {
          const w = snapshot.columnData?.[i]?.w;
          if (w && w !== c.width) layout.widths[c.id] = Math.min(1200, Math.max(24, w));
        });
        grid.source.table.rows.forEach((r, i) => {
          const h = snapshot.rowData?.[i + 2]?.h;
          if (h) layout.heights[r.id] = Math.min(600, Math.max(12, h));
        });
        const visible = new Set(grid.columns.map((c) => c.id));
        layout.hidden = [
          ...(layout.hidden ?? []).filter((id) => !visible.has(id)),
          ...grid.columns.filter((_, i) => snapshot.columnData?.[i]?.hd === 1).map((c) => c.id),
        ];
        layout.hiddenRows = grid.source.table.rows
          .filter((_, i) => snapshot.rowData?.[i + 2]?.hd === 1)
          .map((r) => r.id);
        next = withLayout(next, layout);
      }
      if (next !== grid.source.doc) {
        touched = new Set(writes.keys());
        commit(next);
        const newIssue = (next.sheet?.draftIssues ?? []).find(
          (item) => !prevIssues.has(`${item.rowId}|${item.colId ?? ""}|${item.message}`),
        );
        if (newIssue) {
          events.error(newIssue.message);
        }
      }
    } catch (e) {
      const msg =
        e instanceof Error && e.name !== "ZodError"
          ? e.message
          : "열, 메모 길이 또는 서식 저장 범위를 확인하세요.";
      if (!structure && writes.size) {
        // Recover in-place without destroying the canvas!
        revertTouchedCells();
        events.error(msg);
      } else {
        events.reset(msg);
      }
    } finally {
      writes.clear();
      structure = "";
      order = {};
      resize = false;
      moved = undefined;
    }
  }

  function select() {
    const range = sheet.getActiveRange();
    const start = range?.getRange();
    if (start) {
      events.select({
        row: start.startRow,
        col: start.startColumn,
        width: start.endColumn - start.startColumn + 1,
        height: start.endRow - start.startRow + 1,
        address: range?.getA1Notation() ?? "",
      });
      updateMergeState(start);
    }
  }

  function applyRowValidations(targetGrid: typeof grid) {
    if (!targetGrid.rows.length) return;
    // Apply dropdown choices to ALL body rows (both new and registered — no registration lock!)
    for (const [j, col] of targetGrid.columns.entries()) {
      if (!col.options.choices?.length) continue;
      const rule = api
        .newDataValidation()
        .requireValueInList(col.options.choices, false, true)
        .setAllowInvalid(true)
        .setOptions({ renderMode: DataValidationRenderMode.CUSTOM })
        .build();
      rule.rule.formula2 = col.options.choices
        .map((_, i) => ["#DCEBE6", "#E0E7FF", "#FFEDCC", "#F4E2FC"][i % 4])
        .join(",");
      sheet.getRange(firstBodyRow, j, targetGrid.rows.length, 1).setDataValidation(rule);
    }
  }

  function installRibbonAndMenus() {
    const commands: ICommand[] = [
      {
        id: "eduplan.merge-toggle",
        type: CommandType.OPERATION,
        handler: () => {
          requestMergeToggle();
          return true;
        },
      },
      {
        id: "eduplan.merge-normal",
        type: CommandType.OPERATION,
        handler: () => {
          requestMergeToggle("normal");
          return true;
        },
      },
      {
        id: "eduplan.merge-sum",
        type: CommandType.OPERATION,
        handler: () => {
          requestMergeToggle("sum");
          return true;
        },
      },
      {
        id: "eduplan.unmerge",
        type: CommandType.OPERATION,
        handler: () => {
          const r = sheet.getActiveRange()?.getRange();
          if (r) applyUnmerge(r);
          return true;
        },
      },
    ];
    for (const cmd of commands) {
      handles.push(commandService.registerCommand(cmd));
    }

    const tab = "ribbon.curriculum";
    const mkBtn = (
      id: string,
      title: string,
      action: () => void,
      opts?: {
        icon?: string;
        disabled$?: BehaviorSubject<boolean> | ReturnType<typeof combineLatest>;
        hidden$?: BehaviorSubject<boolean> | ReturnType<typeof combineLatest>;
      },
    ) => {
      handles.push(
        commandService.registerCommand({
          id,
          type: CommandType.OPERATION,
          handler: () => {
            if (disposed) return false;
            if (pending) flush();
            action();
            return true;
          },
        }),
      );
      return {
        menuItemFactory: () => ({
          id,
          title,
          tooltip: title,
          icon: opts?.icon,
          type: MenuItemType.BUTTON,
          disabled$: opts?.disabled$ as never,
          hidden$: opts?.hidden$ as never,
        }),
      };
    };

    const writeDisabled$ = editable$.pipe(map((v) => !v));
    const closeVisible$ = combineLatest([editable$, canClose$, closed$]).pipe(
      map(([ed, canCl, cl]) => !ed || !canCl || cl),
    );
    const reopenHidden$ = combineLatest([canClose$, closed$]).pipe(
      map(([canCl, cl]) => !canCl || !cl),
    );
    const removedHidden$ = combineLatest([editable$, hasRemovedCols$]).pipe(
      map(([ed, rem]) => !ed || !rem),
    );

    menu.mergeMenu({
      ribbon: {
        "ribbon.start": {
          title: "홈",
          order: 1,
          [RibbonStartGroup.HISTORY]: {
            "eduplan.save": {
              order: -1,
              ...mkBtn("eduplan.save", "저장", () => events.ribbon("save"), {
                disabled$: writeDisabled$ as never,
              }),
            },
          },
          [RibbonStartGroup.LAYOUT]: {
            // Hide native multi-option merge dropdown (all/horizontal/vertical/cancel)
            [AddWorksheetMergeCommand.id]: {
              menuItemFactory: () => ({
                id: AddWorksheetMergeCommand.id,
                type: MenuItemType.BUTTON,
                hidden$: of(true),
              }),
            },
            // Replace with single Merge/Unmerge toggle button at exact same position & icon
            "eduplan.merge-toggle": {
              order: 8,
              menuItemFactory: () => ({
                id: "eduplan.merge-toggle",
                icon: "MergeAllIcon",
                tooltip: "셀 병합 / 병합 해제",
                type: MenuItemType.BUTTON,
                disabled$: mergeDisabled$,
                activated$: mergeActivated$,
              }),
            },
          },
        },
        "ribbon.insert": {
          title: "삽입",
          order: 2,
          "ep.structural": {
            "eduplan.insert": { order: 0, ...mkBtn("eduplan.insert", "행 삽입", () => run("insert"), { disabled$: writeDisabled$ as never }) },
            "eduplan.delete": { order: 1, ...mkBtn("eduplan.delete", "행 삭제", () => run("delete"), { disabled$: writeDisabled$ as never }) },
            "eduplan.up": { order: 2, ...mkBtn("eduplan.up", "행 위로", () => run("up"), { disabled$: writeDisabled$ as never }) },
            "eduplan.down": { order: 3, ...mkBtn("eduplan.down", "행 아래로", () => run("down"), { disabled$: writeDisabled$ as never }) },
            "eduplan.column": { order: 4, ...mkBtn("eduplan.column", "열 추가", () => run("column"), { disabled$: writeDisabled$ as never }) },
            "eduplan.drop": { order: 5, ...mkBtn("eduplan.drop", "열 삭제", () => run("drop"), { disabled$: writeDisabled$ as never }) },
            "eduplan.restore": {
              order: 6,
              ...mkBtn(
                "eduplan.restore",
                "시수 열 복원",
                () =>
                  commit(
                    withLayout(
                      grid.source.doc,
                      restoreColumns(
                        grid.layout,
                        grid.columns.map((c) => c.id),
                      ),
                    ),
                  ),
                { hidden$: removedHidden$ as never },
              ),
            },
          },
        },
        "ribbon.data": {
          order: 3,
          "ep.sort": {
            "eduplan.asc": { order: 0, ...mkBtn("eduplan.asc", "전체 행 오름차순", () => run("asc"), { disabled$: writeDisabled$ as never }) },
            "eduplan.desc": { order: 1, ...mkBtn("eduplan.desc", "전체 행 내림차순", () => run("desc"), { disabled$: writeDisabled$ as never }) },
          },
        },
        "ribbon.view": {
          title: "보기",
          order: 4,
          "ep.display": {
            "eduplan.freeze": {
              order: 0,
              ...mkBtn("eduplan.freeze", "선택 열 앞까지 고정", () =>
                sheet.setFrozenColumns(sheet.getActiveRange()?.getRange().startColumn ?? 0),
              ),
            },
            "eduplan.unfreeze": {
              order: 1,
              ...mkBtn("eduplan.unfreeze", "열 고정 해제", () => sheet.setFrozenColumns(0)),
            },
            "eduplan.hide": {
              order: 2,
              ...mkBtn("eduplan.hide", "열 숨기기", () => {
                const r = sheet.getActiveRange()?.getRange();
                if (r) sheet.hideColumns(r.startColumn, r.endColumn - r.startColumn + 1);
              }),
            },
            "eduplan.reveal": {
              order: 3,
              ...mkBtn("eduplan.reveal", "모두 표시", () => {
                sheet.showColumns(0, grid.columns.length);
                sheet.showRows(0, grid.all.length + 2);
              }),
            },
          },
        },
        [tab]: {
          title: "교육과정",
          order: 5,
          "ep.plan": {
            ...(grid.source.mode !== "direct"
              ? {
                  "eduplan.settings": {
                    order: 0,
                    ...mkBtn("eduplan.settings", "편성 설정", () => events.ribbon("settings"), {
                      disabled$: writeDisabled$ as never,
                    }),
                  },
                  "eduplan.adjust": {
                    order: 1,
                    ...mkBtn("eduplan.adjust", "시수 조정", () => events.ribbon("adjust"), {
                      disabled$: writeDisabled$ as never,
                    }),
                  },
                }
              : {}),
            "eduplan.review": {
              order: 1.1,
              ...mkBtn("eduplan.review","편성 검토",()=>events.ribbon("review")),
            },
            ...(grid.source.mode==="scenario"?{
              "eduplan.free":{
                order:1.2,
                ...mkBtn("eduplan.free","자유학기 설정",()=>events.ribbon("free"),{disabled$:writeDisabled$ as never}),
              },
            }:{}),
            "eduplan.groups": {
              order: 2,
              ...mkBtn("eduplan.groups", "교과군 시수 합계", () => events.ribbon("groups")),
            },
            "eduplan.close": {
              order: 3,
              ...mkBtn("eduplan.close", "마감", () => events.ribbon("close"), {
                hidden$: closeVisible$ as never,
              }),
            },
            "eduplan.reopen": {
              order: 4,
              ...mkBtn("eduplan.reopen", "마감 취소", () => events.ribbon("close"), {
                hidden$: reopenHidden$ as never,
              }),
            },
          },
        },
      },
      [ContextMenuPosition.MAIN_AREA]: {
        [ContextMenuGroup.LAYOUT]: {
          "eduplan.merge-normal": {
            order: 20,
            menuItemFactory: () => ({
              id: "eduplan.merge-normal",
              title: "일반 병합",
              type: MenuItemType.BUTTON,
              hidden$: mergeCanNormal$.pipe(map((ok) => !ok)),
            }),
          },
          "eduplan.merge-sum": {
            order: 21,
            menuItemFactory: () => ({
              id: "eduplan.merge-sum",
              title: "합산 병합",
              type: MenuItemType.BUTTON,
              hidden$: mergeCanSum$.pipe(map((ok) => !ok)),
            }),
          },
          "eduplan.unmerge": {
            order: 22,
            menuItemFactory: () => ({
              id: "eduplan.unmerge",
              title: "병합 해제",
              type: MenuItemType.BUTTON,
              hidden$: mergeCanUnmerge$.pipe(map((ok) => !ok)),
            }),
          },
        },
      },
    });
  }

  try {
    applyRowValidations(grid);
    if (!canWrite()) book.setEditable(false);
    installRibbonAndMenus();
    session.clearHistory();

    handles.push(
      book.onSelectionChange(select),
      api.addEvent(api.Event.BeforeCommandExecute, (event) => {
        if (internal || disposed) return;
        // Intercept native merge/unmerge commands BEFORE Univer clears covered cells!
        if (nativeMergeCommands.has(event.id)) {
          event.cancel = true;
          requestMergeToggle();
          return;
        }
        if (event.id === RemoveWorksheetMergeCommand.id) {
          event.cancel = true;
          const r = sheet.getActiveRange()?.getRange();
          if (r) applyUnmerge(r);
          return;
        }
        // Intercept row deletion BEFORE Univer mutates rows so Cancel causes zero canvas flicker!
        if (
          (event.id === RemoveRowCommand.id || event.id === RemoveRowByRangeCommand.id) &&
          canWrite()
        ) {
          const range = sheet.getActiveRange()?.getRange();
          if (range) {
            event.cancel = true;
            if (range.startRow < firstBodyRow || range.endRow >= grid.rows.length + firstBodyRow) {
              events.error("머리글과 합계 행은 삭제할 수 없습니다.");
              return;
            }
            const selectedRows = grid.rows.slice(
              range.startRow - firstBodyRow,
              range.endRow - firstBodyRow + 1,
            );
            const activeIds = new Set(grid.source.table.rows.map((r) => r.id));
            const targetRows = selectedRows.filter((r) => activeIds.has(r.id));
            if (targetRows.length) {
              void events.remove(targetRows);
            }
            return;
          }
        }
        if (blocked.has(event.id.replace(/^sheet\.mutation\./, ""))) {
          event.cancel = true;
          events.error("편성표의 연결을 유지하기 위해 행·열 단위로 편집하세요.");
        }
      }),
      api.addEvent(api.Event.BeforeUndo, (event) => {
        if (internal || disposed || book.isCellEditing()) return;
        event.cancel = true;
        if (!canWrite()) return;
        if (pending) flush();
        events.history(true);
      }),
      api.addEvent(api.Event.BeforeRedo, (event) => {
        if (internal || disposed || book.isCellEditing()) return;
        event.cancel = true;
        if (!canWrite()) return;
        if (pending) flush();
        events.history(false);
      }),
      api.onCommandExecuted((command) => {
        if (internal || disposed || !canWrite() || !command.id.startsWith("sheet.mutation.")) return;
        const action = command.id.slice("sheet.mutation.".length);
        if (structural.has(action)) {
          structure = action;
          if (action === "reorder-range")
            order = (command.params as { order: Record<number, number> }).order;
        } else if (geometry.has(action) || /^set-(col|row)-(hidden|visible)$/.test(action)) {
          resize = true;
        } else if (command.id === MoveRangeMutation.id) {
          const { fromRange, toRange } = command.params as IMoveRangeMutationParams;
          for (const r of [fromRange, toRange]) {
            if (!r) continue;
            for (let i = r.startRow; i <= Math.min(r.endRow, grid.all.length + 1); i++) {
              for (let j = r.startColumn; j <= Math.min(r.endColumn, grid.columns.length - 1); j++) {
                writes.set(i + ":" + j, { row: i, col: j, write: true, format: true });
              }
            }
          }
        } else if (command.id === SetRangeValuesMutation.id) {
          const cells = (command.params as ISetRangeValuesMutationParams).cellValue;
          if (!cells) return;
          for (const [i, row] of Object.entries(cells))
            for (const [j, cell] of Object.entries(row ?? {})) {
              if (cell != null && typeof cell !== "object") continue;
              const id = i + ":" + j;
              const prior = writes.get(id);
              const write = !cell || "v" in cell || "p" in cell || "f" in cell;
              const format = !!cell && "s" in cell;
              if (write || format)
                writes.set(id, {
                  row: Number(i),
                  col: Number(j),
                  write: write || !!prior?.write,
                  format: format || !!prior?.format,
                });
            }
        } else return;
        pending ??= setTimeout(flush, 0);
      }),
    );

    const r = Math.min(grid.rows.length + 1, Math.max(0, position.row));
    const c = Math.min(grid.columns.length - 1, Math.max(0, position.col));
    const height = Math.min(position.height, grid.rows.length + 2 - r);
    const width = Math.min(position.width, grid.columns.length - c);
    sheet.setActiveRange(sheet.getRange(r, c, height, width));
    if (r > 2 || c > 0) sheet.scrollToCell(r, c);
    select();
  } catch (e) {
    window.removeEventListener("keydown", dispatchKeyboard, true);
    session.dispose();
    throw e;
  }

  /** Update read/write/closed permissions in-place without destroying the canvas! */
  function setAccess(next: { editable: boolean; closed: boolean; canClose: boolean }) {
    if (disposed) return;
    currentEditable = next.editable;
    currentClosed = next.closed;
    currentCanClose = next.canClose;
    const writable = canWrite();
    internal = true;
    try {
      book.setEditable(writable);
    } finally {
      internal = false;
    }
    editable$.next(writable);
    closed$.next(currentClosed);
    canClose$.next(currentCanClose);
    updateMergeState(sheet.getActiveRange()?.getRange());
  }

  function sync(next: GridSource) {
    if (disposed || restarting || (next.doc === grid.source.doc && next.model === grid.source.model))
      return;
    const usedIds = new Set(next.table.rows.map((r) => r.id));
    const remainingSpare = spare.filter((id) => !usedIds.has(id)).length;
    if (remainingSpare < 4 && next.table.rows.length + remainingSpare < rowLimit) {
      const needed = Math.min(
        16 - remainingSpare,
        rowLimit - next.table.rows.length - remainingSpare,
      );
      for (let i = 0; i < needed; i++) spare.push(crypto.randomUUID());
    }
    const after = curriculumGrid(next, spare);
    hasRemovedCols$.next(after.layout.removed.length > 0);
    const colChanged =
      grid.columns.length !== after.columns.length ||
      grid.columns.some((c, i) => c.id !== after.columns[i].id);
    if (colChanged) {
      restarting = true;
      events.reset();
      return;
    }
    if (pending) return;
    if (touched.size && [...touched].some((k) => Number(k.split(":")[0]) < firstBodyRow)) {
      restarting = true;
      events.reset();
      return;
    }

    const unitId = book.getId();
    const subUnitId = sheet.getSheetId();
    const prevTotalRows = grid.all.length + firstBodyRow;
    const nextTotalRows = after.all.length + firstBodyRow;

    // Handle row count delta in-place (insert/remove rows without destroying canvas!)
    if (nextTotalRows !== prevTotalRows) {
      internal = true;
      try {
        if (nextTotalRows > prevTotalRows) {
          const delta = nextTotalRows - prevTotalRows;
          api.syncExecuteCommand(InsertRowMutation.id, {
            unitId,
            subUnitId,
            range: {
              startRow: prevTotalRows,
              endRow: prevTotalRows + delta - 1,
              startColumn: 0,
              endColumn: after.columns.length - 1,
            },
            rowInfo: Object.fromEntries(
              Array.from({ length: delta }, (_, k) => [prevTotalRows + k, { h: 34 }]),
            ),
          });
        } else {
          api.syncExecuteCommand(RemoveRowMutation.id, {
            unitId,
            subUnitId,
            range: {
              startRow: nextTotalRows,
              endRow: prevTotalRows - 1,
              startColumn: 0,
              endColumn: after.columns.length - 1,
            },
          });
        }
      } catch {
        internal = false;
        restarting = true;
        events.reset();
        return;
      } finally {
        internal = false;
      }
      // Mark all body+footer rows for full value/style reconciliation after row shift
      touched = new Set();
      for (let r = firstBodyRow; r < nextTotalRows; r++) {
        for (let c = 0; c < after.columns.length; c++) touched.add(`${r}:${c}`);
      }
    } else if (
      grid.rows.length !== after.rows.length ||
      grid.rows.some((r, i) => r.id !== after.rows[i].id)
    ) {
      // Row IDs shifted (e.g., draft promotion remapped tempId->realId or row reorder) — reconcile cells in-place!
      for (let r = firstBodyRow; r < nextTotalRows; r++) {
        for (let c = 0; c < after.columns.length; c++) touched.add(`${r}:${c}`);
      }
    }

    applyInPlaceDiff(grid, after);
    touched.clear();
    grid = after;
    updateMergeState(sheet.getActiveRange()?.getRange());
  }

  function run(action: "up" | "down" | "insert" | "delete" | "column" | "drop" | "asc" | "desc") {
    const selection = sheet.getActiveRange();
    if (!canWrite() || !selection || book.isCellEditing()) return;
    const { startRow: a, endRow: b, startColumn: c, endColumn: d } = selection.getRange();
    if (action === "column") sheet.insertColumnsAfter(d, 1);
    else if (action === "drop") sheet.deleteColumns(c, d - c + 1);
    else if (action === "asc" || action === "desc") {
      const n = grid.source.table.rows.length;
      if (n > 1)
        sheet.getRange(2, 0, n, grid.columns.length).sort({ column: c, ascending: action === "asc" });
    } else if (a >= firstBodyRow && b <= grid.rows.length + 1) {
      if (action === "insert") sheet.insertRowsBefore(a, b - a + 1);
      else if (action === "delete") {
        const selectedRows = grid.rows.slice(a - firstBodyRow, b - firstBodyRow + 1);
        const activeIds = new Set(grid.source.table.rows.map((r) => r.id));
        const targetRows = selectedRows.filter((r) => activeIds.has(r.id));
        if (targetRows.length) void events.remove(targetRows);
      } else {
        const dir = action === "up" ? -1 : 1;
        if (a + dir < firstBodyRow || b + dir > grid.source.table.rows.length + 1) return;
        moved = { row: a + dir, col: c, height: b - a + 1, width: d - c + 1 };
        sheet.moveRows(selection, dir < 0 ? a - 1 : b + 2);
        sheet.setActiveRange(sheet.getRange(a + dir, c, b - a + 1, d - c + 1));
      }
    }
  }

  // Intercept pastes on header or pastes larger than current spare rows cleanly
  const paste = (event: ClipboardEvent) => {
    if (!canWrite() || disposed || book.isCellEditing() || event.defaultPrevented) return;
    const text = event.clipboardData?.getData("text/plain");
    const first = sheet.getActiveRange()?.getRange();
    if (!first || !text || !(event.target instanceof Element) || !container.contains(event.target))
      return;
    if (first.startRow < firstBodyRow) {
      events.error("머리글에는 붙여넣을 수 없습니다. 과목 행을 선택하세요.");
      event.preventDefault();
      event.stopImmediatePropagation();
      return;
    }
    const { startColumn } = first;
    const startRow = first.startRow - 1;
    try {
      const matrix = parseTSV(text);
      const end = startRow + matrix.length - 1;
      if (matrix.some((row) => row.length + startColumn > grid.columns.length))
        throw Error("붙여넣을 열이 부족합니다. 열을 먼저 추가하세요.");
      if (end <= grid.rows.length) return;
      if (end > rowLimit || startRow > grid.rows.length)
        throw Error("과목은 최대 500행까지 입력할 수 있습니다. 합계 위의 빈 행을 선택하세요.");
      const extra = Array.from({ length: end - grid.rows.length }, () => crypto.randomUUID());
      spare.push(...extra);
      const expanded = curriculumGrid(grid.source, spare);
      const next = editGrid(
        expanded,
        matrix.flatMap((line, i) =>
          line.map((v, j) => ({
            row: startRow + i,
            col: startColumn + j,
            write: true,
            value: { v },
          })),
        ),
      );
      commit(next);
    } catch (error) {
      events.error(
        error instanceof Error && error.name !== "ZodError"
          ? error.message
          : "붙여넣기 범위와 메모 길이를 확인하세요.",
      );
    }
    event.preventDefault();
    event.stopImmediatePropagation();
  };

  const keyboard = (event: KeyboardEvent) => {
    if (disposed || book.isCellEditing() || event.isComposing) return;
    if ((event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey && event.key === "Home" &&
        event.target instanceof Element && container.contains(event.target) &&
        !event.target.closest("input,textarea")) {
      event.preventDefault();
      event.stopImmediatePropagation();
      sheet.setActiveRange(sheet.getRange(firstBodyRow,0,1,1));
      sheet.scrollToCell(firstBodyRow,0);
      select();
      return;
    }
    if (!canWrite()) return;
    if (
      event.target instanceof Element &&
      !container.contains(event.target) &&
      event.target.closest('input, textarea, [contenteditable="true"], [role="dialog"]')
    )
      return;
    const k = event.key.toLowerCase();
    if ((event.ctrlKey || event.metaKey) && !event.altKey && (k === "z" || k === "y")) {
      event.preventDefault();
      event.stopImmediatePropagation();
      if (pending) flush();
      events.history(k === "z" && !event.shiftKey);
    } else if (event.altKey && (k === "arrowup" || k === "arrowdown")) {
      event.preventDefault();
      event.stopImmediatePropagation();
      run(k === "arrowup" ? "up" : "down");
    }
  };

  function focusCell(subjectId: string, colId?: string) {
    if (disposed) return;
    const rowIdx = grid.rows.findIndex((r) => r.id === subjectId);
    if (rowIdx < 0) return;
    const colIdx = colId ? Math.max(0, grid.columns.findIndex((c) => c.id === colId)) : 0;
    const sheetRow = rowIdx + firstBodyRow;
    sheet.setActiveRange(sheet.getRange(sheetRow, colIdx, 1, 1));
    sheet.scrollToCell(sheetRow, colIdx);
    select();
  }

  function flushNow() {
    if (disposed) return;
    try {
      if (book.isCellEditing()) {
        // Blur active editor to commit in-flight cell input cleanly before close/save
        (document.activeElement as HTMLElement | null)?.blur?.();
      }
    } catch {
      // Ignore blur failure
    }
    if (pending) flush();
  }

  activeKeyboard = keyboard;
  window.addEventListener("paste", paste, true);
  return {
    run,
    sync,
    setAccess,
    focusCell,
    flushNow,
    dispose() {
      disposed = true;
      activeKeyboard = null;
      clearTimeout(pending);
      window.removeEventListener("paste", paste, true);
      window.removeEventListener("keydown", dispatchKeyboard, true);
      editable$.complete();
      closed$.complete();
      canClose$.complete();
      mergeDisabled$.complete();
      mergeActivated$.complete();
      mergeCanNormal$.complete();
      mergeCanSum$.complete();
      mergeCanUnmerge$.complete();
      hasRemovedCols$.complete();
      session.dispose();
    },
  };
}
