import {isReference, type CellValue, type ReferenceOption, type TableColumn} from "./dynamic-table";

const normalized = (value: string) => value.normalize("NFC").trim().toLowerCase();

export function sheetChoices(column: TableColumn, references: readonly ReferenceOption[]): readonly ReferenceOption[] {
  return column.options.choices?.map(label => ({id: label, label})) ?? references;
}

export function matchesChoice(option: ReferenceOption, query: string) {
  return normalized(option.label).includes(normalized(query));
}

// Only a complete, unambiguous label or identifier may link a record without a pick.
export function exactChoice(options: readonly ReferenceOption[], text: string) {
  const value = normalized(text);
  if (!value) return;
  const exact = options.filter(o => normalized(o.label) === value || o.id === text.trim());
  if (exact.length) return exact.length === 1 ? exact[0] : undefined;
  const aliases = options.filter(o => {
    const code = o.label.match(/^\[([^\]]+)\]/)?.[1];
    if (code) return normalized(code) === value.replace(/^\[(.+)\]$/, "$1");
    return normalized(o.label.split("(")[0]) === value;
  });
  return aliases.length === 1 ? aliases[0] : undefined;
}

export function choiceValues(value: CellValue) {
  return isReference(value) ? value.ids : Array.isArray(value) ? value : typeof value === "string" && value ? [value] : [];
}

export function selectedValue(column: TableColumn, previous: CellValue, ids: string[], note?: string): CellValue {
  if (isReference(previous)) return {ids, note: note ?? previous.note};
  return column.type === "text" ? ids[0] ?? "" : ids;
}

export function parseChoices(text: string, column: TableColumn) {
  const options = sheetChoices(column, []);
  const one = exactChoice(options, text);
  if (one) return [one.id];
  const values = column.options.multiple ? text.split(text.includes("\n")?/\r?\n/:/,/) : [text];
  return [...new Set(values.map(v => v.trim()).filter(Boolean).map(v => exactChoice(options, v)?.id ?? v))];
}
