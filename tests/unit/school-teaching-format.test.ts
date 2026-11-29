import { describe,it,expect } from "vitest";
import { defaultReportFormat } from "../../src/lib/teaching-format";
import { emptySchoolTeachingFormat,schoolTeachingFormatSchema,resolveTeachingFormat,authoringLessonColumns,authoringSectionEnabled } from "../../src/lib/school-teaching-format";
describe("school teaching format",()=>{
  it("keeps existing course format when school format is unconfigured or disabled",()=>{
    const own={...defaultReportFormat(),name:"교과별 양식"};
    expect(resolveTeachingFormat(null,own)).toBe(own);
    expect(resolveTeachingFormat(emptySchoolTeachingFormat(),own)).toBe(own);
    expect(resolveTeachingFormat(null,null)).toEqual(defaultReportFormat());
  });
  it("resolves common template without modifying the course original",()=>{
    const own={...defaultReportFormat(),name:"교과별 양식"};
    const common={...defaultReportFormat(),name:"학교 양식"};
    expect(resolveTeachingFormat({schema_version:1,format:common},own)).toBe(common);
    expect(own.name).toBe("교과별 양식");
  });
  it("rejects duplicate and entirely hidden columns or sections",()=>{
    const f=defaultReportFormat();
    expect(schoolTeachingFormatSchema.safeParse({schema_version:1,format:f}).success).toBe(true);
    expect(schoolTeachingFormatSchema.safeParse({schema_version:1,format:{...f,lesson_columns:f.lesson_columns.map(c=>({...c,key:"month"}))}}).success).toBe(false);
    expect(schoolTeachingFormatSchema.safeParse({schema_version:1,format:{...f,sections:f.sections.map(c=>({...c,enabled:false}))}}).success).toBe(false);
  });
});

it("keeps operational date, unit and standard fields while hiding optional authoring columns",()=>{
  const f=defaultReportFormat();
  f.lesson_columns=f.lesson_columns.map(c=>({...c,enabled:c.key==="method"}));
  expect(authoringLessonColumns(f).map(c=>c.key)).toEqual(["month","week","day","title","standards","method"]);
  expect(authoringLessonColumns(f,true)).toHaveLength(11);
  expect(authoringLessonColumns(null)).toHaveLength(10);
  expect(f.lesson_columns.find(c=>c.key==="content")?.enabled).toBe(false);
});
it("preserves custom non-date order and permits inspecting hidden narrative fields",()=>{
  const f=defaultReportFormat();
  f.lesson_columns=[...f.lesson_columns].reverse();
  expect(authoringLessonColumns(f).slice(3,5).map(c=>c.key)).toEqual(["note","alignment"]);
  f.sections=f.sections.map(s=>({...s,enabled:s.key!=="semester_levels"}));
  expect(authoringSectionEnabled(f,"semester_levels")).toBe(false);
  expect(authoringSectionEnabled(f,"semester_levels",true)).toBe(true);
  expect(authoringSectionEnabled(null,"semester_levels")).toBe(true);
});
