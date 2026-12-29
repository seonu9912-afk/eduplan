import {describe,it,expect} from "vitest";
import {dynamicDraftPayloadSchema,personalDraft} from "../../src/lib/dynamic-teaching-draft";
const id="f44a1bee-b1e3-42b5-8fbf-e717f5ae1591";
describe("동적 작성본",()=>{
 it("개인 양식의 빈 초안을 저장할 수 있다",()=>{expect(dynamicDraftPayloadSchema.safeParse(personalDraft(()=>id)).success).toBe(true);});
 it("알 수 없는 열과 잘못된 값은 거절한다",()=>{const d=personalDraft(()=>id);d.table.rows[0].cells.missing="text";expect(dynamicDraftPayloadSchema.safeParse(d).success).toBe(false);delete d.table.rows[0].cells.missing;d.table.rows[0].cells["base:month"]=13;expect(dynamicDraftPayloadSchema.safeParse(d).success).toBe(false);});
});
