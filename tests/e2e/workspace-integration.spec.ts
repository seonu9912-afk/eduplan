import { test, expect, type Locator } from "@playwright/test";
async function paste(cell:Locator,text:string){
  await cell.evaluate((element,value)=>{
    const data=new DataTransfer();
    data.setData("text/plain",value);
    element.dispatchEvent(new ClipboardEvent("paste",{clipboardData:data,bubbles:true,cancelable:true}));
  },text);
}
const route = "/recovery-preview/operations";
test("curriculum changes recalculate staffing; saved simulations preserve originals", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(route);
  await page.getByRole("button", { name: "교원·수급", exact: true }).click();
  await page
    .getByRole("button", { name: "3. 교원 수급", exact: true })
    .click();
  const table = page.getByRole("table", { name: "1학기 교원 수급안 시트" });
  const demandCell = table.getByRole("cell", { name: "국어 수업시수", exact: true });
  const requestedCell = table.getByRole("cell", { name: "국어 요청정원", exact: true });
  await expect(demandCell).toHaveText("48");
  await expect(requestedCell).toHaveText("3");
  await page.getByText("교육과정 변경 연계 실습", { exact: true }).click();
  await page
    .getByRole("spinbutton", { name: "연계 실습 국어 주당 시수" })
    .fill("5");
  await expect(demandCell).toHaveText("60");
  await table.getByRole("spinbutton", { name: "국어 기존 정원", exact: true }).fill("3");
  await table.getByRole("spinbutton", { name: "국어 정원 증감 요청", exact: true }).fill("1");
  await expect(requestedCell).toHaveText("4");
  await expect(
    table.getByRole("cell", { name: "국어 주당평균수업시수", exact: true }).locator(".no-print"),
  ).toHaveText("15");
  await page
    .getByRole("textbox", { name: "편성안 이름" })
    .fill("국어 4명 검토안");
  await page.getByRole("button", { name: "가상안 저장", exact: true }).click();
  await expect(page.getByRole("status").filter({hasText:"가상 편성안과 계산 결과를 저장했습니다."})).toBeVisible();
  await page.reload();
  await page.getByRole("button", { name: "교원·수급", exact: true }).click();
  await page
    .getByRole("button", { name: "3. 교원 수급", exact: true })
    .click();
  await expect(demandCell).toHaveText("60");
  await expect(requestedCell).toHaveText("3");
  await page
    .getByRole("combobox", { name: "저장안 비교" })
    .selectOption({ label: "국어 4명 검토안" });
  await page.getByRole("button", { name: "저장안으로 검토 시작" }).click();
  await expect(requestedCell).toHaveText("4");
  expect(errors).toEqual([]);
});
test("unregistered teachers join the common roster and capacity without creating an account", async ({
  page,
}) => {
  const serverActions: string[] = [];
  page.on("request", (r) => {
    if (r.headers()["next-action"]) serverActions.push(r.url());
  });
  await page.goto(route);
  await page.getByRole("button", { name: "교원·수급", exact: true }).click();
  const roster=page.getByRole("region",{name:"학년도별 교원 명부",exact:true});
  const action=async(label:string)=>{
    await roster.getByRole("tab",{name:"업무",exact:true}).click();
    await roster.getByRole("button",{name:label,exact:true}).click();
  };
  await expect(roster.locator('canvas[id^="univer-sheet-main-canvas"]').first()).toBeVisible();
  await action("행 추가");
  const canvas=roster.locator('canvas[id^="univer-sheet-main-canvas"]').first();
  const name=page.locator('[aria-label="선택한 셀 내용"]');
  await expect(page.getByLabel("선택 범위")).toHaveText("A21");
  await paste(canvas,"국어 신규 임시교원\t국어\t\t미정\t배치 예정");
  await expect(name).toContainText("국어 신규 임시교원");
  await canvas.press("Control+z");
  await expect(name).not.toContainText("국어 신규 임시교원");
  await canvas.press("Control+y");
  await expect(name).toContainText("국어 신규 임시교원");
  await action("명부 저장");
  await page.getByRole("alertdialog").locator('[data-slot="alert-dialog-action"]').click();
  await page.getByRole("searchbox",{name:"교원 검색"}).fill("국어 신규 임시교원");
  await expect(name).toContainText("국어 신규 임시교원");
  await action("셀 이동");
  await page.getByLabel("이동할 열").selectOption({label:"계정 연결"});
  await page.getByRole("button",{name:"이동",exact:true}).click();
  await expect(name).toContainText("미연결");
  await page.getByRole("button",{name:"3. 교원 수급",exact:true}).click();
  await expect(page.getByRole("spinbutton",{name:"국어 기존 정원",exact:true})).toHaveValue("4");
  await expect(page.getByRole("cell",{name:"국어 요청정원",exact:true})).toHaveText("4");
  expect(serverActions).toEqual([]);
});
test("calendar closure previews lesson losses and updates personal lessons without rescheduling", async ({
  page,
}) => {
  await page.goto(route);
  const summary = page.getByRole("group", { name: "수업 현황", exact: true });
  await expect(summary).toContainText("09:00");
  await expect(summary.locator(".hw-time-badge")).toHaveText("08:57");
  await expect(page.locator(".hw-lesson-cell-btn[data-status=upcoming]")).toHaveCount(4);
  await page.getByRole("button", { name: "학사일정", exact: true }).click();
  await page
    .getByRole("button", { name: "2027-03-02 수업일", exact: true })
    .click();
  const edit = page.getByRole("dialog", { name: "날짜 편집" });
  await edit.getByLabel("날짜 유형").selectOption("discretionary");
  await edit.getByLabel("날짜 설명").fill("학교 휴업 검토");
  await expect(edit.getByRole("status")).toContainText("기존 수업 영향 12건");
  await edit.getByRole("button", { name: "저장", exact: true }).click();
  await expect(
    page.getByText("서버에 저장했습니다.", { exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "오늘", exact: true }).click();
  await expect(page.locator(".hw-today-lessons .hw-head-meta")).toHaveText("0시간");
  await expect(summary).toContainText("09:00");
  await expect(page.locator(".hw-lesson-cell-btn[data-status=cancelled]")).toHaveCount(4);
  await expect(summary.locator(".hw-time-badge")).toHaveText("08:57");
  await page.locator(".hw-lesson-cell-btn[data-status=cancelled]").first().click();
  await expect(page.getByRole("dialog")).toContainText("취소");
  await page.keyboard.press("Escape");
  await page.reload();
  await expect(page.locator(".hw-today-lessons .hw-head-meta")).toHaveText("0시간");
  await expect(summary).toContainText("09:00");
  await expect(page.locator(".hw-lesson-cell-btn[data-status=cancelled]")).toHaveCount(4);
});
test("one school event update is reflected in both weekly and monthly work plans", async ({
  page,
}) => {
  await page.goto(route);
  await page.getByRole("button", { name: "학사일정", exact: true }).click();
  await page.getByRole("button", { name: "2. 교육활동 편성", exact: true }).click();
  await page.getByRole("button", { name: "진로 체험의 날 상세 편집", exact: true }).click();
  const editor = page.getByRole("dialog", { name: "교육활동 편집" });
  await editor.getByLabel("활동명", { exact: true }).fill("통합 연계 진로 행사");
  await editor.getByRole("button", { name: "자료 링크 추가" }).click();
  await editor.getByLabel("자료 이름").fill("진로 행사 참가 양식");
  await editor.getByLabel("자료 URL").fill("https://docs.google.com/spreadsheets/d/example");
  await editor.getByRole("button", { name: "행사·교시 편성 저장", exact: true }).click();
  await expect(editor).toBeHidden();
  await expect(
    page.getByText("서버에 저장했습니다.", { exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "월중·주간", exact: true }).click();
  await expect(
    page.getByRole("region", { name: "요일별 주간계획" }).getByText("통합 연계 진로 행사", { exact: true }),
  ).toHaveCount(1);
  const event = page.getByRole("region", { name: "요일별 주간계획" }).locator(".academic-work-card")
    .filter({ hasText: "통합 연계 진로 행사" });
  await event.getByText("관련 자료", { exact: false }).first().click();
  const link = event.getByRole("link", { name: "진로 행사 참가 양식 (새 창)" });
  await expect(link).toHaveAttribute("href", "https://docs.google.com/spreadsheets/d/example");
  await expect(link).toHaveAttribute("rel", "noopener noreferrer");
  await page.getByRole("button", { name: "월중계획", exact: true }).click();
  await expect(
    page.getByRole("region", { name: "월중계획 달력" }).getByText("통합 연계 진로 행사", { exact: true }),
  ).toHaveCount(1);
  // The replacement teaching table does not auto-create rows from calendar events.
  // Verify the event persists in the calendar instead, without using authenticated actions.
  await page.reload();
  await page.getByRole("button", { name: "학사일정", exact: true }).click();
  await page.getByRole("button", { name: "2. 교육활동 편성", exact: true }).click();
  const saved = page.getByRole("button", { name: "통합 연계 진로 행사 상세 편집", exact: true });
  await expect(saved).toHaveCount(1);
  await saved.click();
  await expect(editor.getByLabel("자료 이름")).toHaveValue("진로 행사 참가 양식");
  await expect(editor.getByLabel("자료 URL")).toHaveValue("https://docs.google.com/spreadsheets/d/example");
});
test("mobile personal day and persisted notification preference stay usable", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(route);
  await page
    .getByRole("combobox", { name: "수업 전 안내 시간" })
    .selectOption("10");
  await page.reload();
  await expect(
    page.getByRole("combobox", { name: "수업 전 안내 시간" }),
  ).toHaveValue("10");
  await expect(
    page.getByRole("heading", { name: "오늘 수업" }),
  ).toBeVisible();
  const nextLesson = page.getByRole("group", { name: "수업 현황", exact: true });
  await expect(nextLesson).toContainText("09:00");
  await expect(nextLesson).toContainText("국어");
  await page.getByRole("button", { name: "시간표 조회", exact: true }).click();
  const timetable = page.locator(".official-timetable-grid[data-audience='mine']");
  await expect(timetable.getByRole("columnheader", { name: /월/ }).first()).toBeVisible();
  await expect(timetable.getByRole("rowheader", { name: /^1교시/ })).toBeVisible();
  expect(await timetable.getByText("국어", { exact: true }).count()).toBeGreaterThan(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  // The current rehearsal intentionally does not load or acknowledge server notifications.
  await page.getByRole("button", { name: "알림", exact: true }).click();
  await expect(page.getByText("확인할 새 알림이 없습니다.")).toBeVisible();
  await expect(page.getByText("지난 수업 안내", { exact: true })).toHaveCount(0);
});
