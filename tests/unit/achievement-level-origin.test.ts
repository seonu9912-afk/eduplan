import {expect,it} from "vitest";
import {levelOriginStatus,achievementLevelOriginSchema} from "../../src/lib/achievement-level-origin";
it("preserves the extracted origin while distinguishing edited text or link",()=>{
 const id="123e4567-e89b-42d3-a456-426614174000";
 const origin=achievementLevelOriginSchema.parse({kind:"extracted",source_sha256:"a".repeat(64),title:"자료",code:"[9국01-01]",standard_id:id,pdf_pages:[3],page_offset:1,original_label:"A",original_description:"원문"});
 const row={label:"A",description:"원문",standard_id:id,origin};
 expect(levelOriginStatus(row)).toBe("extracted");
 expect(levelOriginStatus({...row,description:"재구성"})).toBe("adapted");
 expect(levelOriginStatus({...row,standard_id:null})).toBe("adapted");
 expect(levelOriginStatus({...row,origin:undefined})).toBe("unrecorded");
 expect(levelOriginStatus({...row,origin:{kind:"teacher"}})).toBe("teacher");
});
