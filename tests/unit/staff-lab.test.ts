import { expect, it } from "vitest";
import { cellText } from "../../src/lib/dynamic-table";
import { convert } from "../../src/lib/dynamic-table-clipboard";
import { assignmentTable, directory, example, registry, review } from "../../src/lib/lab/staff";

it("keeps assignments by row ID, including after rename, reorder and JSON restore", () => {
  const book = example();
  expect(review(book)).toEqual([]);
  const people = directory(book.staff);
  const col = assignmentTable(book.work,people).columns[2];
  expect(col.options.choices).toHaveLength(7);
  expect(people[2].label).not.toBe(people[6].label);
  const type = registry.get(col.type)!;
  const selected = convert(people[6].label,col,type,undefined,{references:{"lab-person":people}});
  expect(selected).toEqual({ids:["T007"],note:""});
  book.work.rows[0].cells.person = selected;
  book.staff.rows[6].cells.name = "새이름";
  book.staff.rows.reverse();
  const copy:typeof book = JSON.parse(JSON.stringify(book));
  expect(cellText(col,copy.work.rows[0].cells.person,directory(copy.staff),registry)).toContain("새이름");
});
it("flags leave, orphaned assignments and duplicate primary homerooms", () => {
  const book = example();
  book.staff.rows[0].cells.state=["휴직"];
  expect(review(book)).toHaveLength(2);
  book.staff.rows.shift();
  expect(review(book)).toHaveLength(2);
  book.rooms.rows.push({...book.rooms.rows[1],id:"another"});
  expect(review(book)).toHaveLength(3);
  book.rooms.rows[6].cells={...book.rooms.rows[6].cells,role:["공동담임"]};
  expect(review(book)).toHaveLength(2);
});
