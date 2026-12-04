import { expect, test } from "@playwright/test";

test("batch recommendation for two absent teachers opens as an uncommitted virtual plan", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2027-03-01T10:00:00+09:00"));
  const posts: string[]=[];
  page.on("request",req=>{if(req.method()==="POST") posts.push(req.url());});
  await page.goto("/recovery-preview/operations-legacy");
  await page.getByRole("button",{name:"일과 작업표",exact:true}).click();
  const cases=page.getByRole("complementary",{name:"조정 업무"});
  await cases.getByRole("checkbox",{name:"김국어",exact:true}).check();
  await cases.getByRole("checkbox",{name:"국어 교사 2",exact:true}).check();
  await cases.getByRole("button",{name:"2교시 부재",exact:true}).click();
  await cases.getByRole("button",{name:"조정 업무 추가"}).click();
  await cases.getByRole("button",{name:"교환·보결 일괄 분석"}).click();
  const result=cases.getByRole("region",{name:"일괄 분석 결과"});
  await expect(result).toContainText("해결 2/2");
  await result.getByRole("button",{name:"일괄안을 임시 조정안으로 열기"}).click();
  await expect(page.getByRole("region",{name:"임시 조정안"})).toContainText("보결 2 · 미해결 0");
  expect(posts).toEqual([]);
});
