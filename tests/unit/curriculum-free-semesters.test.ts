import {describe,it,expect} from "vitest";
import {getCell,freeSemesterKeys,withFreeSemesters,semesterScenarios,withScenarioHours,withPairedHours,type CurriculumDocument} from "../../src/lib/curriculum-design";
const id="00000000-0000-4000-8000-000000000001";
const initial:CurriculumDocument={format:"eduplan-curriculum-v2",cohortYear:2027,weeks:{"2028":{count:16,status:"confirmed"}},cells:[]};
const doc=withPairedHours(initial,id,2,2,"weekly",3);
const cell=(d:CurriculumDocument)=>getCell(d,id,2,2)!;
describe("cohort free semester scenarios",()=>{
  it("supports any configured grade and semester without changing existing hours",()=>{
    const a=withFreeSemesters(doc,["2:2"]);
    expect(freeSemesterKeys(a)).toEqual(["2:2"]);
    expect(semesterScenarios(a,cell(a)).adjusted).toBe(48);
    const b=withScenarioHours(a,id,2,2,"freeAdjustment",-16);
    expect(semesterScenarios(b,cell(b))).toEqual({normal:48,normalWeekly:3,adjusted:32,adjustedWeekly:2,adjustment:-16});
    expect(withFreeSemesters(b,[])).toBe(b);
    const c=withScenarioHours(b,id,2,2,"total",64);
    expect(semesterScenarios(c,cell(c)).normal).toBe(64);
    expect(semesterScenarios(c,cell(c)).adjusted).toBe(48);
    expect(freeSemesterKeys(JSON.parse(JSON.stringify(c)))).toEqual(["2:2"]);
  });
  it("infers legacy named adjustments and does not erase their notes",()=>{
    const a={...doc,cells:[{...cell(doc),adjustments:[{id:"old",kind:"자유학기",hours:-16,note:"원본"},{id:"other",kind:"일반",hours:2}]}]};
    expect(freeSemesterKeys(a)).toEqual(["2:2"]);
    const b=withScenarioHours(a,id,2,2,"freeAdjustment",-8);
    expect(cell(b).adjustments).toContainEqual(cell(a).adjustments[0]);
    expect(cell(b).adjustments).toContainEqual(cell(a).adjustments[1]);
    expect(semesterScenarios(b,cell(b)).normal).toBe(50);
    expect(semesterScenarios(b,cell(b)).adjusted).toBe(42);
  });
  it("rejects changes to unselected terms and negative totals",()=>{
    expect(withScenarioHours(doc,id,2,2,"freeAdjustment",-16)).toBe(doc);
    const a=withFreeSemesters(doc,["2:2"]);
    expect(withScenarioHours(a,id,2,2,"freeAdjustment",-49)).toBe(a);
  });
});
