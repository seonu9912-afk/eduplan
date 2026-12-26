import { expect, it } from "vitest";
import { calculateColumns, fixedSheet, type CalculatedColumns } from "../../src/lib/dynamic-table";
import { clearRectangle, pasteRectangle } from "../../src/lib/dynamic-table-clipboard";

it("protects derived hours during bulk edits and keeps the previous snapshot intact", () => {
  const rules: CalculatedColumns = { total: row => Number(row.cells.hours ?? 0) * 2 };
  const source = fixedSheet(["hours", "total"].map(id => ({ id, name: id, type: "hours" })),
    [{ id: "a", cells: { hours: 3 } }], rules);
  const next = calculateColumns(pasteRectangle(source, { row: 0, column: 0 },
    [["2", "900"], ["0", "90"]], { allowRows: true, newId: () => "b" }), rules);
  expect(next.rows.map(row => row.cells.total)).toEqual([4, 0]);
  const cleared = clearRectangle(next, { top: 0, bottom: 1, left: 1, right: 1 });
  expect(calculateColumns(cleared, rules).rows).toEqual(next.rows);
  expect(source.rows[0].cells.total).toBe(6);
  expect(() => fixedSheet([], [source.rows[0], source.rows[0]])).toThrow();
});
