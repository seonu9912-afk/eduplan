import { expect,test } from "@playwright/test";
import { workbookCell, workbookPaste } from "./workbook-helpers";

test("undistributed weeks can be previewed and appended without overwriting manual input",async({page})=>{
  await page.goto("/recovery-preview/editor-verification");
  await page.getByText("가상 학기별 기본 행 편집",{exact:true}).click();
  await page.getByRole("button",{name:"＋ 행 추가",exact:true}).click();
  await page.getByRole("textbox",{name:"1행 비고",exact:true}).fill("직접 작성한 행사");
  await page.getByRole("button",{name:"학사일정에서 복사",exact:true}).click();
  const preview=page.getByRole("region",{name:"복사할 학사일정 미리보기"});
  await expect(preview.getByRole("listitem").first()).toBeVisible();
  await expect(preview.getByRole("checkbox")).not.toBeChecked();
  await preview.getByRole("button",{name:"없는 주차만 추가"}).click();
  await expect(page.getByRole("textbox",{name:"1행 비고",exact:true})).toHaveValue("직접 작성한 행사");
  await expect(page.getByRole("textbox",{name:"2행 비고",exact:true})).toHaveValue("");
  await expect(preview).toHaveCount(0);
});

test("an independent lesson plan saves explanations with no linked references or calendar",async({page})=>{
  await page.goto("/recovery-preview/editor-verification?independent=1");
  await page.getByText("가상 학기별 기본 행 편집",{exact:true}).click();
  await page.getByRole("button",{name:"학사일정에서 복사",exact:true}).click();
  await expect(page.getByRole("region",{name:"복사할 학사일정 미리보기"})).toContainText("연결할 학사일정이 없습니다");
  await page.getByText("가상 학기별 기본 행 편집",{exact:true}).click();
  const fill=async (index:number,value:string)=>{
    await workbookCell(page,index,1);
    await workbookPaste(page,value);
    await expect(page.getByLabel("선택한 셀 내용")).toContainText(value);
  };
  await fill(4,"직접 작성한 성취기준");
  await fill(8,"등록하지 않은 평가의 설명");
  await page.getByRole("button",{name:"저장",exact:true}).click();
  await expect(page.getByText("저장 v1",{exact:false})).toBeVisible();
  await page.reload();
  await workbookCell(page,4,1);
  await expect(page.getByLabel("선택한 셀 내용")).toContainText("직접 작성한 성취기준");
  await workbookCell(page,8,1);
  await expect(page.getByLabel("선택한 셀 내용")).toContainText("등록하지 않은 평가의 설명");
});
