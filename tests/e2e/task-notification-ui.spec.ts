import { expect, test } from "@playwright/test";

test("custom lists CRUD, reordering, safe delete migration to personal, and permission-gated distributed add", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2027-03-02T03:00:00Z"));
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/recovery-preview/operations");
  await page.getByRole("button", { name: "할 일 화면 실습", exact: true }).click();

  const tasks = page.locator(".ep-tasks-page");
  const sidebar = tasks.locator(".ep-tasks-sidebar");
  const main = tasks.locator(".ep-tasks-main");

  // 1. Removed legacy summary cards and row arrows must not exist.
  await expect(tasks.getByRole("region", { name: "할 일 현황" })).toHaveCount(0);
  await expect(tasks.locator(".task-row-arrow")).toHaveCount(0);

  // 2. Distributed list shows bottom "+ 할 일 추가" for authorized sender, and omits redundant "학교 배포" row tag.
  const distCard = main.locator('[data-list-kind="distributed"]');
  await expect(distCard.getByRole("button", { name: "할 일 추가" })).toBeVisible();
  await expect(distCard.locator(".ep-task-submeta").filter({ hasText: /^학교 배포$/ })).toHaveCount(0);

  // 3. Deadline sorting & KST date display in 개인 list: today ("오늘") -> upcoming ("3월 10일") -> undated (omitted)
  const personalCard = main.locator('[data-list-kind="personal"]');
  const personalTitles = await personalCard.locator(".ep-task-title").allInnerTexts();
  expect(personalTitles).toEqual(["오늘 출결 마감 확인", "개인 수업 자료 준비", "교재 참고 도서 정리"]);
  await expect(personalCard.locator('.ep-task-row', { hasText: "오늘 출결 마감 확인" }).locator('.ep-task-date[data-tone="today"]')).toHaveText("오늘");
  await expect(personalCard.locator('.ep-task-row', { hasText: "교재 참고 도서 정리" }).locator(".ep-task-date")).toHaveCount(0);

  // 4. Overdue item in distributed list shows actual deadline date with overdue tone.
  await expect(distCard.locator('.ep-task-row', { hasText: "학사일정 검토 의견 제출" }).locator('.ep-task-date[data-tone="overdue"]')).toContainText("3월 1일");

  // 5. Create new custom list ("연구 활동" with flask icon) and verify sidebar + board sync.
  await sidebar.getByRole("button", { name: "새 목록", exact: true }).click();
  const listDialog = page.getByRole("dialog", { name: "새 목록 만들기" });
  await expect(listDialog).toBeVisible();
  await listDialog.getByLabel("목록 이름").fill("연구 활동");
  await listDialog.getByRole("radio", { name: "연구" }).click();
  await listDialog.getByRole("button", { name: "만들기", exact: true }).click();
  await expect(listDialog).toBeHidden();
  await expect(main.locator(".ep-task-list-card .ep-task-list-title")).toHaveText([
    "학교 배포", "개인", "수업 준비", "담임 업무", "연구 활동",
  ]);

  // 6. Add a personal task directly from the new custom list's bottom button.
  const researchCard = main.locator(".ep-task-list-card", { hasText: "연구 활동" });
  await researchCard.getByRole("button", { name: "할 일 추가" }).click();
  const addDialog = page.getByRole("dialog", { name: "개인 할 일 추가" });
  await addDialog.getByLabel("제목", { exact: true }).fill("연구 보고서 초안");
  await addDialog.getByRole("button", { name: "저장", exact: true }).click();
  await expect(addDialog).toBeHidden();
  await expect(researchCard.getByText("연구 보고서 초안", { exact: true })).toBeVisible();

  // 7. Reorder custom list (move 연구 활동 up) and verify sidebar + board stay identical.
  await researchCard.getByRole("button", { name: "연구 활동 목록 더보기" }).click();
  await researchCard.getByRole("button", { name: "앞으로 이동" }).click();
  await expect(main.locator(".ep-task-list-card .ep-task-list-title")).toHaveText([
    "학교 배포", "개인", "수업 준비", "연구 활동", "담임 업무",
  ]);
  await expect(sidebar.locator(".ep-task-nav-row .ep-task-nav-label")).toHaveText([
    "학교 배포", "개인", "수업 준비", "연구 활동", "담임 업무",
  ]);

  // 8. Delete custom list -> confirm dialog -> its task moves safely into 개인 list!
  await researchCard.getByRole("button", { name: "연구 활동 목록 더보기" }).click();
  await researchCard.getByRole("button", { name: "목록 삭제" }).click();
  const confirm = page.getByRole("alertdialog");
  await expect(confirm).toBeVisible();
  await expect(confirm).toContainText("개인");
  await confirm.getByRole("button", { name: "삭제", exact: true }).click();
  await expect(confirm).toBeHidden();
  await expect(main.locator(".ep-task-list-card", { hasText: "연구 활동" })).toHaveCount(0);
  await expect(personalCard.getByText("연구 보고서 초안", { exact: true })).toBeVisible();

  // 9. Move personal task from 개인 -> 수업 준비 via detail modal; distributed task has NO move selector.
  await personalCard.getByRole("button", { name: /연구 보고서 초안/ }).click();
  const detailDialog = page.getByRole("dialog", { name: "할 일 상세" });
  await detailDialog.getByLabel("목록 이동").selectOption({ label: "수업 준비" });
  await detailDialog.getByRole("button", { name: "닫기", exact: true }).click();
  await expect(main.locator(".ep-task-list-card", { hasText: "수업 준비" }).getByText("연구 보고서 초안")).toBeVisible();

  await distCard.getByRole("button", { name: /학교 배포 실습 업무/ }).click();
  await expect(page.getByRole("dialog", { name: "할 일 상세" }).getByLabel("목록 이동")).toHaveCount(0);
  await page.keyboard.press("Escape");
});

