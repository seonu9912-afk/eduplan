import { expect,test } from "@playwright/test";

test("uses a month range without exact dates and preserves an incomplete assessment draft",async({page})=>{
  await page.goto("/recovery-preview/editor-verification");
  await page.getByText("가상 평가계획 작성",{exact:true}).click();
  await page.getByRole("button",{name:"월 선택",exact:true}).click();
  await page.getByRole("combobox",{name:"평가 시작 월"}).selectOption("12");
  await page.getByRole("combobox",{name:"평가 종료 월"}).selectOption("2");
  await page.getByRole("button",{name:"12~2월 입력",exact:true}).click();
  await expect(page.getByRole("textbox",{name:"1번 평가 시기",exact:true})).toHaveValue("12~2월");
  await page.getByText("학기 평가 구성 · 학교 공통 기준 및 작성 항목",{exact:true}).click();
  await expect(page.getByRole("textbox",{name:"1번 구성 실시 예정 시기",exact:true})).toHaveValue("12~2월");
  await expect(page.getByLabel("1번 평가 시작일",{exact:true})).not.toBeVisible();
  await page.getByText("상세 날짜 (선택)",{exact:true}).click();
  await expect(page.getByLabel("1번 평가 시작일",{exact:true})).toHaveValue("");
  await expect(page.getByLabel("1번 평가 종료일",{exact:true})).toHaveValue("");
  await page.getByRole("button",{name:"가상 평가 초안 저장",exact:true}).click();
  await page.reload();
  await page.getByText("가상 평가계획 작성",{exact:true}).click();
  await expect(page.getByRole("textbox",{name:"1번 평가 시기",exact:true})).toHaveValue("12~2월");
  await page.getByRole("textbox",{name:"1번 평가 시기",exact:true}).fill("수시로 조정");
  await page.getByRole("button",{name:"월 선택",exact:true}).click();
  await expect(page.getByRole("combobox",{name:"평가 시작 월"})).toHaveValue("");
  await expect(page.getByRole("textbox",{name:"1번 평가 시기",exact:true})).toHaveValue("수시로 조정");
});
