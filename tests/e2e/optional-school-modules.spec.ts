import { test, expect } from "@playwright/test";
import { operationsPreviewContext } from "../../src/app/recovery-preview/operations-fixture";
import { defaultAnnual } from "../../src/lib/academic";
import { optionalSchoolMenus, type OptionalSchoolMenu } from "../../src/lib/school-menu-visibility";

const scenarios:{name:string;enabled:OptionalSchoolMenu[]}[]=[
 {name:"all",enabled:optionalSchoolMenus.map(x=>x.id)},
 {name:"calendar and plans",enabled:["calendar","plans"]},
 {name:"calendar only",enabled:["calendar"]},
 {name:"plans only",enabled:["plans"]},
 {name:"timetable only",enabled:["timetable"]},
 {name:"teaching only",enabled:["teaching"]},
 {name:"tasks only",enabled:["tasks"]},
 {name:"all hidden",enabled:[]},
];
for(const width of [390,1440])for(const scenario of scenarios)test(`optional modules: ${scenario.name} at ${width}px`,async({page})=>{
 const c=operationsPreviewContext();
 const hidden=optionalSchoolMenus.map(x=>x.id).filter(id=>!scenario.enabled.includes(id));
 c.workspace={...c.workspace,hidden_menus:hidden};
 c.workspaces=[c.workspace];
 const doc=defaultAnnual(c.grades);
 doc.holidays={"2027-03-02":"검증용 학사 일정"};
 const scope={workspace_id:c.workspace.id,academic_year_id:c.year!.id,published_at:"2027-02-20T00:00:00Z",published_by:c.userId,starts_on:"2027-03-01",source_version:1,change_note:""};
 c.sharedWork=undefined;
 c.schoolPublications=[
  {...scope,id:"optional-calendar",domain:"calendar",payload:{document:doc,events:[],semesters:c.semesters,classes:c.classes}},
  {...scope,id:"optional-work",domain:"plans",payload:{business:[{id:"optional-work-row",date:"2027-03-02",department:"교무부",kind:"업무",text:"검증용 업무 일정"}],workSettings:{dutyEnabled:true}}},
 ];
 const errors:string[]=[];
 page.on("pageerror",error=>errors.push(error.message));
 await page.setViewportSize({width,height:900});
 await page.addInitScript(data=>localStorage.setItem("eduplan-operations-rehearsal-v1",data),JSON.stringify(c));
 await page.goto("/recovery-preview/operations");
 const home=page.locator(".personal-day");
 await expect(home).toBeVisible();
 const has=(id:OptionalSchoolMenu)=>scenario.enabled.includes(id);
 const count=async(selector:string,expected:boolean)=>expect(home.locator(selector)).toHaveCount(expected?1:0);
 await count(".home-lessons-widget",has("timetable"));
 await count(".home-weekly-agenda",has("calendar")||has("plans"));
 await count(".home-week-detail",has("calendar")||has("plans"));
 await count(".home-dashboard-side > .my-tasks",has("tasks"));
 await expect(home.locator(".school-public-widget")).toHaveCount(2);
 await expect(home.locator(".home-live-clock")).toBeVisible();
 await expect(home.locator(".home-shortcuts")).toBeVisible();
 if(has("calendar")||has("plans")){
  const detail=home.locator(".home-week-detail");
  await expect(detail.getByText("검증용 학사 일정",{exact:true})).toHaveCount(has("calendar")?1:0);
  await expect(detail.getByText("검증용 업무 일정",{exact:true})).toHaveCount(has("plans")?1:0);
  await expect(home.locator(".home-weekly-agenda .widget-link")).toContainText(has("plans")?"월중·주간계획":"학사일정");
 }else await expect(home.locator(".home-week-and-tasks")).toHaveAttribute("data-single","");
 if(!has("timetable"))await expect(home.locator(".home-today-grid")).toHaveClass(/home-today-grid-single/);
 await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
 expect(errors).toEqual([]);
});