test("notification settings reflect browser permission and stay below the list on mobile", async ({ page, context }) => {
  await context.grantPermissions(["notifications"]);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/recovery-preview/mobile-access/notifications");
  const settings = page.getByRole("region", { name: "알림 설정" });
  const list = page.locator(".notification-center");
  await expect(settings.getByText("권한 허용됨")).toBeVisible();
  await expect(settings.getByRole("button", { name: "브라우저 알림 사용" })).toHaveCount(0);
  const left = await list.boundingBox();
  const right = await settings.boundingBox();
  expect(right!.x).toBeGreaterThanOrEqual(left!.x + left!.width);
  await page.setViewportSize({ width: 320, height: 844 });
  const top = await list.boundingBox();
  const bottom = await settings.boundingBox();
  expect(bottom!.y).toBeGreaterThanOrEqual(top!.y + top!.height);
  await settings.getByText("브라우저를 닫아도 받는 수업 알림").click();
  await expect(settings.getByRole("button", { name: "서버 알림 상태 확인" })).toBeVisible();
  await settings.getByRole("combobox", { name: "수업 전 안내 시간" }).selectOption("0");
  await expect(settings.getByText("수업 전 안내가 꺼져 있습니다.")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});

test("optimistic completion, rapid consecutive undo, rollback on error, completed restore, and Home <-> My Tasks live sync", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2027-03-02T03:00:00Z"));
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/recovery-preview/operations");

  // 1. On Home ("오늘") widget: unified deadline-sorted list (overdue -> today -> upcoming -> undated), no completed tasks, bottom "+ 할 일 추가"
  const homeTasks = page.locator(".personal-day .my-tasks");
  await expect(homeTasks).toBeVisible();
  const homeTitles = await homeTasks.locator(".ep-task-title").allInnerTexts();
  expect(homeTitles[0]).toBe("학사일정 검토 의견 제출"); // overdue (03-01)
  expect(homeTitles[1]).toBe("오늘 출결 마감 확인"); // today (03-02)
  await expect(homeTasks.getByText("완료한 실습 업무")).toHaveCount(0);
  await expect(homeTasks.locator(".ep-home-tasks-footer").getByRole("button", { name: "할 일 추가" })).toBeVisible();

  // 2. Complete two tasks consecutively on Home -> unified capsule toast with Undo -> Undo restores the second task cleanly!
  await homeTasks.getByRole("checkbox", { name: "학사일정 검토 의견 제출 완료" }).click();
  await homeTasks.getByRole("checkbox", { name: "오늘 출결 마감 확인 완료" }).click();
  const toastEl = page.locator('[data-slot="toast"]');
  await expect(toastEl).toBeVisible();
  await expect(toastEl).toContainText("오늘 출결 마감 확인");
  await expect(toastEl.getByRole("button", { name: "실행 취소" })).toBeVisible();
  await toastEl.getByRole("button", { name: "실행 취소" }).click();
  await expect(homeTasks.getByText("오늘 출결 마감 확인", { exact: true })).toBeVisible();
  await expect(homeTasks.getByText("학사일정 검토 의견 제출", { exact: true })).toHaveCount(0);

  // 3. Switch to My Tasks ("할 일 화면 실습") -> Home completion synced immediately!
  await page.getByRole("button", { name: "할 일 화면 실습", exact: true }).click();
  const tasksPage = page.locator(".ep-tasks-page");
  await expect(tasksPage.locator(".ep-tasks-main").getByText("학사일정 검토 의견 제출")).toHaveCount(0);
  await expect(tasksPage.locator(".ep-tasks-main").getByText("오늘 출결 마감 확인")).toBeVisible();

  // 4. Open 완료 내역 -> restore "학사일정 검토 의견 제출" back to active list!
  await tasksPage.locator(".ep-tasks-sidebar").getByRole("button", { name: /^완료 내역/ }).click();
  await expect(tasksPage.locator(".ep-tasks-main").getByText("학사일정 검토 의견 제출")).toBeVisible();
  await tasksPage.getByRole("checkbox", { name: "학사일정 검토 의견 제출 완료 취소" }).click();
  await tasksPage.locator(".ep-tasks-sidebar").getByRole("button", { name: /^전체/ }).click();
  await expect(tasksPage.locator(".ep-tasks-main").getByText("학사일정 검토 의견 제출")).toBeVisible();

  // 5. Simulate server failure on completion -> task rolls back & unified error toast appears!
  await page.evaluate(() => {
    (window as unknown as { __eduplanTaskFailNext?: boolean }).__eduplanTaskFailNext = true;
  });
  await tasksPage.getByRole("checkbox", { name: "교재 참고 도서 정리 완료" }).click();
  await expect(page.locator('[data-slot="toast"][data-tone="error"]')).toContainText("완료 상태를 저장하지 못했습니다.");
  await expect(tasksPage.locator(".ep-tasks-main").getByText("교재 참고 도서 정리", { exact: true })).toBeVisible();
});

test("mobile tasks screen without distribution permission hides distributed add button and keeps zero overflow at 320px", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("eduplan-text-size", "large"));
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto("/recovery-preview/mobile-access/tasks");
  const tasks = page.getByRole("region", { name: "나의 할 일" });
  const picker = tasks.locator(".ep-tasks-mobile-picker");
  await expect(picker).toBeVisible();
  await expect(picker).toContainText("전체");
  // Empty directory -> no school distribution permission -> distributed list has NO "+ 할 일 추가"
  const distCard = tasks.locator('[data-list-kind="distributed"]');
  await expect(distCard.getByRole("button", { name: "할 일 추가" })).toHaveCount(0);
  // Personal list DOES have bottom "+ 할 일 추가"
  const personalCard = tasks.locator('[data-list-kind="personal"]');
  const addBtn = personalCard.getByRole("button", { name: "할 일 추가" });
  await expect(addBtn).toBeVisible();
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(321);
  await addBtn.click();
  await expect(page.getByRole("dialog", { name: "개인 할 일 추가" })).toBeVisible();
});
