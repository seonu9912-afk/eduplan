import { expect,test } from "@playwright/test";
test("a reviewer can add a collection target without curriculum and see it under its grade and subject",async({page})=>{
  await page.goto("/recovery-preview/editor-verification");
  await page.getByText("가상 수합 대상",{exact:true}).click();
  await expect(page.getByRole("button",{name:"교육과정 대상 가져오기"})).toBeDisabled();
  await page.getByRole("combobox",{name:"제출 대상 학년"}).selectOption("2");
  await page.getByRole("combobox",{name:"제출 대상 교과"}).selectOption({label:"교과 모의 합계"});
  await page.getByRole("button",{name:"수합 대상 추가",exact:true}).click();
  await page.getByRole("button",{name:"수합 대상 저장",exact:true}).click();
  const rows=page.getByLabel("가상 학년·교과 수합 목록");
  await expect(rows).toContainText("2학년 교과 모의 합계: 계획 미등록");
  await expect(rows).toContainText("1학년 교과 모의 합계:");
  await page.getByRole("button",{name:"2학년 교과 모의 합계 수합 대상 제거"}).click();
  await page.getByRole("button",{name:"수합 대상 저장",exact:true}).click();
  await expect(rows).not.toContainText("2학년 교과 모의 합계");
});
