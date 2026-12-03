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
  await expect(mobile.getByRole("row",{name:/^학년 합계/}).getByRole("cell")).toHaveText(["72","76","148"]);
  const student=mobile.getByRole("row",{name:/^학생 이수 합계/});
  const values=await student.getByRole("cell").allTextContents();
  expect(values[0]).toBe("56");
  expect(values[1]).toBe(values[2]);
  expect(values[1]).not.toBe("");
  expect(values[1]).not.toMatch(/\d/);
  await page.getByRole("checkbox",{name:"주당 시수",exact:true}).check();
  await expect(student).toHaveCount(0);
  await page.getByRole("button",{name:"2학년",exact:true}).click();
  await expect(page.getByRole("table",{name:"2학년 공개 교육과정 편성표",exact:true})).toBeVisible();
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
