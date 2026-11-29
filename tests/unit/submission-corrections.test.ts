import {it,expect} from "vitest";
import {correctionTargets,validCorrectionDraft} from "../../src/lib/submission-corrections";
import {emptyUnit} from "../../src/lib/teaching";
it("validates exact submitted identity and scope",()=>{const u={...emptyUnit(),title:"문학"};const r={target_id:u.id,field:"content",note:"구체화"};expect(validCorrectionDraft("lesson",[u],[r])).toBe(true);expect(validCorrectionDraft("lesson",[u],[r,r])).toBe(false);expect(validCorrectionDraft("lesson",[u],[{...r,field:"ratio"}])).toBe(false);expect(correctionTargets("lesson",[u,u])).toEqual([]);});
