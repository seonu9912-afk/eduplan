import {test,expect} from "@playwright/test";
for(const width of [320,375,390,430,1440]){
 test(`curriculum stage controls at ${width}px`,async({page})=>{
  await page.setViewportSize({width,height:900});
  await page.goto("/recovery-preview/curriculum");
  const stages=page.getByRole("navigation",{name:"교육과정 편성 단계"});
  await expect(stages).toBeVisible();
  const geometry=await stages.evaluate(el=>({width:el.clientWidth,scroll:el.scrollWidth}));
  expect(geometry.scroll).toBeLessThanOrEqual(geometry.width+1);
  const selector=page.locator(".c5-year-control");
  await expect(selector).toBeVisible();
  const g=await selector.evaluate(el=>({right:el.getBoundingClientRect().right,viewport:document.documentElement.clientWidth}));
  expect(g.right).toBeLessThanOrEqual(g.viewport+1);
 });
}

test("free semester settings move scenario columns to the chosen grade and survive reload",async({page})=>{
  await page.setViewportSize({width:1440,height:900});
  await page.goto("/recovery-preview/curriculum");
  const subject=page.getByRole("checkbox",{name:"국어 편성 과목 선택",exact:true});
  if(!(await subject.isChecked()))await subject.check();
  await expect(page.getByText("자동 저장 완료",{exact:false})).toBeVisible();
  await page.getByRole("button",{name:"편성 설정",exact:true}).click();
  await page.getByRole("checkbox",{name:"2학년 2학기",exact:true}).check();
  const normal=page.getByRole("textbox",{name:"국어 2학년 2학기 주당 시수",exact:true});
  const adjustment=page.getByRole("textbox",{name:"국어 2학년 2학기 자유학기 조정 시수",exact:true});
  const adjusted=page.getByRole("textbox",{name:"국어 2학년 2학기 자유학기 총시수",exact:true});
  await normal.fill("3");await normal.press("Tab");
  await adjustment.fill("-16");await adjustment.press("Tab");
  await expect(normal).toHaveValue("3");
  await expect(adjusted).toHaveValue("32");
  await expect(page.getByRole("textbox",{name:"국어 1학년 1학기 자유학기 총시수",exact:true})).toHaveCount(0);
  await expect(page.getByText("자동 저장 완료",{exact:false})).toBeVisible();
  await page.reload();
  await expect(adjusted).toHaveValue("32");
});
