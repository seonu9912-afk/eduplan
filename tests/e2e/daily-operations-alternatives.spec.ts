import { expect, test } from "@playwright/test";

test("school preference orders virtual alternatives and is remembered on reload", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2027-03-01T10:00:00+09:00"));
  await page.goto("/recovery-preview/operations-legacy");
  const open=()=>page.getByRole("button",{name:"일과 작업표",exact:true}).click();
  await open();
  const cases=page.getByRole("complementary",{name:"조정 업무"});
  const create=async()=>{
    await cases.getByRole("checkbox",{name:"김국어",exact:true}).check();
    await cases.getByRole("button",{name:"2교시 부재",exact:true}).click();
    await cases.getByRole("button",{name:"조정 업무 추가"}).click();
  };
  await create();
  const preference=cases.getByRole("combobox",{name:"이 학교에서 먼저 볼 기준"});
  await preference.selectOption("sameDay");
  await cases.getByRole("button",{name:"교환·보결 일괄 분석"}).click();
  const result=cases.getByRole("region",{name:"일괄 분석 결과"});
  await expect(result.getByRole("group",{name:"조정 대안"}).getByRole("button").first()).toContainText("당일 해결형");
  await expect(result).toContainText("예정 교과 시수 증감: 0교시");
  await expect(result).toContainText("변경일:");
  await page.reload();
  await open();
  await create();
  await expect(preference).toHaveValue("sameDay");
});
