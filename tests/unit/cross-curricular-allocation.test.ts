import {it,expect} from "vitest";
import {allocationChecks,crossCurricularAllocationsSchema} from "../../src/lib/cross-curricular-allocation";
const id="123e4567-e89b-42d3-a456-426614174000";
const row={topic_id:id,topic_name:"안전",hours:2,note:"수업 내 활동"};
const settings={schema_version:1 as const,counting_note:"",topics:[{id,name:"안전",active:true,source_note:"",targets:[{grade:2,minimum_hours:5}]}]};
it("retains distinct planned and topic hours, unknown and invalid references",()=>{
 expect(allocationChecks([row],settings,2,3,true).checks[0].gradeTarget).toBe(5);
 expect(allocationChecks([row],settings,2,1,true).checks[0].problems).toContain("주차의 계획 차시 초과");
 expect(allocationChecks([{...row,hours:null}],settings,2,null,true).checks[0].problems).toContain("편성 차시 미입력");
 expect(allocationChecks([row],null,2,3,false).checks[0].problems).toEqual(["현재 학년도 주제 확인 필요","수업 주차 확인 필요"]);
 expect(crossCurricularAllocationsSchema.safeParse([row,row]).success).toBe(false);
 expect(crossCurricularAllocationsSchema.safeParse([{...row,hours:-1}]).success).toBe(false);
});
