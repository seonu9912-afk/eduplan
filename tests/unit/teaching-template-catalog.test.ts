import {describe,it,expect} from "vitest";
import {applyTable,duplicateTemplate,emptyCatalog,newTemplate,scopeSummary,templateCatalogSchema,templateTable} from "../../src/lib/teaching-template-catalog";
const a="f44a1bee-b1e3-42b5-8fbf-e717f5ae1591",b="4fd77c20-97ea-4f07-9cc0-36e7a63f2729";
describe("동적 학교 양식 목록",()=>{
 it("기본 양식과 복제본을 각각 저장한다",()=>{const t=newTemplate(a),copy=duplicateTemplate(t,b);expect(copy.id).toBe(b);expect(copy.columns).toEqual(t.columns);expect(templateCatalogSchema.safeParse({...emptyCatalog(),templates:[t,copy]}).success).toBe(true);});
 it("중복 양식·열을 거절한다",()=>{const t=newTemplate(a);expect(templateCatalogSchema.safeParse({...emptyCatalog(),templates:[t,t]}).success).toBe(false);expect(templateCatalogSchema.safeParse({...emptyCatalog(),templates:[{...t,retiredColumns:[t.columns[0]]}]}).success).toBe(false);});
 it("미지원 유형과 빈 제목을 거절한다",()=>{const t=newTemplate(a);expect(templateCatalogSchema.safeParse({...emptyCatalog(),templates:[{...t,name:"  "}]}).success).toBe(false);expect(templateCatalogSchema.safeParse({...emptyCatalog(),templates:[{...t,columns:[{...t.columns[0],type:"missing"}]}]}).success).toBe(false);});
 it("입력 미리보기 내용은 양식에 저장하지 않는다",()=>{const t=newTemplate(a),grid=templateTable(t);grid.rows[0].cells[t.columns[0].id]=3;expect(applyTable(t,grid)).toEqual(t);});
 it("적용 범위를 선택하지 않으면 전체라고 표시한다",()=>{const t=newTemplate(a);expect(scopeSummary(t)).toBe("전체 학기 · 전체 학년 · 전체 교과");});
});
