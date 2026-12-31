import {
  ICommandService, IUndoRedoService, LocaleType,
  mergeLocales, type IWorkbookData,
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
import { installListInput } from "./list-input";

export function mountWorkbook(container: HTMLElement, data: Partial<IWorkbookData>, managed = false, customRibbon = false) {
  const sheets = UniverSheetsCorePreset({
    container, header: !customRibbon, toolbar: !customRibbon, ribbonType: "classic", contextMenu: true, formulaBar: false, footer: managed ? false : undefined,
  });
  const runtime = createUniver({
    locale: LocaleType.KO_KR, locales: { [LocaleType.KO_KR]: mergeLocales(core, validation, filter, sort, search) },
    theme: customRibbon ? {...greenTheme, primary:{
      ...greenTheme.primary, 50:"#eff6ff",100:"#dbeafe",200:"#bfdbfe",300:"#93c5fd",400:"#60a5fa",
      500:"#2563eb",600:"#1d4ed8",700:"#1e40af",800:"#1e3a8a",900:"#172554",
    }} : greenTheme, darkMode: document.documentElement.dataset.theme === "dark",
    presets: [
      sheets,
      UniverSheetsDataValidationPreset({ showSearchOnDropdown: true, showEditOnDropdown: !managed }),
      UniverSheetsFilterPreset(), UniverSheetsSortPreset(), UniverSheetsFindReplacePreset(),
    ],
  });
  const { univer, univerAPI: api } = runtime;
  const handles: { dispose(): void }[] = [];
  let disposed = false;
  function dispose() {
    if (disposed) return;
    disposed = true;
    handles.reverse().forEach(item => item.dispose());
    handles.length = 0;
    // Univer renders its own React root inside container; unmounting synchronously
    // inside a parent React effect cleanup triggers a nested-root race warning.
    setTimeout(() => {
      try {
        univer.dispose();
      } catch {
        // Ignore teardown errors when the host document is already unloading.
      }
    }, 0);
  }
  try {
    const book = api.createWorkbook(data);
    if (managed) {
      const theme = new MutationObserver(() => api.toggleDarkMode(document.documentElement.dataset.theme === "dark"));
      theme.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
      handles.push({ dispose: () => theme.disconnect() });
    }
    // The formula UI plugin also installs the sheet keyboard editor. Keep it mounted
    // but make its tab contextual and never activate that tab.
    univer.__getInjector().get(IMenuManagerService).mergeMenu({ "ribbon.formulas": { contextual: true } });
    handles.push(installClipboardAnchorTile(runtime), installTsvClipboardFix(runtime), installMultiRowAutofit(runtime),
      installSelectionWrapGuard(runtime), installArrowCollapse(runtime), installAltEnterWrap(runtime),
      installKoreanDateInput(runtime), installListInput(runtime));
    return {
      api,
      book,
      handles,
      dispose,
      menu: univer.__getInjector().get(IMenuManagerService),
      commandService: univer.__getInjector().get(ICommandService),
      clearHistory: () => univer.__getInjector().get(IUndoRedoService).clearUndoRedo(book.getId()),
    };
  } catch (error) {
    dispose();
    throw error;
  }
}
