import {describe,it,expect} from "vitest";
import {reviewRulePair,reviewActivityGroup} from "../../src/lib/education-overlap";
import {activityGroups,educationEventDraftSchema,type EducationEventDraft} from "../../src/lib/education-event-links";
import {emptyEducationRequirements} from "../../src/lib/school-education-requirements";
import {newRule,newRequirement} from "../../src/lib/education-requirements-editor";
import {newAssignment} from "../../src/lib/education-operation-editor";
const id=()=>crypto.randomUUID();
function fixture(){
 const r1={...newRule(id),title:"장애이해"},r2={...newRule(id),title:"장애인권"};
 const catalog={...emptyEducationRequirements(2026),requirements:[{...newRequirement(id),name:"장애교육",rules:[r1,r2]}]};
 const assignments=[newAssignment(r1,id),newAssignment(r2,id)],event=id();
 const draft:EducationEventDraft={operation_version:1,links:assignments.map(a=>({assignment_id:a.id,event_id:event,event_version:1,date:"2026-04-20",amount:1,unit:"lesson",note:""})),activities:[{event_id:event,event_version:1,date:"2026-04-20",planned_minutes:45}]};
 return {catalog,r1,r2,assignments,draft};
}
describe("integrated operation and activity duration",()=>{
 it("records duration once, not as a sum of criterion amounts",()=>{
  const {catalog,assignments,draft}=fixture();const groups=activityGroups(educationEventDraftSchema.parse(draft),catalog,assignments);
  expect(groups).toHaveLength(1);expect(groups[0].plannedMinutes).toBe(45);expect(groups[0].links).toHaveLength(2);expect(groups[0].pairs[0].state).toBe("review");
  expect(educationEventDraftSchema.safeParse({...draft,activities:[...draft.activities!,...draft.activities!]}).success).toBe(false);
  expect(educationEventDraftSchema.safeParse({...draft,links:[]}).success).toBe(false);
 });
 it("requires direct documented permission, and blocks conflicting or additional requirements",()=>{
  const {catalog,r1,r2}=fixture();expect(reviewRulePair(catalog,r1.id,r2.id).state).toBe("review");
  catalog.relations.push({id:id(),from_rule_id:r1.id,to_rule_id:r2.id,kind:"joint_operation",recognition:"allowed",evidence:"확인 근거"});
  expect(reviewRulePair(catalog,r2.id,r1.id).state).toBe("eligible");
  catalog.relations.push({id:id(),from_rule_id:r1.id,to_rule_id:r2.id,kind:"additional_to",recognition:"unconfirmed",evidence:""});
  expect(reviewRulePair(catalog,r1.id,r2.id).state).toBe("blocked");
 });
 it("does not infer transitive recognition or same-rule duplicate credit",()=>{
  const {catalog,r1,r2,assignments}=fixture(),r3=newRule(id);
  catalog.relations.push({id:id(),from_rule_id:r1.id,to_rule_id:r2.id,kind:"joint_operation",recognition:"allowed",evidence:"근거"},{id:id(),from_rule_id:r2.id,to_rule_id:r3.id,kind:"joint_operation",recognition:"allowed",evidence:"근거"});
  expect(reviewRulePair(catalog,r1.id,r3.id).state).toBe("review");expect(reviewRulePair(catalog,r1.id,r1.id).state).toBe("review");
  expect(reviewActivityGroup(catalog,assignments,[assignments[0].id,assignments[0].id])).toEqual([]);
 });
});
