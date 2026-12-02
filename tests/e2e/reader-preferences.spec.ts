import {test,expect} from "@playwright/test";
import {operationsPreviewContext} from "../../src/app/recovery-preview/operations-fixture";

test("reader preferences persist independently, while dated links retain their explicit mode",async({page})=>{
  const c=operationsPreviewContext();
  const prefix=`eduplan:reader:${c.workspace.id}:${c.userId}:`;
  await page.setViewportSize({width:1440,height:900});
  await page.goto("/recovery-preview/operations");
  const tab=(name:string)=>page.getByRole("button",{name,exact:true}).click();
  await tab("공개 주간계획");
  const work=page.getByRole("group",{name:"보기 전환",exact:true});
  await work.getByRole("button",{name:"월중계획",exact:true}).click();
  await expect(work.getByRole("button",{name:"월중계획",exact:true})).toHaveAttribute("aria-pressed","true");
  await tab("공개 학사일정");
  const calendar=page.getByRole("group",{name:"보기 전환",exact:true});
  await calendar.getByRole("button",{name:"주간",exact:true}).click();
  await tab("공개 주간계획");
  await expect(work.getByRole("button",{name:"월중계획",exact:true})).toHaveAttribute("aria-pressed","true");
  await tab("시간표 조회");
  const sheet=page.locator(".official-timetable");
  await sheet.getByRole("button",{name:"학급별",exact:true}).click();
  await sheet.getByRole("button",{name:"기본",exact:true}).click();
  await tab("오늘");
  await tab("시간표 조회");
  await expect(sheet.getByRole("button",{name:"학급별",exact:true})).toHaveAttribute("aria-pressed","true");
  // The preview passes an explicit date, which must override a saved basic view.
  await expect(sheet.getByRole("button",{name:"주간",exact:true})).toHaveAttribute("aria-pressed","true");
  expect(await page.evaluate(prefix=>Object.fromEntries(["work-period","calendar-period","timetable-audience","timetable-mode"].map(k=>[k,localStorage.getItem(prefix+k)])),prefix)).toEqual({"work-period":"month","calendar-period":"week","timetable-audience":"class","timetable-mode":"basic"});
  await page.reload();
  await tab("공개 주간계획");
  await expect(work.getByRole("button",{name:"월중계획",exact:true})).toHaveAttribute("aria-pressed","true");
});
