import { expect,test } from "@playwright/test";
import { workbookCanvas, workbookCell } from "./workbook-helpers";

test("edits displayed document details inline without removing lesson rows",async({page})=>{
  await page.setViewportSize({width:390,height:840});
  await page.goto("/recovery-preview/editor-verification");
  const header=page.getByRole("region",{name:"문서 기본 정보"});
  await expect(workbookCanvas(page)).toBeVisible();
  await header.getByRole("button",{name:"기본 정보 수정"}).click();
  await header.getByRole("textbox",{name:"학년",exact:true}).fill("2학년 협력 수업");
  await header.getByRole("textbox",{name:"교과",exact:true}).fill("문학과 글쓰기");
  await header.getByRole("textbox",{name:"지도교사",exact:true}).fill("가상 교사 A, 가상 교사 B");
  await header.getByRole("spinbutton",{name:"편성 시수"}).fill("51");
  await header.getByRole("button",{name:"기본 정보 저장"}).click();
  await expect(header).toContainText("가상 교사 A, 가상 교사 B");
  await expect(header).toContainText("51시간");
  await expect(workbookCanvas(page)).toBeVisible();
  await page.reload();
  await expect(header).toContainText("2학년 협력 수업");
  await expect(header).toContainText("문학과 글쓰기");
  await expect(header).toContainText("가상 교사 A, 가상 교사 B");
  await expect(page.locator("h1")).toContainText("1학년");
  await workbookCell(page,0,1);
  await expect(page.getByLabel("선택한 셀 내용")).toContainText("월");
  const bodyWidth=await page.locator("body").evaluate(el=>el.scrollWidth);
  expect(bodyWidth).toBeLessThanOrEqual(391);
});

test("a school can rename, reorder, resize, add and remove displayed header fields",async({page})=>{
  await page.goto("/recovery-preview/editor-verification");
  const header=page.getByRole("region",{name:"문서 기본 정보"});
  await page.getByText("가상 학교 기본 정보 양식",{exact:true}).click();
  const builder=page.getByRole("group",{name:"문서 기본 정보 항목",exact:true});
  const fields=builder.getByRole("listitem");
  await fields.nth(2).getByRole("textbox",{name:"항목명"}).fill("교과·활동");
  await builder.getByRole("spinbutton",{name:"교과·활동 너비(px)"}).fill("240");
  await builder.getByRole("button",{name:"교과·활동 앞으로"}).click();
  await fields.last().getByRole("button",{name:"항목 제거"}).click();
  await builder.getByRole("button",{name:"항목 추가"}).click();
  await fields.last().getByRole("textbox",{name:"항목명"}).fill("작성 비고");
  await page.getByRole("button",{name:"가상 기본 정보 양식 저장"}).click();
  await expect(header.getByRole("term")).toHaveText(["학교", "교과·활동", "학년", "편성 시수", "작성 비고"]);
  await header.getByRole("button", { name: "기본 정보 수정" }).click();
  await expect(header.getByRole("rowheader").nth(1)).toHaveText("교과·활동");
  await expect(header.getByRole("rowheader").last()).toHaveText("작성 비고");
  await expect(header.getByRole("rowheader",{name:"지도교사"})).toHaveCount(0);
  await expect(header.getByRole("cell").nth(1)).toHaveCSS("min-width","240px");
});
