import { type ComponentType, useSyncExternalStore } from "react";
import { DataValidationType } from "@univerjs/core";
import { AFTER_CELL_EDIT, deserializeListOptions, SheetInterceptorService } from "@univerjs/sheets";
import { ISheetCellDropdownManagerService, type IDropdownParam } from "@univerjs/sheets-ui";
import { ComponentManager, type IPopup } from "@univerjs/ui";
import type { UniverRuntime } from "./ieum/create-univer";

type Options = Extract<IDropdownParam, { type: "list" }>["props"];
type ListProps = { popup: IPopup<Options> };

// In Univer 0.25.1 the dropdown search box takes focus while a cell IME
// composition is in progress. Filter the native list from the cell instead.
// An explicit arrow click still opens the full searchable multiselect.
export function installListInput({ univer, univerAPI: api }: UniverRuntime) {
  const injector = univer.__getInjector();
  injector.get(ISheetCellDropdownManagerService);
  const manager = injector.get(ComponentManager);
  const key = "sheets.dropdown.list";
  const NativeList: ComponentType<ListProps> = manager.get(key);
  if (!NativeList) throw new Error("Missing Univer list editor");
  let current = "";
  const listeners = new Set<() => void>();
  const subscribe = (fn: () => void) => {
    listeners.add(fn);
    return () => { listeners.delete(fn); };
  };
  function publish(text: string) {
    current = text.trim().toLowerCase();
    listeners.forEach(fn => fn());
  }
  const change = api.addEvent(api.Event.SheetEditChanging, event => publish(event.value.toPlainText()));
  const end = api.addEvent(api.Event.SheetEditEnded, () => publish(""));
  function CellList({ popup }: ListProps) {
    const query = useSyncExternalStore(subscribe, () => current);
    const props = popup.extraProps;
    if (!props || !api.getActiveWorkbook()?.isCellEditing()) return <NativeList popup={popup} />;
    const options = props.options.filter(item => item.label.toLowerCase().includes(query));
    return <NativeList popup={{ ...popup, extraProps: { ...props, showSearch: false, options } }} />;
  }
  manager.delete(key);
  const list = manager.register(key, CellList);
  const commit = injector.get(SheetInterceptorService).writeCellInterceptor.intercept(AFTER_CELL_EDIT, {
    priority: 95,
    handler(cell, ctx, next) {
      if (typeof cell?.v !== "string" || cell.f || cell.p) return next(cell);
      const input = cell.v.trim();
      if (!input || input.includes(" · ")) return next(cell);
      const rule = api.getActiveWorkbook()?.getActiveSheet().getRange(ctx.row, ctx.col).getDataValidation()?.rule;
      if (!rule?.formula1 || rule.formula1.startsWith("=") ||
        (rule.type !== DataValidationType.LIST_MULTIPLE && rule.type !== DataValidationType.LIST)) return next(cell);
      // Exact, unique code only. Never guess a full value from a description fragment.
      const matches = deserializeListOptions(rule.formula1).filter(label => label.startsWith(input + " · "));
      return next(matches.length === 1 ? { ...cell, v: matches[0] } : cell);
    },
  });
  return { dispose() { change.dispose(); end.dispose(); commit(); list.dispose(); } };
}
