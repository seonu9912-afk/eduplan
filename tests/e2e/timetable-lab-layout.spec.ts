import {test,expect} from "@playwright/test";

// Keep the real workspace selector and the column flex parent. Testing the
// timetable in isolation misses the shared row toolbar's 100% flex basis.
for(const width of [390,1905]){
 test("timetable stage leaves the editor usable at "+width+"px",async({page})=>{
  const height=width===390?850:1090;
  await page.setViewportSize({width,height});
  await page.setContent(`<div class="app-shell">
    <header class="app-header" style="height:82px">EduPlan</header>
    <main class="workspace-content" data-section="lab-staff">
     <div class="workspace-route-content"><section class="lab-shell lab-sheet tt-sheet">
      <header class="lab-title">시간표 편성</header>
      <nav class="ep-management-tabs">${["기본 설정","수업 배당","편성 조건","시간표 편성","시간표 확인","편성 점검"].map(t=>"<button><span>"+t+"</span></button>").join("")}</nav>
      <div class="lab-ribbon" style="height:86px"></div>
      <div class="curriculum-excel"></div><footer class="lab-bottom">편성 현황</footer>
     </section></div>
    </main></div>`);
  await page.addStyleTag({content:"body{margin:0}*{box-sizing:border-box}"});
  for(const path of ["src/app/design-tokens.css","src/components/features/lab/lab-sheet.css","src/app/design-components.css"])
   await page.addStyleTag({path});
  expect(await page.locator(".ep-management-tabs").evaluate(e=>e.clientHeight)).toBeLessThan(height/4);
  expect(await page.locator(".curriculum-excel").evaluate(e=>e.clientHeight)).toBeGreaterThan(height/2);
  expect(await page.locator(".lab-bottom").evaluate(e=>e.getBoundingClientRect().bottom)).toBeLessThanOrEqual(height);
 });
}
