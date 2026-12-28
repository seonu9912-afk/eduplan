import { expect, test } from "@playwright/test";

test.describe("unified feedback toast, confirm/alert dialogs, and loading buttons", () => {
  test("capsule toast colors, icons, geometry, wrapping, replacement, priority, and auto-dismiss on PC and mobile", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => {
      if (m.type() === "error") errors.push(m.text());
    });

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/recovery-preview/design");

    const cases = [
      { button: "성공 토스트", tone: "success", role: "status", text: "저장되었습니다.", bg: "rgb(50, 129, 93)", icon: /lucide-circle-check/ },
      { button: "안내 토스트", tone: "info", role: "status", text: "변경 사항이 없습니다.", bg: "rgb(69, 111, 174)", icon: /lucide-info/ },
      { button: "경고 토스트", tone: "warning", role: "alert", text: "필수 항목을 입력해 주세요.", bg: "rgb(155, 106, 40)", icon: /lucide-triangle-alert/ },
      { button: "오류 토스트", tone: "error", role: "alert", text: "자료를 저장하지 못했습니다.", bg: "rgb(185, 78, 84)", icon: /lucide-circle-x/ },
    ] as const;

    for (const item of cases) {
      await page.getByRole("button", { name: item.button, exact: true }).click();
      const toast = page.locator('[data-slot="toast"]');
      await expect(toast).toHaveCount(1);
      await expect(toast).toHaveAttribute("data-tone", item.tone);
      await expect(toast).toHaveAttribute("role", item.role);
      await expect(toast).toContainText(item.text);
      await expect(toast.locator("button")).toHaveCount(0);
      await expect(toast.locator("progress")).toHaveCount(0);
      await expect(toast.locator("svg")).toHaveClass(item.icon);

      await expect.poll(async () => toast.evaluate((el) => window.innerHeight - el.getBoundingClientRect().bottom)).toBeGreaterThanOrEqual(22);
      const metrics = await toast.evaluate((el) => {
        const style = getComputedStyle(el);
        const rect = el.getBoundingClientRect();
        return {
          bg: style.backgroundColor,
          color: style.color,
          radius: style.borderTopLeftRadius,
          height: rect.height,
          width: rect.width,
          centerOffset: Math.abs((rect.left + rect.right) / 2 - document.body.clientWidth / 2),
          bottomGap: window.innerHeight - rect.bottom,
        };
      });
      expect(metrics.bg).toBe(item.bg);
      expect(metrics.color).toBe("rgb(255, 255, 255)");
      expect(metrics.radius).toBe("9999px");
      expect(metrics.height).toBeGreaterThanOrEqual(38);
      expect(metrics.height).toBeLessThanOrEqual(46);
      expect(metrics.width).toBeLessThan(360);
      expect(metrics.centerOffset).toBeLessThanOrEqual(2);
      expect(metrics.bottomGap).toBeGreaterThanOrEqual(22);
      expect(metrics.bottomGap).toBeLessThanOrEqual(26);
    }

    // Priority: while error toast is open, clicking routine success toast must NOT overwrite it.
    await page.getByRole("button", { name: "성공 토스트", exact: true }).click();
    await expect(page.locator('[data-slot="toast"]')).toHaveAttribute("data-tone", "error");
    await expect(page.locator('[data-slot="toast"]')).toContainText("자료를 저장하지 못했습니다.");

    // Auto-dismiss: error toast disappears automatically after 5s (+ exit animation).
    await expect(page.locator('[data-slot="toast"]')).toHaveCount(0, { timeout: 6500 });

    // Long message wraps cleanly without exceeding max width, and auto-dismisses after 3s.
    await page.getByRole("button", { name: "긴 메시지 토스트", exact: true }).click();
    const longToast = page.locator('[data-slot="toast"]');
    await expect(longToast).toBeVisible();
    const longBox = await longToast.boundingBox();
    expect(longBox!.width).toBeLessThanOrEqual(442);
    expect(longBox!.height).toBeGreaterThan(44);
    await expect(longToast).toHaveCount(0, { timeout: 4500 });

    // Mobile positioning: bottom-center, sitting above mobile bottom navigation with ~16px gap.
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByRole("button", { name: "성공 토스트", exact: true }).click();
    const mobileToast = page.locator('[data-slot="toast"]');
    await expect(mobileToast).toBeVisible();
    const mobileNav = page.locator(".mobile-bottom-nav");
    await expect.poll(async () => {
      const [tb, nb] = await Promise.all([mobileToast.boundingBox(), mobileNav.boundingBox()]);
      return nb!.y - (tb!.y + tb!.height);
    }).toBeGreaterThanOrEqual(14);
    const [toastBox, navBox] = await Promise.all([
      mobileToast.boundingBox(),
      mobileNav.boundingBox(),
    ]);
    expect(Math.abs(toastBox!.x + toastBox!.width / 2 - 195)).toBeLessThanOrEqual(2);
    const gapAboveNav = navBox!.y - (toastBox!.y + toastBox!.height);
    expect(gapAboveNav).toBeGreaterThanOrEqual(14);
    expect(gapAboveNav).toBeLessThanOrEqual(20);
    await expect(mobileToast).toHaveCount(0, { timeout: 4500 });

    expect(errors).toEqual([]);
  });

  test("unified ConfirmDialog (normal & destructive), AlertDialog, safe focus, ESC behavior, and zero-shift loading button", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/recovery-preview/design");

    // 1. Destructive ConfirmDialog: centered white card, safe initial focus on Cancel, ESC cancels safely.
    const destructiveTrigger = page.getByRole("button", { name: "위험 확인 팝업", exact: true });
    await destructiveTrigger.click();
    const dialog = page.getByRole("alertdialog");
    await expect(dialog).toBeVisible();
    const cancelBtn = dialog.locator('[data-slot="alert-dialog-cancel"]');
    const confirmBtn = dialog.locator('[data-slot="alert-dialog-action"]');
    await expect(cancelBtn).toBeFocused();
    await expect(confirmBtn).toHaveAttribute("data-variant", "destructive");
    await expect(confirmBtn).toHaveCSS("background-color", "rgb(185, 78, 84)");

    const box = await dialog.boundingBox();
    const bodyWidth = await page.evaluate(() => document.body.clientWidth);
    expect(box!.width).toBeGreaterThanOrEqual(310);
    expect(box!.width).toBeLessThanOrEqual(360);
    expect(Math.abs(box!.x + box!.width / 2 - bodyWidth / 2)).toBeLessThanOrEqual(4);

    // Pressing Escape cancels without executing destructive action.
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(page.getByText("삭제 확인 취소")).toBeVisible();

    // Confirming executes destructive action and emits success toast.
    await destructiveTrigger.click();
    await expect(dialog).toBeVisible();
    await confirmBtn.click();
    await expect(dialog).toBeHidden();
    await expect(page.locator('[data-slot="toast"]')).toContainText("삭제되었습니다.");

    // 2. AlertDialog: single confirm button only.
    await page.getByRole("button", { name: "안내 팝업", exact: true }).click();
    const alertBox = page.getByRole("alertdialog");
    await expect(alertBox).toBeVisible();
    await expect(alertBox.locator('[data-slot="alert-dialog-cancel"]')).toHaveCount(0);
    await expect(alertBox.locator('[data-slot="alert-dialog-action"]')).toHaveText("확인");
    await alertBox.locator('[data-slot="alert-dialog-action"]').click();
    await expect(alertBox).toBeHidden();

    // 3. Mobile ConfirmDialog stays centered with horizontal margins (not pinned to bottom sheet).
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByRole("button", { name: "일반 확인 팝업", exact: true }).click();
    const mobileConfirm = page.getByRole("alertdialog");
    await expect(mobileConfirm).toBeVisible();
    const mBox = await mobileConfirm.boundingBox();
    expect(mBox!.x).toBeGreaterThanOrEqual(15);
    expect(390 - (mBox!.x + mBox!.width)).toBeGreaterThanOrEqual(15);
    expect(mBox!.y).toBeGreaterThan(100);
    expect(844 - (mBox!.y + mBox!.height)).toBeGreaterThan(100);
    await mobileConfirm.locator('[data-slot="alert-dialog-cancel"]').click();
    await expect(mobileConfirm).toBeHidden();

    // 4. Button loading state keeps exact width & height and prevents duplicate clicks.
    await page.setViewportSize({ width: 1440, height: 900 });
    const pendingBtn = page.getByRole("button", { name: "처리 중 체험", exact: true });
    const before = await pendingBtn.boundingBox();
    await pendingBtn.click();
    await expect(pendingBtn).toBeDisabled();
    await expect(pendingBtn).toHaveAttribute("aria-busy", "true");
    await expect.poll(async () => {
      const during = await pendingBtn.boundingBox();
      return Math.max(Math.abs(during!.width - before!.width), Math.abs(during!.height - before!.height));
    }).toBeLessThanOrEqual(0.5);
    await expect(pendingBtn).toBeEnabled({ timeout: 3000 });
  });

  test("prefers-reduced-motion disables toast and dialog animations cleanly", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/recovery-preview/design");

    await page.getByRole("button", { name: "성공 토스트", exact: true }).click();
    const toast = page.locator('[data-slot="toast"]');
    await expect(toast).toBeVisible();
    await expect(toast).toHaveCSS("animation-name", "none");

    await page.getByRole("button", { name: "일반 확인 팝업", exact: true }).click();
    const dialog = page.getByRole("alertdialog");
    await expect(dialog).toBeVisible();
    await expect(dialog).toHaveCSS("animation-name", "none");
    await dialog.locator('[data-slot="alert-dialog-cancel"]').click();
    await expect(dialog).toBeHidden();
  });
});
