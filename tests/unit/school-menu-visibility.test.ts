import { describe,it,expect } from "vitest";
import { hiddenSchoolMenus,schoolMenuVisible,optionalSchoolMenus } from "../../src/lib/school-menu-visibility";

describe("school menu visibility",()=>{
  it("defaults to all visible for existing schools",()=>{
    expect(hiddenSchoolMenus(undefined)).toEqual([]);
    expect(optionalSchoolMenus.every(item=>schoolMenuVisible(undefined,item.id))).toBe(true);
  });
  it("hides selected optional menus, never essential or unknown routes",()=>{
    const input=["calendar","calendar","settings","teachers","notifications","home","lesson-operations",null];
    expect(hiddenSchoolMenus(input)).toEqual(["calendar","lesson-operations"]);
    expect(schoolMenuVisible(input,"calendar")).toBe(false);
    expect(schoolMenuVisible(input,"lesson-operations")).toBe(false);
    for(const id of ["home","teachers","settings","notifications","timetable","people"])expect(schoolMenuVisible(input,id)).toBe(true);
  });
  it("restores all menus when the hidden list is cleared",()=>{
    const selected=optionalSchoolMenus.map(item=>item.id);
    expect(selected.every(id=>!schoolMenuVisible(selected,id))).toBe(true);
    expect(selected.every(id=>schoolMenuVisible([],id))).toBe(true);
  });
});
