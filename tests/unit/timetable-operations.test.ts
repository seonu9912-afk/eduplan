import {describe,it,expect} from "vitest";
import {operationDayDiff,operationVersionAt,assertLinkedSwapChanges} from "../../src/lib/timetable-operations";
import {timetableDocumentSchema} from "../../src/lib/timetable-bridge";
const row={date:"2027-03-03",scope:"class" as const,scopeId:"c",period:2,id:"a",action:"cancel"};
const base=timetableDocumentSchema.parse({year:2027,status:"draft",classes:[],subjects:[],teachers:[],groups:[],rooms:[],weekly:[],dayRules:[],overrides:[row]});
describe("date-only operations",()=>{
 it("selects the effective publication rather than the latest draft",()=>expect(operationVersionAt([{id:"a",starts_on:"2027-03-01",document:{}},{id:"b",starts_on:"2027-04-01",document:{}}],"2027-03-03")?.id).toBe("a"));
 it("represents restoring a date as an empty override list",()=>expect(operationDayDiff(base,{...base,overrides:[]})).toEqual([{date:row.date,overrides:[]}]));
 it("ignores unrelated recurring timetable changes",()=>expect(operationDayDiff(base,{...base,status:"confirmed"})).toEqual([]));
});

it("requires both linked swap ends for creation or restoration",()=>{
 const pair=[{...row,id:"first",action:"replace",swapId:"pair",subjectId:"s",teacherId:"a"},{...row,id:"second",date:"2027-03-04",period:3,action:"replace",swapId:"pair",subjectId:"t",teacherId:"b"}];
 const clean={...base,overrides:[]},linked={...base,overrides:pair};
 expect(()=>assertLinkedSwapChanges(clean,linked)).not.toThrow();
 expect(()=>assertLinkedSwapChanges(linked,clean)).not.toThrow();
 expect(()=>assertLinkedSwapChanges(clean,{...base,overrides:[pair[0]]})).toThrow("두 교시");
 expect(()=>assertLinkedSwapChanges(linked,{...base,overrides:[pair[1]]})).toThrow("함께 해제");
 expect(()=>assertLinkedSwapChanges(base,linked)).toThrow("기존 변경을 먼저 해제");
 expect(()=>assertLinkedSwapChanges(linked,{...base,overrides:[{...pair[0],teacherId:"other"},pair[1]]})).toThrow("함께 해제");
});
