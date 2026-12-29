import { expect, test } from "@playwright/test";

test("custom lists CRUD, reordering, safe delete migration to personal, and permission-gated distributed add", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2027-03-02T03:00:00Z"));
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/recovery-preview/operations");
  await page.getByRole("button", { name: "할 일 화면 실습", exact: true }).click();

  const tasks = page.locator(".ep-tasks-page");
  const sidebar = tasks.locator(".ep-tasks-sidebar");
  const main = tasks.locator(".ep-tasks-main");

  // 1. Removed legacy row arrows and collapsible completed details must not exist; PC 3-col status card shows completion rate.
  await expect(tasks.locator(".task-row-arrow")).toHaveCount(0);
  await expect(tasks.locator("details.ep-task-list-card")).toHaveCount(0);
  await expect(sidebar.getByRole("region", { name: "업무 현황" })).toBeVisible();
  await expect(sidebar.getByRole("button", { name: /^완료 내역/ })).toBeVisible();

  const urgent=main.getByRole("region",{name:"긴급"});
  const normal=main.getByRole("region",{name:"일반"});
  await expect(main.getByRole("button",{name:"업무 배포",exact:true})).toBeVisible();
  await expect(urgent.locator(".ep-task-row",{hasText:"학사일정 검토 의견 제출"}).locator('.ep-task-date[data-tone="overdue"]')).toContainText("3월 1일");
  const today = urgent.locator(".ep-task-row",{hasText:"오늘 출결 마감 확인"});
  await expect(today.locator('.ep-task-date[data-tone="today"]')).toHaveText("오늘");
  await today.getByRole("button",{name:/수동 긴급/}).click();
  await today.getByRole("button",{name:/수동 긴급/}).click();
  await expect(today).toBeVisible();
  const undated = normal.locator(".ep-task-row",{hasText:"교재 참고 도서 정리"});
  await expect(undated).toBeVisible();
  await expect(undated.locator(".ep-task-date")).toHaveCount(0);
  await undated.getByRole("button",{name:/수동 긴급/}).click();
  await urgent.getByRole("button",{name:"교재 참고 도서 정리 수동 긴급 지정"}).click();
  await expect(undated).toBeVisible();
  await expect(normal.getByText("개인 수업 자료 준비")).toBeVisible();

  await sidebar.getByRole("button", { name: "새 목록", exact: true }).click();
  const listDialog = page.getByRole("dialog", { name: "새 목록 만들기" });
  await expect(listDialog).toBeVisible();
  await listDialog.getByLabel("목록 이름").fill("연구 활동");
  await listDialog.getByRole("radio", { name: "연구" }).click();
  await listDialog.getByRole("button", { name: "만들기", exact: true }).click();
  await expect(listDialog).toBeHidden();
  await expect(sidebar.locator(".ep-task-nav-row .ep-task-nav-label")).toHaveText([
    "학교 배포", "개인", "수업 준비", "담임 업무", "연구 활동",
  ]);
  const researchCard=sidebar.locator(".ep-task-nav-row",{hasText:"연구 활동"});
  await researchCard.locator(".ep-task-nav-item").click();
  await main.getByLabel("새 할 일").fill("연구 보고서 초안");
  await main.getByLabel("새 할 일").press("Enter");
  await expect(normal.getByText("연구 보고서 초안",{exact:true})).toBeVisible();
  await researchCard.getByRole("button",{name:"연구 활동 목록 더보기"}).click();
  await researchCard.getByRole("button",{name:"앞으로 이동"}).click();
  await expect(sidebar.locator(".ep-task-nav-row .ep-task-nav-label")).toHaveText([
    "학교 배포", "개인", "수업 준비", "연구 활동", "담임 업무",
  ]);
  await researchCard.getByRole("button",{name:"연구 활동 목록 더보기"}).click();
  await researchCard.getByRole("button",{name:"목록 삭제"}).click();
  const confirm = page.getByRole("alertdialog");
  await expect(confirm).toBeVisible();
  await expect(confirm).toContainText("개인");
  await confirm.getByRole("button", { name: "삭제", exact: true }).click();
  await expect(confirm).toBeHidden();
  await expect(researchCard).toHaveCount(0);
  await sidebar.getByText("개인",{exact:true}).click();
  await normal.getByText("연구 보고서 초안",{exact:true}).click();
  const inlinePanel = main.getByRole("region", { name: "연구 보고서 초안 상세 편집" });
  await expect(inlinePanel).toBeVisible();
  await inlinePanel.getByLabel("목록").selectOption({ label: "수업 준비" });
  await inlinePanel.getByRole("button", { name: "저장", exact: true }).click();
  await expect(normal.getByText("연구 보고서 초안")).toHaveCount(0);
  await sidebar.getByText("수업 준비",{exact:true}).click();
  await expect(normal.getByText("연구 보고서 초안")).toBeVisible();
  await sidebar.getByText("학교 배포",{exact:true}).click();
  await main.getByText("학교 배포 실습 업무",{exact:true}).click();
  const distPanel = main.getByRole("region", { name: "학교 배포 실습 업무 상세 편집" });
  await expect(distPanel).toBeVisible();
  await expect(distPanel.getByLabel("목록")).toHaveCount(0);
  await distPanel.getByRole("button", { name: "상세 패널 닫기" }).click();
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

  // 1. On Home ("오늘") My Tasks widget: unified list preserving source order, no completed tasks
  const homeTasks = page.locator(".hw-my-tasks").first();
  await expect(homeTasks).toBeVisible();
  const homeTitles = await homeTasks.locator(".hw-task-title").allInnerTexts();
  expect(homeTitles).toEqual(expect.arrayContaining(["학사일정 검토 의견 제출","오늘 출결 마감 확인"]));
  await expect(homeTasks.getByText("완료한 실습 업무")).toHaveCount(0);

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
  await expect(tasksPage.locator(".ep-tasks-main").getByText("오늘 출결 마감 확인")).toBeVisible();

  // 4. Open 완료 내역 -> verify synced completion and restore "학사일정 검토 의견 제출" back to active list!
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
  await expect(tasks.getByRole("button",{name:"업무 배포",exact:true})).toHaveCount(0);
  await expect(tasks.getByRole("region",{name:"할 일",exact:true})).toBeVisible();
  await expect(tasks.locator("details.ep-task-list-card")).toHaveCount(0);
  const quickInput = tasks.getByLabel("새 할 일");
  await quickInput.fill("새 개인 업무");
  await expect(quickInput).toHaveValue("새 개인 업무");
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(321);
});

