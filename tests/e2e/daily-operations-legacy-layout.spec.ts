import { expect,test } from "@playwright/test";

test("mobile work panels collapse without losing the registered job",async({page})=>{
  await page.setViewportSize({width:360,height:680});
  await page.clock.setFixedTime(new Date("2027-03-01T10:00:00+09:00"));
  await page.goto("/recovery-preview/operations-legacy");
  await page.getByRole("button",{name:"일과 작업표",exact:true}).click();
  const controls=page.getByRole("group",{name:"작업 공간 보기"});
  const cases=page.getByRole("complementary",{name:"조정 업무"});
  await cases.getByRole("checkbox",{name:"김국어",exact:true}).check();
  await cases.getByRole("button",{name:"2교시 부재",exact:true}).click();
  await cases.getByRole("button",{name:"조정 업무 추가"}).click();
  await cases.getByRole("list",{name:"영향받는 수업"}).getByRole("button").first().click();
  const candidate=page.getByRole("complementary",{name:"교환·보결 후보"});
  await controls.getByRole("button",{name:"후보 접기",exact:true}).click();
  await expect(candidate).toHaveCount(0);
  await controls.getByRole("button",{name:"후보 펼치기",exact:true}).click();
  await expect(candidate).toBeVisible();
  await controls.getByRole("button",{name:"작업표 집중 보기",exact:true}).click();
  await expect(cases).toHaveCount(0);
  await expect(page.getByRole("region",{name:"일과 작업 시간표"})).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(cases.getByRole("list",{name:"등록한 조정 업무"})).toContainText("출장");
  const width=await page.locator(".daily-ops-workspace").evaluate(el=>el.getBoundingClientRect().width);
  expect(width).toBeLessThanOrEqual(360);
});

test("print keeps the filtered timetable and date header in a landscape PDF",async({page})=>{
  await page.goto("/recovery-preview/operations-legacy");
  await page.getByRole("button",{name:"일과 작업표",exact:true}).click();
  const grid=page.getByRole("region",{name:"일과 작업 시간표"});
  await grid.getByRole("searchbox").fill("김국어");
  await page.emulateMedia({media:"print"});
  await expect(page.locator(".daily-ops-print-title")).toContainText("공식 운영 시간표");
  await expect(page.locator(".daily-ops-print-title")).toContainText("검색: 김국어");
  await expect(page.getByRole("rowheader",{name:/김국어/})).toBeVisible();
  await expect(page.getByRole("complementary",{name:"조정 업무"})).toHaveCount(0);
  const pdf=await page.pdf({preferCSSPageSize:true,printBackground:true});
  expect(pdf.toString("latin1",0,4)).toBe("%PDF");
  const dimensions=pdf.toString("latin1").match(/\/MediaBox\s*\[\s*0\s+0\s+([\d.]+)\s+([\d.]+)\s*\]/);
  expect(dimensions).toBeTruthy();
  expect(Number(dimensions?.[1])).toBeGreaterThan(Number(dimensions?.[2]));
});
