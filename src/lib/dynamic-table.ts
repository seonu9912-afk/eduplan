import type {ColumnAppearance} from "./dynamic-column-appearance";
import type { TablePresentation } from "./dynamic-table-presentation";
// Framework-independent schema and immutable edits. Column names are presentation only.
export type ReferenceValue = { ids: string[]; note: string };
export type DateRange = { start: string; end: string };
export type CellValue = string | number | boolean | string[] | ReferenceValue | DateRange | null;
export type ColumnOptions = { choices?: string[]; multiple?: boolean; allowCustom?: boolean; required?: boolean; appearance?: ColumnAppearance };
export type TableColumn = { id: string; name: string; type: string; typeVersion: number; width: number; options: ColumnOptions };
export type TableRow = { id: string; cells: Record<string, CellValue> };
export type DynamicTable = { educationLinks?: import("./education-row-links").EducationRowLinkDraft; presentation?: TablePresentation; version: 1; columns: TableColumn[]; retiredColumns: TableColumn[]; rows: TableRow[]; retiredRows: TableRow[] };
export type ReferenceOption = { id: string; label: string };
export type ColumnType = {
  id: string; label: string; version: number;
  editor: "text" | "number" | "date" | "range" | "checkbox" | "select" | "reference";
  empty: () => CellValue;
  valid: (value: CellValue, options: ColumnOptions) => boolean;
  display: (value: CellValue, references?: readonly ReferenceOption[]) => string;
};
const stringValue = (v: CellValue) => typeof v === "string";
const numberValue = (v: CellValue) => v === null || typeof v === "number" && Number.isFinite(v);
const strings = (v: unknown): v is string[] => Array.isArray(v) && v.every(x => typeof x === "string");
export const isReference = (v: CellValue): v is ReferenceValue =>
  !!v && typeof v === "object" && "ids" in v && strings(v.ids) && "note" in v && typeof v.note === "string";
export const isRange = (v: CellValue): v is DateRange =>
  !!v && typeof v === "object" && "start" in v && "end" in v && typeof v.start === "string" && typeof v.end === "string";
const dateValue = (s: string) => {
  if (s === "") return true;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(s + "T00:00:00Z");
  return Number.isFinite(d.getTime()) && d.toISOString().slice(0, 10) === s;
};
const plainDisplay = (v: CellValue) => v === null ? "" : typeof v === "boolean" ? (v ? "예" : "아니오") : Array.isArray(v) ? v.join(", ") : typeof v === "object" ? "" : String(v);
const referenceDisplay = (v: CellValue, references?: readonly ReferenceOption[]) =>
  isReference(v) ? [...v.ids.map(id => references?.find(r => r.id === id)?.label ?? id), v.note].filter(Boolean).join("\n") : "";
const reference = (id: string, label: string): ColumnType => ({
  id, label, version: 1, editor: "reference", empty: () => ({ ids: [], note: "" }),
  valid: v => isReference(v) && new Set(v.ids).size === v.ids.length && v.ids.every(id => id.trim().length > 0),
  display: referenceDisplay,
});
const basic = (id: string, label: string, editor: ColumnType["editor"], empty: ColumnType["empty"], valid: ColumnType["valid"], display = plainDisplay): ColumnType =>
  ({ id, label, version: 1, editor, empty, valid, display });
