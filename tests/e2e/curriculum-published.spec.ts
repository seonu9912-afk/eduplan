import {test,expect} from "@playwright/test";

test("published curriculum distinguishes offered and student totals on desktop and mobile",async({page})=>{
  await page.goto("/recovery-preview/operations");
  await page.getByRole("button",{name:"공개 교육과정표",exact:true}).click();
  const desktop=page.getByRole("table",{name:"공개 교육과정 편성표",exact:true});
  await expect(desktop.getByRole("row",{name:/^편성 과목 합계/})).toContainText("72");
  await expect(desktop.getByRole("row",{name:/^학생 이수 합계/}).getByRole("cell").nth(0)).toHaveText("56");
  await page.setViewportSize({width:390,height:844});
  await expect(desktop).toBeHidden();
  const mobile=page.getByRole("table",{name:"1학년 공개 교육과정 편성표",exact:true});
  await expect(mobile.getByRole("row",{name:/^편성 과목 합계/}).getByRole("cell")).toHaveText(["72","76","148"]);
  const student=mobile.getByRole("row",{name:/^학생 이수 합계/});
  const values=await student.getByRole("cell").allTextContents();
  expect(values[0]).toBe("56");
  expect(values[1]).toBe(values[2]);
  expect(values[1]).not.toBe("");
  expect(values[1]).not.toMatch(/\d/);
  await page.getByRole("button",{name:"주당 시수",exact:true}).click();
  await expect(student).toHaveCount(0);
  await page.getByRole("button",{name:"2학년",exact:true}).click();
  // The fixture publishes only the current-year entering cohort (grade 1).
  await expect(page.getByText("선택한 학년에 공개된 교육과정이 없습니다.",{exact:true})).toBeVisible();
  await expect(page.getByRole("table",{name:"2학년 공개 교육과정 편성표",exact:true})).toHaveCount(0);
  await expect(page.getByRole("row",{name:/^학생 이수 합계/})).toHaveCount(0);
});

test("a fall publication cannot change spring values in the operating-year view",async({page})=>{
  await page.goto("/recovery-preview/operations");
  await page.getByRole("button",{name:"공개 교육과정표",exact:true}).click();
  await expect(page.getByText(/1학년 2027학년도 입학생 \(1학기 1차 · 2학기 2차\)/)).toBeVisible();
  const table=page.getByRole("table",{name:"공개 교육과정 편성표",exact:true});
  const core=table.getByRole("row",{name:/실습 공통 과목/});
  await expect(core.getByRole("cell").nth(0)).toHaveText("40");
  await expect(core.getByRole("cell").nth(2)).toHaveText("36");
  await page.getByRole("button",{name:"입학년도별",exact:true}).click();
  await expect(core.locator(".oc-total")).toHaveText("96");
  await expect(core.locator(".oc-total + td")).toHaveText("60");
});


test("published curriculum keeps view tabs and print fixed while selecting a cohort",async({page})=>{
 await page.setViewportSize({width:1440,height:900});
 await page.goto("/recovery-preview/operations");
 await page.getByRole("button",{name:"공개 교육과정표",exact:true}).click();
 const reader=page.locator(".official-curriculum-display");
 const tabs=reader.getByRole("group",{name:"교육과정 조회 범위"});
 const print=reader.getByRole("button",{name:"인쇄",exact:true});
 await expect(print).toBeVisible();
 await expect(print).toHaveText("");
 const before=await tabs.boundingBox();
 const printBefore=await print.boundingBox();
 await tabs.getByRole("button",{name:"입학년도별",exact:true}).click();
 const cohort=reader.getByRole("button",{name:/학년도 입학생 날짜 선택/});
 await expect(cohort).toBeVisible();
 const filter=await cohort.boundingBox(),after=await tabs.boundingBox(),printAfter=await print.boundingBox();
 expect(filter!.x+filter!.width).toBeLessThanOrEqual(after!.x+1);
 expect(Math.abs(after!.x-before!.x)).toBeLessThanOrEqual(1);
 expect(Math.abs(printAfter!.x-printBefore!.x)).toBeLessThanOrEqual(1);
 await cohort.click();
 const picker=page.getByRole("dialog",{name:"입학년도 선택"});
 await expect(picker).toBeVisible();
 const selected=picker.getByRole("button",{pressed:true});
 await expect(selected).toHaveCount(1);
 const selectedLabel=await selected.innerText();
 await selected.click();
 await expect(picker).toBeHidden();
 await expect(cohort).toContainText(selectedLabel);
});

