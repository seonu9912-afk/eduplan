import {
  CommandType, DataValidationRenderMode, HorizontalAlign, IUndoRedoService, LocaleType,
  mergeLocales, VerticalAlign, WrapStrategy, type ICellData, type IWorkbookData,
} from "@univerjs/core";
import { IMenuManagerService } from "@univerjs/ui";
import { greenTheme } from "@univerjs/themes";
import { UniverSheetsCorePreset } from "@univerjs/preset-sheets-core";
import { UniverSheetsDataValidationPreset } from "@univerjs/preset-sheets-data-validation";
import { UniverSheetsFilterPreset } from "@univerjs/preset-sheets-filter";
import { UniverSheetsSortPreset } from "@univerjs/preset-sheets-sort";
import { UniverSheetsFindReplacePreset } from "@univerjs/preset-sheets-find-replace";
import core from "@univerjs/preset-sheets-core/locales/ko-KR";
import validation from "@univerjs/preset-sheets-data-validation/locales/ko-KR";
import filter from "@univerjs/preset-sheets-filter/locales/ko-KR";
import sort from "@univerjs/preset-sheets-sort/locales/ko-KR";
import search from "@univerjs/preset-sheets-find-replace/locales/ko-KR";
import "@univerjs/preset-sheets-core/lib/index.css";
import "@univerjs/preset-sheets-data-validation/lib/index.css";
import "@univerjs/preset-sheets-filter/lib/index.css";
import "@univerjs/preset-sheets-sort/lib/index.css";
import "@univerjs/preset-sheets-find-replace/lib/index.css";
import { createUniver } from "./ieum/create-univer";
import { installMultiRowAutofit } from "./ieum/autofit-multi-row";
import { installAltEnterWrap } from "./ieum/alt-enter-wrap";
import { installSelectionWrapGuard } from "./ieum/selection-wrap-fix";
import { installArrowCollapse } from "./ieum/arrow-collapse-fix";
import { installClipboardAnchorTile } from "./ieum/clipboard-anchor-tile";
import { installTsvClipboardFix } from "./ieum/clipboard-tsv";
import { installKoreanDateInput } from "./ieum/korean-date-input";
import { sampleTable } from "./sample";
import { installListInput } from "./list-input";

const count = 100;
const palette = ["#DBEAFE", "#D1FAE5", "#FDE9C7", "#EDE9FE", "#FCE7F3"];
const colors: Record<string, string[]> = {
  status: ["#E2E8F0", "#FEEDB9", "#BCF2D9"], teacher: ["#D1FAE5", "#E0E7FF", "#FCE7F3"],
};

function example(): Partial<IWorkbookData> {
  const { rows, columns } = sampleTable();
  const cellData: Record<number, Record<number, ICellData>> = { 0: {} };
  const center = { ht: HorizontalAlign.CENTER, vt: VerticalAlign.MIDDLE };
  columns.forEach(({ name }, col) => {
    cellData[0][col] = { v: name, s: { ...center, bg: { rgb: "#137354" }, cl: { rgb: "#ffffff" }, bl: 1 } };
  });
  rows.forEach(({ cells }, i) => {
    const row: Record<number, ICellData> = {};
    cellData[i + 1] = row;
    columns.forEach(({ id, type }, col) => {
      const value = cells[id];
      if (type === "date") {
        row[col] = { v: Date.parse(String(value)) / 86400000 + 25569, s: { ...center, n: { pattern: "yyyy-mm-dd" } } };
      } else {
        row[col] = {
          v: Array.isArray(value) ? value.join(",") : typeof value === "number" ? value : String(value ?? ""),
          s: { ...center, ht: id === "topic" ? HorizontalAlign.LEFT : center.ht, tb: WrapStrategy.WRAP },
        };
      }
    });
  });
  return {
    id: "eduplan-lab", name: "국어 교수학습계획", sheetOrder: ["plan"],
    sheets: { plan: {
      id: "plan", name: "1학기 수업 계획", rowCount: count, columnCount: 26, defaultRowHeight: 37,
      defaultColumnWidth: 110, cellData, columnData: columns.map(({ width }) => ({ w: width })),
      freeze: { startRow: 1, startColumn: -1, xSplit: 0, ySplit: 1 },
    } },
  };
}

export type RowAction = "up" | "down" | "insert" | "delete";
export type LabSession = ReturnType<typeof openSheet>;

