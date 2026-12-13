import {describe,it,expect} from "vitest";
import {desktopOnlyWorkspace,mobileWorkspaceMenuVisible} from "../../src/lib/mobile-workspace";
describe("mobile workspace scope",()=>{
 it("hides only desktop planning menus and settings",()=>{
  for(const id of ["curriculum","calendar","timetable","teaching"]){
   expect(mobileWorkspaceMenuVisible(id,true)).toBe(false);
   expect(mobileWorkspaceMenuVisible(id,false)).toBe(true);
  }
  expect(mobileWorkspaceMenuVisible("settings")).toBe(false);
  for(const id of ["home","plans","tasks","notifications"])expect(mobileWorkspaceMenuVisible(id,false)).toBe(true);
  for(const id of ["teachers","lesson-operations"]){expect(mobileWorkspaceMenuVisible(id,true)).toBe(false);expect(mobileWorkspaceMenuVisible(id,false)).toBe(false);}
 });
 it("keeps readers and daily work accessible on small screens",()=>{
  for(const id of ["curriculum","calendar","timetable"])expect(desktopOnlyWorkspace(id,true)).toBe(true);
  expect(desktopOnlyWorkspace("teaching",true,false)).toBe(false);
  expect(desktopOnlyWorkspace("teaching",true,true)).toBe(true);
  expect(desktopOnlyWorkspace("plans",true)).toBe(false);
  expect(desktopOnlyWorkspace("lesson-operations",true)).toBe(true);
  expect(desktopOnlyWorkspace("teachers",false)).toBe(true);
 });
});