test("general teacher mobile reader shares grade colors and compact controls",async({page})=>{
 await page.setViewportSize({width:390,height:844});
 await page.goto("/recovery-preview/operations");
 await page.getByRole("button",{name:"공개 교육과정표",exact:true}).click();
 const reader=page.locator(".official-curriculum-display");
 const mobile=reader.locator(".official-curriculum-mobile");
 const gradeTabs=mobile.getByRole("group",{name:"조회 학년"});
 const colors=["rgb(66, 117, 189)","rgb(50, 134, 109)","rgb(128, 93, 176)"];
 for(let grade=1;grade<=3;grade++){
  const tab=gradeTabs.getByRole("button",{name:grade+"학년",exact:true});
  await tab.click();
  await expect(mobile).toHaveAttribute("data-grade",String(grade));
  await expect(tab).toHaveCSS("background-color",colors[grade-1]);
  const table=mobile.getByRole("table",{name:grade+"학년 공개 교육과정 편성표",exact:true});
  if(await table.count()){
   await expect(table.getByRole("columnheader",{name:"교과군"})).toHaveCSS("background-color",colors[grade-1]);
   await expect(table.getByRole("columnheader",{name:"교과목"})).toHaveCSS("text-align","center");
   const geometry=await table.evaluate(el=>({width:el.getBoundingClientRect().width,available:el.parentElement!.clientWidth}));
   expect(geometry.width).toBeLessThanOrEqual(geometry.available+1);
  }
 }
 await gradeTabs.getByRole("button",{name:"1학년",exact:true}).click();
 const table=mobile.getByRole("table",{name:"1학년 공개 교육과정 편성표",exact:true});
 await expect(table).toBeVisible();
 await mobile.getByRole("button",{name:"주당 시수",exact:true}).click();
 await expect(table.getByRole("columnheader",{name:"평균",exact:true})).toBeVisible();
 await mobile.getByRole("button",{name:"총 시수",exact:true}).click();
 await expect(table.getByRole("columnheader",{name:"합계",exact:true})).toBeVisible();
 const print=reader.getByRole("button",{name:"인쇄",exact:true});
 await expect(print).toBeVisible();
 await expect(print).toHaveCSS("width","44px");
 await expect(print).toHaveCSS("height","44px");
 await page.evaluate(()=>{window.print=()=>{document.documentElement.dataset.printRequested="true";};});
 await print.click();
 await expect(page.locator("html")).toHaveAttribute("data-print-requested","true");
});

test("unpublished curriculum has one empty state and keeps the period and view controls", async ({ page }) => {
  await page.goto("/recovery-preview/mobile-access/curriculum");
  const reader = page.locator(".official-curriculum-display");
  await expect(reader.getByRole("heading", { name: "공개된 교육과정 편성표가 없습니다." })).toBeVisible();
  await expect(reader.getByText(/입학생 \(미공개\)/)).toHaveCount(0);
  await reader.getByRole("button", { name: "입학년도별", exact: true }).click();
  await expect(reader.getByRole("button", { name: /학년도 입학생 날짜 선택/ })).toBeVisible();
});

test("curriculum scope and print stay aligned when the publication selector appears", async ({ page }) => {
  await page.goto("/recovery-preview/operations");
  await page.getByRole("button", { name: "공개 교육과정표", exact: true }).click();
  const reader = page.locator(".official-curriculum-display");
  const views = reader.getByRole("group", { name: "교육과정 조회 범위" });
  const print = reader.getByRole("button", { name: "인쇄", exact: true });
  const version = reader.getByRole("combobox", { name: "공개 버전" });
  for (const width of [320, 390, 768]) {
    await page.setViewportSize({ width, height: 850 });
    await views.getByRole("button", { name: "입학년도별", exact: true }).click();
    await expect(version).toBeVisible();
    for (const item of [views, print, version]) {
      const box = (await item.boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(width + 1);
    }
    const tabs = (await views.boundingBox())!;
    const action = (await print.boundingBox())!;
    expect(Math.abs(tabs.y + tabs.height / 2 - action.y - action.height / 2)).toBeLessThan(2);
    expect(action.x - (tabs.x + tabs.width)).toBeGreaterThanOrEqual(0);
    if (width < 768) expect(action.x - (tabs.x + tabs.width)).toBeLessThanOrEqual(8);
    await views.getByRole("button", { name: "학년도별", exact: true }).click();
    await expect(version).toHaveCount(0);
  }
});
