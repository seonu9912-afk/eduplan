import { expect,test } from "@playwright/test";
import JSZip from "jszip";
import {readFile} from "node:fs/promises";

test("print preview and combined HWPX keep the authored document header next to both plans",async({page})=>{
  await page.goto("/recovery-preview/editor-verification");
  const header=page.getByRole("region",{name:"문서 기본 정보"});
  await header.getByRole("button",{name:"기본 정보 수정"}).click();
  await header.getByRole("textbox",{name:"지도교사",exact:true}).fill("출력용 안내 교사");
  await header.getByRole("spinbutton",{name:"편성 시수"}).fill("43");
  await header.getByRole("button",{name:"기본 정보 저장"}).click();
  const cell=page.locator('.dynamic-lesson-author td[data-dt-row="0"][data-dt-column="3"]');
  await cell.focus();await page.keyboard.press("Enter");
  await cell.getByRole("textbox").fill("인쇄할 단원");
  await cell.getByRole("button",{name:"완료"}).click();
  await page.getByRole("button",{name:"저장",exact:true}).click();
  await expect(page.getByText(/저장 v1/)).toBeVisible();
  await page.getByRole("button",{name:"가상 통합 검토·출력"}).click();
  const report=page.locator(".teaching-report-preview");
  await expect(report.getByRole("cell",{name:"출력용 안내 교사",exact:true})).toHaveCount(2);
  await expect(report.getByRole("cell",{name:"43시간",exact:true})).toHaveCount(2);
  const download=page.waitForEvent("download");
  await page.getByRole("button",{name:"가상 HWPX 다운로드"}).click();
  const result=await download;
  const path=await result.path();
  const zip=await JSZip.loadAsync(await readFile(path));
  for(const section of [0,1]){
    const xml=await zip.file("Contents/section"+section+".xml")!.async("string");
    expect(xml).toContain("출력용 안내 교사");
    expect(xml).toContain("43시간");
  }
});
