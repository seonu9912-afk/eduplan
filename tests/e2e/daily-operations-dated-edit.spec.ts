import {expect,test} from "@playwright/test";

test("an unscheduled case can cancel, review the subject-hour change, confirm, reopen and restore",async({page})=>{
  await page.clock.setFixedTime(new Date("2027-03-01T10:00:00+09:00"));
  await page.goto("/recovery-preview/operations-legacy");
  const open=()=>page.getByRole("button",{name:"일과 작업표",exact:true}).click();
  await open();
  await page.getByRole("button",{name:"수업 조정 작성",exact:true}).click();
  const form=page.getByRole("region",{name:"수업 조정 작성"});
  await form.getByLabel("변경 종류").selectOption("cancel");
  await form.getByLabel("변경 사유").fill("가상 학교 일정 조정");
  await form.getByRole("button",{name:"변경을 임시 조정안에 담기"}).click();
  const draft=page.getByRole("region",{name:"임시 조정안"});
  await expect(draft).toContainText("기타 조정 1");
  await draft.getByText("조정 전후 예정 시수",{exact:true}).click();
  await expect(draft.getByText(/-1교시/).first()).toBeVisible();
  await draft.getByRole("button",{name:"임시 조정안 저장"}).click();
  await draft.getByRole("button",{name:"확정·공유"}).click();
  await page.getByRole("alertdialog").locator('[data-slot="alert-dialog-action"]').click();
  await expect(draft).toContainText("가상 학교 시간표에 확정했어요.");
  await page.reload();await open();
  await draft.getByRole("button",{name:"확정·복원 이력"}).click();
  await draft.getByRole("button",{name:"이 조정안 전체 복원"}).click();
  await page.getByRole("alertdialog").locator('[data-slot="alert-dialog-action"]').click();
  await expect(draft).toContainText("조정안의 모든 날짜를 함께 복원했어요.");
});
