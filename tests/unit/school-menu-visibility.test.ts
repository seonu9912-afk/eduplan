import { describe,it,expect } from "vitest";
import { hiddenSchoolMenus,schoolMenuVisible,optionalSchoolMenus,homeModuleVisibility,homeAgendaEntryVisible } from "../../src/lib/school-menu-visibility";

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

describe("home module visibility",()=>{
  it("preserves existing home layout by default",()=>{
    expect(homeModuleVisibility(undefined)).toEqual({lessons:true,calendar:true,plans:true,agenda:true,tasks:true});
  });
  it("keeps either source independently and excludes only matching agenda entries",()=>{
    const calendar=homeModuleVisibility(["plans"]);
    expect(calendar.agenda).toBe(true);
    expect(["event","break","work"].map(t=>homeAgendaEntryVisible(t as "event"|"break"|"work",calendar))).toEqual([true,true,false]);
    const plans=homeModuleVisibility(["calendar"]);
    expect(plans.agenda).toBe(true);
    expect(["event","break","work"].map(t=>homeAgendaEntryVisible(t as "event"|"break"|"work",plans))).toEqual([false,false,true]);
  });
  it("hides the agenda only when both sources are hidden and handles lessons and tasks independently",()=>{
    expect(homeModuleVisibility(["calendar","plans","tasks","timetable"])).toEqual({lessons:false,calendar:false,plans:false,agenda:false,tasks:false});
    expect(homeModuleVisibility(["lesson-operations","teaching","curriculum"])).toEqual(homeModuleVisibility([]));
  });
});

it("preserves essential navigation and correct home sources in all 128 school menu combinations",()=>{
  const ids=optionalSchoolMenus.map(item=>item.id);
  for(let mask=0;mask<2**ids.length;mask++){
    const hidden=ids.filter((_,index)=>Boolean(mask&(1<<index)));
    const visible=(id:string)=>!hidden.some(item=>item===id);
    for(const id of ids)expect(schoolMenuVisible(hidden,id)).toBe(visible(id));
    for(const id of ["home","settings","teachers","notifications","people"])expect(schoolMenuVisible(hidden,id)).toBe(true);
    const v=homeModuleVisibility(hidden);
    expect(v).toEqual({lessons:visible("timetable"),calendar:visible("calendar"),plans:visible("plans"),agenda:visible("calendar")||visible("plans"),tasks:visible("tasks")});
    expect(homeAgendaEntryVisible("event",v)).toBe(visible("calendar"));
    expect(homeAgendaEntryVisible("break",v)).toBe(visible("calendar"));
    expect(homeAgendaEntryVisible("work",v)).toBe(visible("plans"));
  }
});
