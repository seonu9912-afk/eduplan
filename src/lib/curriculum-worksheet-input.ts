import {
  getCell, withFinalHours, withPairedHours, withScenarioHours, withWeeklyHours,
  type CurriculumDocument,
} from "./curriculum-design";
import type { WorksheetColumn, WorksheetRowModel } from "./curriculum-engine";

type WorksheetEdit = {
  subjectId: string;
  column: WorksheetColumn;
  value: number;
};

export function parseWorksheetPaste(
  text: string,
  rowIndex: number,
  columnIndex: number,
  rows: readonly WorksheetRowModel[],
  columns: readonly WorksheetColumn[],
): WorksheetEdit[] | null {
  const lines = text.replace(/\r\n?/g, "\n").replace(/\n+$/, "").split("\n");
  if (rowIndex < 0 || columnIndex < 0 || lines.length > rows.length - rowIndex) return null;
  const edits: WorksheetEdit[] = [];
  let width: number | undefined;
  for (const [i, line] of lines.entries()) {
    const row = rows[rowIndex + i];
    const fields = line.split("\t");
    width ??= fields.length;
    if (fields.length !== width || width > columns.length - columnIndex) return null;
    for (const [j, field] of fields.entries()) {
      const column = columns[columnIndex + j];
      if (row.values[columnIndex + j] == null) return null;
      const raw = field.trim();
      // An empty Excel cell intentionally clears its target. A misplaced comma must not
      // turn a decimal or malformed number into a different number of hours.
      if (raw.includes(",") && !/^[+-]?\d{1,3}(,\d{3})+(\.\d+)?$/.test(raw)) return null;
      const value = Number(raw.replace(/,/g, ""));
      if ((column.field === "weekly" || column.field === "freeWeekly") && value > 100) return null;
      edits.push({ subjectId: row.subject.id, column, value });
    }
  }
  return edits;
}

/** Only one cohort is editable. Evaluate linked cells in worksheet order and
 * submit a single history entry only if the entire range is accepted. */
export function applyWorksheetEdits(
  doc: CurriculumDocument,
  planId: string,
  mode: "scenario" | "paired" | "direct",
  edits: readonly WorksheetEdit[],
): CurriculumDocument | null {
  let next = doc;
  for (const { subjectId, column, value } of edits) {
    const { grade, semester, field } = column;
    if (column.plan?.id !== planId || field === "year" || !Number.isFinite(value) ||
        value > 2000 || value < (field === "freeAdjustment" ? -2000 : 0)) return null;
    const cell = getCell(next, subjectId, grade, semester);
    if (!cell) return null;
    if (mode === "scenario") {
      next = withScenarioHours(next, subjectId, grade, semester, field, value);
      // A rejected scenario may return the original document or a copy with the
      // original cell (for example, when its adjustment list is already full).
      if (getCell(next, subjectId, grade, semester) === cell) return null;
    } else {
      if (field !== "weekly" && field !== "total") return null;
      if (mode === "paired") {
        next = withPairedHours(next, subjectId, grade, semester, field, value);
      } else {
        const update = field === "weekly" ? withWeeklyHours : withFinalHours;
        next = update(next, subjectId, grade, semester, value);
      }
    }
  }
  return next;
}
