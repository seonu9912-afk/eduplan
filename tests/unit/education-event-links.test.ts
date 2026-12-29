import {describe,it,expect} from "vitest";
import {educationEventDraftSchema,validateEventLink,eventLinkStatus,type EducationEvent,type EducationEventLink} from "../../src/lib/education-event-links";
import {newRule} from "../../src/lib/education-requirements-editor";
import {newAssignment} from "../../src/lib/education-operation-editor";
const id=()=>crypto.randomUUID();
function fixture(){
 const event:EducationEvent={id:id(),title:"인식 개선 교육",version:1,start_date:"2026-10-01",end_date:"2026-10-02",target_grades:[2],target_class_ids:[],event_type:"행사",activity_area:"창체"};
 const assignment={...newAssignment(newRule(id),id),grade:2,planned_metric:{kind:"quantity" as const,unit:"occurrence" as const,amount:1,comparison:"exact" as const}};
 const link:EducationEventLink={assignment_id:assignment.id,event_id:event.id,event_version:1,date:"2026-10-01",amount:1,unit:"occurrence",note:""};
 return {event,assignment,link};
}
describe("education calendar connections",()=>{
 it("validates existing event, date, audience and unit",()=>{
  const {event,assignment,link}=fixture();expect(validateEventLink(link,assignment,event)).toEqual(link);
  expect(()=>validateEventLink({...link,date:"2026-09-30"},assignment,event)).toThrow();
  expect(()=>validateEventLink({...link,unit:"lesson"},assignment,event)).toThrow();
  expect(()=>validateEventLink(link,{...assignment,grade:1},event)).toThrow();
 });
 it("rejects duplicate assignment-event-date links",()=>{
  const {link}=fixture();expect(educationEventDraftSchema.safeParse({operation_version:1,links:[link,link]}).success).toBe(false);
 });
 it("flags revised or removed events and operation versions without granting automatic credit",()=>{
  const {event,link,assignment}=fixture();const snapshot={version:1,draft:{operation_version:1,links:[link]},events:[{...event,version:2}]};
  expect(eventLinkStatus(snapshot,2,assignment.id)).toMatchObject({stale:true,changed:1});
  expect(eventLinkStatus({...snapshot,events:[]},1,assignment.id).changed).toBe(1);
 });
});
