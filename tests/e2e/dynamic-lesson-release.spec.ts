import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
const {users}=JSON.parse(readFileSync(".test-secrets.json","utf8")) as {users:{role:string;email:string;password:string}[]};
const admin=users.find(u=>u.role==="admin")!;
test("saves and reopens the only lesson editor, then submits the saved revision",async({page})=>{
  page.on("dialog", d=>d.accept());
  await page.goto("/login");
  await page.getByLabel("이메일", { exact: true }).fill(admin.email);
  await page.getByLabel("비밀번호", { exact: true }).fill(admin.password);
  await page.getByRole("button", { name: "로그인", exact: true }).click();
  await expect(page).toHaveURL(/\/home/);
  await page.getByRole("button", { name: "학교 만들기", exact: true }).click();
  let modal = page.getByRole("dialog");
  await modal
    .getByLabel("학교명", { exact: true })
    .fill(`작성 흐름 검증 ${Date.now()}`);
  await modal
    .getByRole("button", { name: "학교 작업공간 만들기", exact: true })
    .click();
  await expect(modal).not.toBeVisible();
  await page.getByLabel("개설할 학년도", { exact: true }).fill("2026");
  await page
    .getByRole("button", { name: "학년도 설정 저장", exact: true })
    .click();
  await expect(page.getByLabel("학년도 선택")).toHaveValue("2026");
  await page.getByRole("link", { name: "수업·평가", exact: true }).click();
  await page.getByRole("button", { name: "새 수업 설정", exact: true }).click();
  modal = page.getByRole("dialog");
  await modal.getByLabel("수업 과목명", { exact: true }).fill("국어 작성 검증");
  await modal.getByRole("button", { name: "수업 만들기", exact: true }).click();
  await expect(modal).not.toBeVisible();
  const editor=page.locator(".dynamic-lesson-author");
  await expect(page.getByRole("button",{name:"기존 작성 방식"})).toHaveCount(0);
  await editor.getByRole("button",{name:"개인 양식으로 작성 시작"}).click();
  await editor.getByRole("textbox",{name:"단원명",exact:true}).fill("시의 어조 시험 계획");
  await editor.getByRole("button",{name:"교수학습계획 저장",exact:true}).click();
  await expect(editor.getByText("교수학습계획을 저장했습니다.",{exact:false})).toBeVisible();
  await editor.getByRole("button",{name:"최신 불러오기"}).click();
  await expect(editor.getByRole("textbox",{name:"단원명",exact:true})).toHaveValue("시의 어조 시험 계획");
  await page.getByRole("navigation",{name:"수업·평가 보기"}).getByRole("button",{name:"제출·출력",exact:true}).click();
  const lesson=page.locator(".teaching-submission-card").filter({has:page.getByRole("heading",{name:"교수학습계획",exact:true})});
  await lesson.getByRole("button",{name:"계획 제출",exact:true}).click();
  await expect(lesson.getByText("검토 대기",{exact:true})).toBeVisible();
  await expect(page.locator(".teaching-print")).toContainText("시의 어조 시험 계획");
});
