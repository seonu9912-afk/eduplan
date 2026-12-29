import { describe, expect, it } from "vitest";
import { defaultTeachingHeader, headerLayoutSchema, headerValuesSchema, visibleTeachingHeader } from "../../src/lib/teaching-document-metadata";
const id = "15000000-0000-4000-8000-000000000099";
const canonical = {school:"가상중학교", grade:"1학년", subject:"국어", hours:"51", teachers:"가상 교사 A"};

describe("display-only teaching document metadata", () => {
  it("retains canonical fallbacks and separates visible names and grade from the underlying school scope", () => {
    const values = headerValuesSchema.parse({grade:"2학년 협력 수업", subject:"읽기와 쓰기", teachers:"가상 교사 A, 가상 교사 B", hours:""});
    expect(visibleTeachingHeader(defaultTeachingHeader(), values, canonical).map(field => field.value))
      .toEqual(["가상중학교","2학년 협력 수업","읽기와 쓰기","","가상 교사 A, 가상 교사 B"]);
    expect(canonical).toMatchObject({grade:"1학년", subject:"국어", hours:"51", teachers:"가상 교사 A"});
  });
  it("keeps values attached to IDs across renamed and reordered fields", () => {
    const layout = headerLayoutSchema.parse([{id, label:"운영 주제", width:165}, {id:"grade", label:"대상 학년", width:84}]);
    expect(visibleTeachingHeader(layout,{[id]:"개별 글쓰기",grade:"3학년",teachers:"보존할 값"},canonical))
      .toEqual([{...layout[0],value:"개별 글쓰기"},{...layout[1],value:"3학년"}]);
    expect(visibleTeachingHeader(defaultTeachingHeader(),{[id]:"개별 글쓰기",teachers:"보존할 값"},canonical).at(-1)?.value).toBe("보존할 값");
  });
  it("rejects duplicate fields, fabricated school names and non-numeric hours", () => {
    const defaultLayout = defaultTeachingHeader();
    expect(headerLayoutSchema.safeParse([...defaultLayout,defaultLayout[0]]).success).toBe(false);
    expect(headerValuesSchema.safeParse({school:"다른 학교"}).success).toBe(false);
    expect(headerValuesSchema.safeParse({hours:"-1"}).success).toBe(false);
    expect(headerValuesSchema.safeParse({hours:"10000.1"}).success).toBe(false);
    expect(headerValuesSchema.safeParse({hours:"0"}).success).toBe(true);
  });
});
