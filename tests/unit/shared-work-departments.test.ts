import { describe, expect, it } from "vitest";
import { canChangeWork, defaultWorkDepartment, workDepartmentOptions, type WorkEntry } from "../../src/lib/shared-work";
import type { TeacherDirectory } from "../../src/lib/staffing";
const teacher=(user_id:string,department:string,is_department_head=false,active=true):TeacherDirectory=>({id:user_id,display_name:user_id,user_id,department,is_department_head,active,duties:"",subject_ids:[],primary_subject_id:null,homeroom_class_id:null});
const directory=[teacher("head","교무부",true),teacher("member","교무부"),teacher("other","교육과정부",true),teacher("inactive","교무부",true,false)];
const entry:WorkEntry={item:{id:"event",date:"2026-11-30",department:"교무부",kind:"업무",text:"회의"},owner:"member",version:1,deleted:false};
describe("work plan department integration",()=>{
 it("prefills the actual assigned department, not an unrelated filter",()=>{
  expect(defaultWorkDepartment("member",directory)).toBe("교무부");
  expect(defaultWorkDepartment("unlinked",directory)).toBe("");
  expect(defaultWorkDepartment("inactive",directory)).toBe("");
  expect(workDepartmentOptions(["행정실"],directory)).toEqual(["교무부","교육과정부","행정실"]);
 });
 it("authorizes owners, administrators and current department heads only",()=>{
  expect(canChangeWork("member","viewer",entry,directory)).toBe(true);
  expect(canChangeWork("head","viewer",entry,directory)).toBe(true);
  expect(canChangeWork("admin","admin",entry,directory)).toBe(true);
  expect(canChangeWork("other","viewer",entry,directory)).toBe(false);
  expect(canChangeWork("inactive","viewer",entry,directory)).toBe(false);
  expect(canChangeWork("head","viewer",{...entry,deleted:true},directory)).toBe(false);
 });
});
