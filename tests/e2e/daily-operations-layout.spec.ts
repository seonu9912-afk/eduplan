import { expect,test,type Page } from "@playwright/test";

async function openSheet(page:Page,large=false) {
  await page.clock.setFixedTime(new Date("2027-03-01T10:00:00+09:00"));
  await page.goto(large?"/recovery-preview/operations-large":"/recovery-preview/operations");
  await page.getByRole("button",{name:"일과 작업표",exact:true}).click();
  const grid=page.getByRole("region",{name:"일과 작업 시간표"});
  await expect(grid).toBeVisible();
  await expect(grid.getByRole("rowheader",{name:/김국어/})).toBeVisible();
  return grid;
}

test("mobile digital sheet selects excluded periods by touch without legacy panels",async({page})=>{
  await page.setViewportSize({width:360,height:680});
  const grid=await openSheet(page);
  const row=grid.locator("tbody tr").filter({has:page.getByRole("rowheader",{name:/김국어/})});
  await expect(row).toHaveCount(1);
  const slot=row.locator('td[data-date="2027-03-02"][data-period="2"]');
  await expect(slot.locator(".daily-ops-lesson")).toBeVisible();
  const mode=grid.getByRole("button",{name:"배정 제외 선택",exact:true});
  await mode.click();
  await slot.locator(".daily-ops-lesson").click();
  await expect(slot).toHaveAttribute("data-sheet-excluded","true");
  await expect(grid.getByText(/배정 제외 1칸 · 미해결 1수업/)).toBeVisible();
  await expect(grid.getByRole("button",{name:"일괄 조정 추천"})).toBeEnabled();
  await mode.click();
  await expect(slot).toHaveAttribute("data-sheet-excluded","true");
  await grid.getByRole("button",{name:"제외 해제",exact:true}).click();
  await expect(slot).not.toHaveAttribute("data-sheet-excluded","true");
  const width=await page.locator(".daily-sheet-workspace").evaluate(el=>el.getBoundingClientRect().width);
  expect(width).toBeLessThanOrEqual(360);
  await expect(page.getByRole("complementary",{name:"조정 업무"})).toHaveCount(0);
});

test("print keeps the filtered timetable and date header in a landscape PDF",async({page})=>{
  const grid=await openSheet(page);
  await grid.getByRole("searchbox").fill("김국어");
  await expect(grid.getByRole("rowheader",{name:/김국어/})).toBeVisible();
  await page.emulateMedia({media:"print"});
  await expect(page.locator(".daily-ops-print-title")).toContainText("공식 운영 시간표");
  await expect(page.locator(".daily-ops-print-title")).toContainText("검색: 김국어");
  await expect(grid.locator(".daily-sheet-print-teacher").filter({hasText:"김국어"})).toBeVisible();
  await expect(grid.getByRole("rowheader",{name:/김국어/})).toBeVisible();
  await expect(page.getByRole("complementary",{name:"조정 업무"})).toHaveCount(0);
  const pdf=await page.pdf({preferCSSPageSize:true,printBackground:true});
  expect(pdf.toString("latin1",0,4)).toBe("%PDF");
  const dimensions=pdf.toString("latin1").match(/\/MediaBox\s*\[\s*0\s+0\s+([\d.]+)\s+([\d.]+)\s*\]/);
  expect(dimensions).toBeTruthy();
  expect(Number(dimensions?.[1])).toBeGreaterThan(Number(dimensions?.[2]));
});

test("digital sheet recommends and directly applies a cover, then undoes, confirms and restores",async({page})=>{
  page.on("dialog",dialog=>dialog.accept());
  const grid=await openSheet(page);
  const row=grid.locator("tbody tr").filter({has:page.getByRole("rowheader",{name:/김국어/})});
  await expect(row).toHaveCount(1);
  const lesson=row.locator('td[data-date="2027-03-02"][data-period="2"] .daily-ops-lesson');
  await expect(lesson).toHaveCount(1);
  await expect(lesson).toBeVisible();
  await lesson.click();
  await expect(lesson).toHaveAttribute("aria-pressed","true");
  await expect(grid.getByText(/교환 \d+ · 보결 \d+/)).toBeVisible();
  const cover=grid.locator("[data-cover-candidate]").first();
  await expect(cover).toBeVisible();
  await cover.click();
  const workspace=page.locator(".daily-sheet-workspace");
  await expect(workspace.getByText("1건 변경",{exact:true})).toBeVisible();
  await workspace.getByRole("button",{name:"되돌리기",exact:true}).click();
  await expect(workspace.getByText("0건 변경",{exact:true})).toBeVisible();
  await workspace.getByRole("button",{name:"다시 실행",exact:true}).click();
  await expect(workspace.getByText("1건 변경",{exact:true})).toBeVisible();
  await workspace.getByRole("button",{name:"변경 확정",exact:true}).click();
  await expect(grid.getByText("변경을 확정했습니다.",{exact:true})).toBeVisible();
  await page.reload();
  await page.getByRole("button",{name:"일과 작업표",exact:true}).click();
  await workspace.getByRole("button",{name:"변경 이력",exact:true}).click();
  await workspace.getByRole("button",{name:"복원",exact:true}).click();
  await expect(workspace.getByText("복원됨",{exact:false})).toBeVisible();
});

test("digital sheet supports two teacher exclusions and batch recommendations on a twenty-class fixture",async({page})=>{
  const grid=await openSheet(page,true);
  await grid.getByRole("button",{name:"학급별 주간"}).click();
  await expect(grid.getByRole("rowheader")).toHaveCount(20);
  await grid.getByRole("button",{name:"교원별 주간"}).click();
  const cells=grid.locator('td[data-date="2027-03-02"][data-period="2"]').filter({has:page.locator(".daily-ops-lesson")});
  await expect(cells.nth(1)).toBeVisible();
  await expect(cells.nth(0).locator(".daily-ops-lesson").first()).toBeVisible();
  const mode=grid.getByRole("button",{name:"배정 제외 선택",exact:true});
  await mode.click();
  await cells.nth(0).locator(".daily-ops-lesson").first().click();
  await cells.nth(1).locator(".daily-ops-lesson").first().click();
  await expect(grid.locator("[data-sheet-excluded]")).toHaveCount(2);
  await expect(grid.getByText(/배정 제외 2칸/)).toBeVisible();
  await mode.click();
  await grid.getByRole("button",{name:"일괄 조정 추천"}).click();
  await expect(grid.getByRole("button",{name:"적용",exact:true})).toBeEnabled();
  await expect(grid.getByText(/\d+개 해결/)).toBeVisible();
  await grid.getByRole("button",{name:"취소",exact:true}).click();
  await expect(grid.locator("[data-sheet-excluded]")).toHaveCount(2);
});