export function openSheet(container: HTMLElement, saved: string | null, onChange: () => void, onSelect: (range: string) => void) {
  const data: Partial<IWorkbookData> = saved ? JSON.parse(saved) : example();
  if (!data.sheetOrder?.length || !data.sheetOrder.every(id => data.sheets?.[id])) throw new Error("Invalid workbook");
  const sheets = UniverSheetsCorePreset({
    container, header: true, toolbar: true, ribbonType: "classic", contextMenu: true, formulaBar: false,
  });
  const runtime = createUniver({
    locale: LocaleType.KO_KR, locales: { [LocaleType.KO_KR]: mergeLocales(core, validation, filter, sort, search) },
    theme: greenTheme, darkMode: document.documentElement.dataset.theme === "dark",
    presets: [
      sheets,
      UniverSheetsDataValidationPreset({ showSearchOnDropdown: true, showEditOnDropdown: true }),
      UniverSheetsFilterPreset(), UniverSheetsSortPreset(), UniverSheetsFindReplacePreset(),
    ],
  });
  const { univer, univerAPI: api } = runtime;
  const handles: { dispose(): void }[] = [];
  function dispose() {
    handles.reverse().forEach(item => item.dispose());
    univer.dispose();
  }
  try {
    const book = api.createWorkbook(data);
    // The formula UI plugin also installs the sheet keyboard editor. Keep it mounted
    // but make its tab contextual and never activate that tab in this preview.
    univer.__getInjector().get(IMenuManagerService).mergeMenu({ "ribbon.formulas": { contextual: true } });
    if (!saved) {
      const sheet = book.getActiveSheet();
      sampleTable().columns.forEach(({ options, id, type }, col) => {
        const range = sheet.getRange(1, col, count - 1, 1);
        if (options.choices) {
          const rule = api.newDataValidation().requireValueInList(options.choices, options.multiple, true)
            .setAllowInvalid(true).setOptions({ renderMode: DataValidationRenderMode.CUSTOM }).build();
          const scheme = colors[id] ?? palette;
          rule.rule.formula2 = options.choices.map((_, i) => scheme[i % scheme.length]).join(",");
          range.setDataValidation(rule);
        } else if (type === "date") {
          const rule = api.newDataValidation().requireDateBetween(new Date(1900, 0, 1), new Date(9999, 11, 31))
            .setAllowInvalid(true).build();
          rule.rule.formula1 = "1";
          rule.rule.formula2 = "2958465";
          range.setDataValidation(rule);
        }
      });
      univer.__getInjector().get(IUndoRedoService).clearUndoRedo(book.getId());
    }
    handles.push(installClipboardAnchorTile(runtime), installTsvClipboardFix(runtime), installMultiRowAutofit(runtime),
      installSelectionWrapGuard(runtime), installArrowCollapse(runtime), installAltEnterWrap(runtime),
      installKoreanDateInput(runtime), installListInput(runtime));
    const address = () => onSelect(book.getActiveSheet().getActiveRange()?.getA1Notation() ?? "A1");
    handles.push(book.onSelectionChange(address), api.onCommandExecuted(command => {
      // Editor focus, selection and recalculation must not dirty the workbook.
      if (command.type === CommandType.MUTATION && !command.id.startsWith("doc.") &&
        !command.id.startsWith("formula.")) onChange();
    }));
    address();
    function act(action: RowAction) {
      const sheet = book.getActiveSheet();
      const selection = sheet.getSelection()?.getActiveRangeList();
      if (selection?.length !== 1 || book.isCellEditing()) return "편집을 마치고 한 범위만 선택하세요.";
      const source = selection[0];
      const { startRow, endRow, startColumn, endColumn } = source.getRange();
      const size = endRow - startRow + 1;
      const first = sheet.getSheetId() === "plan" ? 1 : 0;
      if (startRow < first || size >= sheet.getMaxRows()) return "데이터 행을 선택하세요.";
      if (action === "insert") sheet.insertRowsAfter(endRow, size);
      else if (action === "delete") sheet.deleteRows(startRow, size);
      else {
        const delta = action === "up" ? -1 : 1;
        if (startRow + delta < first || endRow + delta >= sheet.getMaxRows()) return "더 이동할 수 없어요.";
        // Univer takes an insertion boundary in the original coordinates.
        sheet.moveRows(source, delta < 0 ? startRow - 1 : endRow + 2);
        sheet.setActiveRange(sheet.getRange(startRow + delta, startColumn, size, endColumn - startColumn + 1));
      }
      address();
      return "";
    }
    return {
      dispose, act, editing: () => book.isCellEditing(),
      async snapshot() {
        if (book.isCellEditing() && !await book.endEditingAsync(true)) throw new Error("Editing in progress");
        return JSON.stringify(book.save());
      },
    };
  } catch (error) {
    dispose();
    throw error;
  }
}
