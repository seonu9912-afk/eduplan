import {test,expect} from "@playwright/test";
for(const width of [1440])test(`staff directory at ${width}px`,async({page})=>{
 await page.setViewportSize({width,height:900});
 await page.goto("/recovery-preview/operations");
 await page.getByRole("button",{name:"교원·수급",exact:true}).click();
 const directory=page.locator(".staffing-directory");
 await expect(directory).toBeVisible();
 const search=directory.getByRole("searchbox",{name:"교원 검색"});
 const toggle=directory.getByRole("button",{name:"검색 필터",exact:true});
 const panel=directory.getByRole("group",{name:"검색 필터 조건",exact:true});
 const count=directory.locator(".staffing-result-count");
 const rows=directory.getByRole("table",{name:"학년도별 교원 명부"}).locator("tbody tr");
 await expect(rows.first()).toBeVisible();
 const total=await rows.count();
 expect(total).toBeGreaterThan(1);
 await expect(count).toHaveText(`${total}명 / ${total}명`);

 // The acceptance fixture has exactly one connected account: 김국어.
 await toggle.click();
 await expect(panel).toBeVisible();
 const connected=panel.getByRole("button",{name:"계정 연결",exact:true});
 await connected.click();
 await expect(connected).toHaveAttribute("aria-pressed","true");
 await expect(count).toHaveText(`1명 / ${total}명`);
 await expect(rows).toHaveCount(1);
 await expect(rows.first()).toContainText("김국어");
 const tag=directory.getByRole("button",{name:"계정: 계정 연결 필터 해제",exact:true});
 await expect(tag).toBeVisible();
 await page.keyboard.press("Escape");
 await expect(panel).toHaveCount(0);
 await expect(toggle).toBeFocused();
 await tag.click();
 await expect(tag).toHaveCount(0);
 await expect(rows).toHaveCount(total);

 // Text search combines with filters. Reset clears filters, not the query.
 await search.fill("없는이름123");
 await expect(directory.getByRole("heading",{name:"조건에 맞는 교원이 없습니다."})).toBeVisible();
 await expect(directory.getByRole("table",{name:"학년도별 교원 명부"})).toHaveCount(0);
 await toggle.click();
 await connected.click();
 await expect(count).toHaveText(`0명 / ${total}명`);
 await panel.getByRole("button",{name:"초기화",exact:true}).click();
 await expect(connected).toHaveAttribute("aria-pressed","false");
 await expect(tag).toHaveCount(0);
 await expect(search).toHaveValue("없는이름123");
 await expect(count).toHaveText(`0명 / ${total}명`);
 await panel.getByRole("button",{name:"필터 닫기",exact:true}).click();
 await expect(panel).toHaveCount(0);
 await toggle.click();
 await connected.click();
 await page.keyboard.press("Escape");
 await directory.getByRole("button",{name:"검색 조건 초기화",exact:true}).click();
 await expect(search).toHaveValue("");
 await expect(search).toBeFocused();
 await expect(tag).toHaveCount(0);
 await expect(rows).toHaveCount(total);
 await expect(rows.first()).toBeVisible();
 await expect(count).toHaveText(`${total}명 / ${total}명`);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width+1);
});

test("a staffing save acknowledges only the submitted scenario", async ({ page }) => {
  await page.goto("/recovery-preview/operations");
  await page.getByRole("button", { name: "교원·수급", exact: true }).click();
  await page.getByRole("button", { name: "4. 교원 수급", exact: true }).click();
  const name = page.getByRole("textbox", { name: "편성안 이름" });
  const save = page.getByRole("button", { name: "가상안 저장", exact: true });
  await name.fill("국어 4명");
  // The rehearsal store responds on the next microtask. Edit in the same
  // browser task to reproduce input arriving before that response.
  await save.evaluate((button) => {
    const input = document.querySelector<HTMLInputElement>('input[aria-label="편성안 이름"]')!;
    if (!(button instanceof HTMLButtonElement)) throw Error("Missing save button");
    button.click();
    input.setRangeText("국어 5명", 0, input.value.length);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await expect(page.getByText(/저장 중에 수정한 내용/)).toBeVisible();
  await expect(name).toHaveValue("국어 5명");
  await expect(save).toBeEnabled();
  await save.click();
  await expect(save).toBeDisabled();
  const versions = page.getByRole("combobox", { name: "저장안 비교" });
  await expect(versions.locator("option")).toHaveText(["선택", "국어 5명", "국어 4명"]);
});

test("staff assignments identify the class and department and skip unusable forms", async ({ page }) => {
  await page.setViewportSize({ width: 768, height: 900 });
  await page.goto("/recovery-preview/mobile-access/teachers");
  await page.getByRole("button", { name: /조직·업무 편성/ }).click();
  await expect(page.getByRole("button", { name: "부서·업무 배정" })).toBeDisabled();
  await page.getByRole("button", { name: "교직원 명부 보기" }).click();
  await expect(page.getByRole("searchbox", { name: "교원 검색" })).toBeVisible();
  await page.getByRole("button", { name: /담임 배정/ }).click();
  const assign = page.getByRole("button", { name: "1학년 1반 담임 배정", exact: true });
  await expect(assign).toBeDisabled();
  await page.goto("/recovery-preview/operations");
  await page.getByRole("button", { name: "교원·수급", exact: true }).click();
  await page.getByRole("button", { name: /조직·업무 편성/ }).click();
  await page.getByRole("button", { name: "교육과정부 교원 배정" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByLabel("소속 부서")).toHaveValue("교육과정부");
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await page.getByRole("button", { name: "3. 담임 배정", exact: true }).click();
  await assign.click();
  await expect(dialog.getByText("1학년 1반", { exact: true })).toBeVisible();
  await expect(dialog.getByRole("combobox", { name: "교원" }).locator("option")).toHaveCount(20);
});

test("the permission shortcut opens the editable area and keeps filtering separate from grants", async ({ page }) => {
  await page.setViewportSize({ width: 768, height: 900 });
  await page.goto("/recovery-preview/operations#permission-matrix-title");
  await page.getByRole("button", { name: "교원·수급", exact: true }).click();
  await page.getByRole("button", { name: /계정·권한/ }).click();
  const title = page.getByRole("heading", { name: "가입 계정", exact: true });
  const invite = page.getByRole("button", { name: "가입 초대" });
  const a = (await title.boundingBox())!;
  const b = (await invite.boundingBox())!;
  expect(Math.abs(a.y + a.height / 2 - b.y - b.height / 2)).toBeLessThan(2);
  const permissions = page.getByRole("region", { name: "업무별 편집 권한", exact: true });
  await expect(permissions).toBeVisible();
  const domain = permissions.getByRole("button", { name: /교육과정/ });
  await domain.click();
  await expect(domain).toHaveAttribute("aria-pressed", "true");
  await expect(permissions.getByLabel("업무 권한 필터")).toHaveValue("curriculum");
  await expect(permissions.getByRole("table")).toHaveCount(0);
  await permissions.getByRole("button", { name: "검색 조건 초기화" }).click();
  const search = permissions.getByRole("searchbox");
  await expect(search).toBeFocused();
  await search.fill("없음");
  await permissions.getByRole("button", { name: "구성원 검색 지우기" }).click();
  await expect(search).toBeFocused();
  await expect(permissions.getByRole("checkbox")).toHaveCount(6);
  await expect(permissions.locator("input:checked")).toHaveCount(0);
});
