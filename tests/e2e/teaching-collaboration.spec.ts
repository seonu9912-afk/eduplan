import { expect,test } from "@playwright/test";

test("a non-owner is directed to an existing shared document without creating a duplicate",async({page})=>{
  await page.goto("/recovery-preview/editor-verification");
  await page.getByText("가상 공동작성 요청",{exact:true}).click();
  await page.getByRole("button",{name:"작성 시작",exact:true}).click();
  await page.getByLabel("교과",{exact:true}).selectOption({label:"교과 모의 합계"});
  await expect(page.getByText(/기존 작성자에게 공동작성 권한을 요청하세요/)).toBeVisible();
  await page.getByRole("button",{name:"기존 문서 열기",exact:true}).click();
  await expect(page.getByText("기존 학교 공유 문서를 조회용으로 열었습니다.",{exact:true})).toBeVisible();
  await expect(page.getByText("이 검증에서는 기존 문서만 열 수 있어요.",{exact:true})).toHaveCount(0);
});