export const columnTypes: readonly ColumnType[] = [
  basic("text", "텍스트", "text", () => "", stringValue),
  basic("number", "숫자", "number", () => null, numberValue),
  basic("date", "날짜", "date", () => "", v => typeof v === "string" && dateValue(v)),
  basic("range", "기간", "range", () => ({ start: "", end: "" }), v => isRange(v) && dateValue(v.start) && dateValue(v.end) && (!v.start || !v.end || v.start <= v.end), v => isRange(v) ? [v.start,v.end].filter(Boolean).join(" ~ ") : ""),
  basic("checkbox", "체크박스", "checkbox", () => null, v => v === null || typeof v === "boolean"),
  basic("select", "선택형", "select", () => [], (v,o) => strings(v) && new Set(v).size === v.length && (o.multiple || v.length <= 1) && v.every(x => !!x.trim() && (o.allowCustom || (o.choices ?? []).includes(x)))),
  basic("month", "월", "number", () => null, v => v === null || typeof v === "number" && Number.isInteger(v) && v >= 1 && v <= 12),
  basic("week", "주차", "number", () => null, v => v === null || typeof v === "number" && Number.isInteger(v) && v >= 1 && v <= 53),
  basic("hours", "시수·차시", "number", () => null, v => v === null || typeof v === "number" && Number.isFinite(v) && v >= 0),
  reference("standards", "성취기준"), reference("assessment", "평가계획 연계"), reference("calendar", "학사일정"),
];
export function createColumnRegistry(types: readonly ColumnType[] = columnTypes) {
  const map = new Map<string, ColumnType>();
  for (const type of types) {
    if (map.has(type.id)) throw new Error("중복 열 유형: " + type.id);
    map.set(type.id, type);
  }
  return map as ReadonlyMap<string, ColumnType>;
}
export const defaultColumnRegistry = createColumnRegistry();
export function emptyTable(): DynamicTable {
  return {version: 1, columns: [], retiredColumns: [], rows: [], retiredRows: []};
}
export function addColumn(table: DynamicTable, column: TableColumn): DynamicTable {
  if ([...table.columns,...table.retiredColumns].some(c => c.id === column.id)) throw new Error("중복 열 ID");
  return {...table, columns: [...table.columns,column]};
}
export function updateColumn(table: DynamicTable, id: string, patch: Partial<Pick<TableColumn,"name"|"width"|"options">>): DynamicTable {
  return {...table, columns: table.columns.map(c => c.id === id ? {...c,...patch} : c)};
}
// Changing type with existing values is deliberately refused instead of coercing or losing content.
export function changeColumnType(table: DynamicTable, id: string, type: ColumnType): DynamicTable {
  const col = table.columns.find(c => c.id === id);
  if (!col || col.type === type.id && col.typeVersion === type.version) return table;
  if (table.educationLinks?.links.some(l=>l.column_id===id)) throw new Error("교육 의무 연결이 있는 열은 유형을 변경할 수 없습니다. 연결을 먼저 해제하세요.");
  if ([...table.rows,...table.retiredRows].some(r => Object.hasOwn(r.cells,id))) throw new Error("입력한 값이 있는 열은 유형을 변경할 수 없습니다. 새 열을 추가하세요.");
  return {...table, columns: table.columns.map(c => c.id === id ? {...c,type:type.id,typeVersion:type.version,options:{}} : c)};
}
export function moveItem<T>(items: readonly T[], from: number, to: number): T[] {
  if (from < 0 || to < 0 || from >= items.length || to >= items.length) return [...items];
  const next = [...items]; const [item] = next.splice(from,1); next.splice(to,0,item); return next;
}
export function archiveColumn(table: DynamicTable, id: string): DynamicTable {
  const col = table.columns.find(c => c.id === id);
  return col ? {...table,columns:table.columns.filter(c => c.id !== id),retiredColumns:[...table.retiredColumns,col]} : table;
}
export function restoreColumn(table: DynamicTable, id: string): DynamicTable {
  const col = table.retiredColumns.find(c => c.id === id);
  return col ? {...table,columns:[...table.columns,col],retiredColumns:table.retiredColumns.filter(c => c.id !== id)} : table;
}
export function addRow(table: DynamicTable, id: string): DynamicTable {
  if ([...table.rows,...table.retiredRows].some(r=>r.id===id)) throw new Error("중복 행 ID");
  return {...table,rows:[...table.rows,{id,cells:{}}]};
}
export function archiveRow(table: DynamicTable, id: string): DynamicTable {
  const row = table.rows.find(r => r.id===id);
  return row ? {...table,rows:table.rows.filter(r=>r.id!==id),retiredRows:[...table.retiredRows,row]} : table;
}
export function restoreRow(table: DynamicTable,id:string): DynamicTable {
  const row=table.retiredRows.find(r=>r.id===id);
  return row?{...table,rows:[...table.rows,row],retiredRows:table.retiredRows.filter(r=>r.id!==id)}:table;
}
export function writeCell(table: DynamicTable,rowId:string,colId:string,value:CellValue,registry=defaultColumnRegistry):DynamicTable {
  const col=table.columns.find(c=>c.id===colId),type=col&&registry.get(col.type);
  if (!col || !type || col.typeVersion!==type.version || !table.rows.some(r=>r.id===rowId)) throw new Error("행 또는 열 유형을 확인하세요.");
  if (!type.valid(value,col.options)) throw new Error(col.name+" 입력값을 확인하세요.");
  return {...table,rows:table.rows.map(r=>r.id===rowId?{...r,cells:{...r.cells,[colId]:value}}:r)};
}
export function cellText(column:TableColumn,value:CellValue|undefined,references?:readonly ReferenceOption[],registry=defaultColumnRegistry):string {
  if(value===undefined)return "";
  const type=registry.get(column.type);
  return type?.version===column.typeVersion?type.display(value,references):JSON.stringify(value);
}
export function tableIssues(table:DynamicTable, registry=defaultColumnRegistry):string[] {
  const issues:string[]=[];
  for(const col of table.columns){
    const type=registry.get(col.type);
    if(!col.name.trim()||!Number.isFinite(col.width)||col.width<60||col.width>600)issues.push("열 이름·너비 확인: "+col.id);
    if(!type||type.version!==col.typeVersion){issues.push("지원되지 않는 열 유형: "+col.type);continue;}
    for(const row of table.rows){
      const v=row.cells[col.id];
      if(v!==undefined&&!type.valid(v,col.options))issues.push(col.name+": 입력값 확인");
      if(col.options.required&&(v===undefined||v===null||v===""||Array.isArray(v)&&v.length===0||isReference(v)&&v.ids.length===0||isRange(v)&&(!v.start||!v.end)))issues.push(col.name+": 필수 입력");
    }
  }
  return issues;
}

/** Calculate derived columns once per changed row, for single edits and bulk operations alike. */
export type CalculatedColumns = Record<string, (row: TableRow) => CellValue>;
export function calculateColumns(table: DynamicTable, rules?: CalculatedColumns): DynamicTable {
  if (!rules) return table;
  const columns = Object.entries(rules);
  const rows = table.rows.map(row => {
    const values = columns.map(([id, calculate]) => [id, calculate(row)] as const);
    if (values.every(([id, value]) => row.cells[id] === value)) return row;
    return { ...row, cells: { ...row.cells, ...Object.fromEntries(values) } };
  });
  return { ...table, rows };
}

export function fixedSheet(
  columns: readonly (Pick<TableColumn,"id"|"name"> & Partial<Omit<TableColumn,"id"|"name">>)[],
  rows: TableRow[],
  rules?: CalculatedColumns,
): DynamicTable {
  if (new Set(columns.map(c => c.id)).size !== columns.length ||
      new Set(rows.map(r => r.id)).size !== rows.length) throw Error("표의 식별자가 중복되었습니다.");
  return calculateColumns({
    ...emptyTable(), rows,
    columns: columns.map(column => ({ width: 140, type: "text", typeVersion: 1, options: {}, ...column })),
  }, rules);
}