test("the notification sheet shares read state and lazily expands lengthy changes", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/recovery-preview/mobile-access/notifications/feed");
  const bell = page.locator(".header-notification-trigger");
  await expect(bell).toHaveAccessibleName("알림 (2개 읽지 않음)");
  await bell.click();
  const sheet = page.getByRole("dialog", { name: "알림", exact: true });
  await expect(sheet.getByRole("link", { name: "알림 설정" })).toHaveAttribute("href", /#notification-settings$/);
  await expect(sheet.locator(".notification-card")).toHaveCount(2);
  await expect(sheet.locator(".notification-diff")).toHaveCount(0);
  await sheet.getByText("변경 내역 397건", { exact: true }).click();
  await expect(sheet.locator(".notification-diff li")).toHaveCount(30);
  await expect(bell).toHaveAttribute("aria-label", "알림 (1개 읽지 않음)");
  await sheet.getByRole("button", { name: /변경 내역 더 보기/ }).click();
  await expect(sheet.locator(".notification-diff li")).toHaveCount(60);
  await sheet.getByRole("button", { name: "읽지 않음", exact: true }).click();
  await expect(sheet.locator(".notification-card")).toHaveCount(1);
  await sheet.getByRole("button", { name: "모두 읽음" }).click();
  await expect(sheet.locator(".notification-empty")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(sheet).toBeHidden();
  await page.reload();
  await expect(page.locator(".notification-card")).toHaveCount(2);
  await expect(bell).toHaveAccessibleName("알림");
  await page.getByRole("button", { name: "읽지 않음", exact: true }).click();
  await expect(page.locator(".notification-empty")).toBeVisible();
});
