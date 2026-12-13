import { Readable } from "node:stream";
import ExcelJS from "exceljs";
import { expect, test } from "vitest";

// Exercise ExcelJS's streaming unzip path when updating the scoped dependency override.
test("the streaming reader preserves Korean text, sheet boundaries and hours", async () => {
  const source = new ExcelJS.Workbook();
  for (const name of ["1학기", "2학기"]) {
    source.addWorksheet(name).addRow([name, "국어", 68]);
  }
  const bytes = await source.xlsx.writeBuffer();
  const reader = new ExcelJS.stream.xlsx.WorkbookReader(Readable.from([bytes]), {});
  const rows = [];
  for await (const sheet of reader) {
    for await (const row of sheet) rows.push([row.getCell(1).value, row.getCell(2).value, row.getCell(3).value]);
  }
  expect(rows).toEqual([["1학기", "국어", 68], ["2학기", "국어", 68]]);
});
