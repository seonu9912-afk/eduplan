import JSZip from "jszip";
import { readFile } from "node:fs/promises";
import { expect,test,type Locator } from "@playwright/test";
const route="/recovery-preview/editor-verification";
const dates=["8/23~8/27","8/30~9/3","9/6~9/10","9/13~9/17","9/20~9/24","9/27~10/1","10/4~10/8","10/11~10/15",
  "10/18~10/22","10/25~10/29","11/1~11/5","11/8~11/12","11/15~11/19","11/22~11/26","11/29~12/3","12/6~12/10",
  "12/13~12/17","12/20~12/24","12/27~1/2","2/7~2/11","2/14~2/18"];
const quote=(v:string)=>/["\n\t]/.test(v)?'"'+v.replaceAll('"','""')+'"':v;
const rows=dates.map((date,i)=>[
  date.split("/")[0],String(i+1),date,i<5?"3. 읽기의 즐거움":i<12?"1. 다른 사람과 소통하기":"2. 표현의 힘",
  i===20?"전 성취기준":i===19?"":i<5?"[9국02-01]\n[9국02-02]":"9국02-02",
  "근거의 타당성",'서로 다른 작품을 비교한다.\n인용: "함께 읽기"',
  "관찰·동료 피드백",i>=2&&i<=7?"작품 비교 발표":"",
  ["개학식","","","", "추석","","재량휴업일"][i]??(i===18?"방학식":i===20?"졸업·종업식":""),
].map(quote).join("\t")).join("\r\n");
async function paste(cell:Locator,text:string){
  await cell.focus();
  await cell.evaluate((el,text)=>{
    const data=new DataTransfer();data.setData("text/plain",text);
    el.dispatchEvent(new ClipboardEvent("paste",{bubbles:true,cancelable:true,clipboardData:data}));
  },text);
}

test("a 21-week imported Korean plan preserves references, multiline content, dates and edit history",async({page})=>{
  const posts:string[]=[];page.on("request",r=>{if(r.method()==="POST")posts.push(r.url());});
  await page.goto(route);
  const table=page.locator(".dt-grid");
  const cell=(r:number,c:number)=>table.locator(`td[data-dt-row="${r}"][data-dt-column="${c}"]`);
  await expect(page.getByText("학교 배부 양식 v1",{exact:false})).toBeVisible();
  await expect(page.getByRole("button",{name:"열 구성 편집"})).toHaveCount(0);
  await expect(page.getByRole("button",{name:"＋ 행 추가"})).toHaveCount(0);
  await paste(cell(0,0),rows);
  await expect(table.locator("tbody tr")).toHaveCount(21);
  await expect(cell(0,4)).toContainText("맥락에 비추어 글의 의미를 설명한다.");
  await expect(cell(0,4)).toContainText("표현 효과를 근거와 함께 설명한다.");
  await expect(cell(20,4)).toContainText("전 성취기준");
  await expect(cell(0,6)).toContainText('인용: "함께 읽기"');
  await expect(cell(1,2)).toContainText("08/30~09/03");
  await expect(cell(18,2)).toHaveAttribute("title",/2028-01-02/);
  await expect(cell(19,2)).toHaveAttribute("title",/2028-02-07/);
  await cell(0,3).focus();
  await page.keyboard.press("Control+Enter");
  await expect(table.locator("tbody tr")).toHaveCount(22);
  await page.keyboard.press("Control+z");
  await expect(table.locator("tbody tr")).toHaveCount(21);
  await cell(0,3).focus();
  await page.keyboard.press("F2");
  const edit=cell(0,3).getByRole("textbox");
  await expect(edit).toBeFocused();
  await edit.fill("취소할 변경");
  await page.keyboard.press("Escape");
  await expect(cell(0,3)).toContainText("읽기의 즐거움");
  await page.keyboard.press("F2");
  const cdp=await page.context().newCDPSession(page);
  await cdp.send("Input.imeSetComposition",{text:"한글",selectionStart:2,selectionEnd:2});
  await cdp.send("Input.insertText",{text:"한글"});
  await expect(edit).toHaveValue(/한글/);
  await edit.blur();
  await page.getByRole("button",{name:"실행 취소"}).click();
  await expect(cell(0,3)).toContainText("읽기의 즐거움");
  await page.getByRole("button",{name:"다시 실행"}).click();
  await expect(cell(0,3)).toContainText("한글");
  await cell(0,8).focus();await page.keyboard.press("F2");
  await cell(0,8).getByRole("button",{name:"평가계획 연결"}).click();
  const panel=page.getByRole("complementary",{name:"평가계획 연결"});
  await panel.getByRole("checkbox",{name:/작품 비교 발표/}).check();
  await panel.getByRole("button",{name:/적용 \(1\)/}).click();
  await cell(0,4).focus();
  await expect(cell(0,8)).toContainText("작품 비교 발표");
  await page.keyboard.press("F2");
  await expect(page.getByRole("listbox").getByRole("option",{selected:true})).toHaveCount(2);
  await page.getByRole("button",{name:"성취기준 선택",exact:true}).click();
  const standards=page.getByRole("complementary",{name:"성취기준 선택"});
  await expect(standards).toContainText("맥락에 비추어 글의 의미를 설명한다.");
  await standards.getByRole("button",{name:/선택 완료/}).click();
  await page.getByRole("button",{name:"저장",exact:true}).click();
  await expect(page.getByText("저장 v1",{exact:false})).toBeVisible();
  await page.reload();
  await expect(table.locator("tbody tr")).toHaveCount(21);
  await expect(cell(0,3)).toContainText("한글");
  await expect(cell(0,8)).toContainText("작품 비교 발표");
  expect(posts).toEqual([]);
});

test("the 21-week saved document reopens, keeps its prepared report, and produces PDF and editable HWPX",async({page},testInfo)=>{
  await page.goto(route);
  const table=page.locator(".dt-grid");
  const cell=(r:number,c:number)=>table.locator(`td[data-dt-row="${r}"][data-dt-column="${c}"]`);
  await paste(cell(0,0),rows);
  await paste(cell(0,9),"독서 활동 안내\n독서 활동 안내");
  await page.keyboard.press("Shift+ArrowDown");
  await page.getByRole("button", {name:"셀 병합 및 해제"}).click();
  await page.getByRole("button",{name:"세로 병합",exact:true}).click();
  await expect(page.getByText("서로 다른 값은 병합하지 않아요.",{exact:false})).toBeVisible();
  await expect(cell(1,9)).toContainText("독서 활동 안내");
  await cell(1,9).focus();
  await page.keyboard.press("Escape");
  const unit=cell(0,3);
  await unit.focus();
  for(let i=0;i<4;i++)await page.keyboard.press("Shift+ArrowDown");
  await page.getByRole("button", {name:"셀 병합 및 해제"}).click();
  await page.getByRole("button",{name:"세로 병합",exact:true}).click();
  await page.getByRole("button",{name:"굵게",exact:true}).click();
  await page.getByRole("button", {name:"가로 정렬"}).click();
  await page.getByRole("button", {name:"가운데 정렬", exact:true}).click();
  await expect(unit).toHaveAttribute("rowspan","5");
  await page.getByRole("button",{name:"실행 취소",exact:true}).click();
  await expect(unit).toHaveCSS("text-align","left");
  await page.getByRole("button",{name:"다시 실행",exact:true}).click();
  await expect(unit).toHaveCSS("text-align","center");
  await page.getByRole("button",{name:"21행 선택",exact:true}).click({button:"right"});
  await page.getByRole("button",{name:"위로 이동",exact:true}).click();
  await expect(cell(19,9)).toContainText("졸업·종업식");
  await page.getByRole("button",{name:"실행 취소",exact:true}).click();
  await expect(cell(20,9)).toContainText("졸업·종업식");
  await page.getByRole("button",{name:"저장",exact:true}).click();
  await expect(page.getByText("저장 v1",{exact:false})).toBeVisible();
  await page.reload();
  await expect(unit).toHaveAttribute("rowspan","5");
  await page.getByRole("button",{name:"가상 검토·출력"}).click();
  const report=page.locator(".teaching-report-preview");
  await expect(report.getByRole("columnheader",{name:"수업-평가 계획",exact:true})).toHaveAttribute("colspan","4");
  await expect(report.getByText("3. 읽기의 즐거움",{exact:true})).toHaveAttribute("rowspan","5");
  await expect(report.getByRole("table").filter({has:page.getByRole("columnheader",{name:"수업-평가 계획",exact:true})}).locator("tbody tr")).toHaveCount(21);
  await expect(report).toContainText("맥락에 비추어 글의 의미를 설명한다.");
  await expect(report).toContainText("작품 비교 발표");
  await expect(report).toContainText("졸업·종업식");
  await expect(cell(0,9).locator(".dt-cross-curricular")).toHaveText("가상 주제: 민주시민교육");
  await expect(report).toContainText("가상 주제: 민주시민교육");

  await paste(cell(20,3),"저장하지 않은 수정");
  await expect(cell(20,3)).toContainText("저장하지 않은 수정");
  await expect(report).not.toContainText("저장하지 않은 수정");
  const downloadEvent=page.waitForEvent("download");
  await page.getByRole("button",{name:"가상 HWPX 다운로드"}).click();
  const download=await downloadEvent;
  const hwpxPath=testInfo.outputPath("korean-21-weeks.hwpx");
  await download.saveAs(hwpxPath);
  const hwpx=await JSZip.loadAsync(await readFile(hwpxPath));
  const xml=await hwpx.file("Contents/section0.xml")!.async("string");
  expect(xml).toContain('colSpan="1" rowSpan="5"');
  expect(xml).toContain('colSpan="4" rowSpan="1"');
  expect(xml).toContain('인용: &quot;함께 읽기&quot;');
  expect(xml).toContain("졸업·종업식");
  expect(xml).toContain("가상 주제: 민주시민교육");
  expect(xml).not.toContain("저장하지 않은 수정");
  await testInfo.attach("editable-hwpx",{path:hwpxPath,contentType:"application/hwp+zip"});

  const popupEvent=page.waitForEvent("popup");
  await page.getByRole("button",{name:"가상 인쇄 미리보기"}).click();
  const print=await popupEvent;
  await expect(print.locator("main table").filter({has:print.getByRole("columnheader",{name:"수업-평가 계획",exact:true})}).locator("tbody tr")).toHaveCount(21);
  await expect(print.locator("main")).toContainText('인용: "함께 읽기"');
  await expect(print.locator("main")).toContainText("가상 주제: 민주시민교육");
  await print.emulateMedia({media:"print"});
  await expect(print.locator(".toolbar")).toBeHidden();
  const pdfPath=testInfo.outputPath("korean-21-weeks.pdf");
  const pdf=await print.pdf({path:pdfPath,preferCSSPageSize:true,printBackground:true});
  expect(pdf.subarray(0,5).toString()).toBe("%PDF-");
  const mediaBox=pdf.toString("latin1").match(/\/MediaBox\s*\[0 0 ([\d.]+) ([\d.]+)\]/);
  expect(mediaBox).not.toBeNull();
  expect(Number(mediaBox?.[1])).toBeGreaterThan(Number(mediaBox?.[2]));
  await testInfo.attach("landscape-pdf",{path:pdfPath,contentType:"application/pdf"});
});

test("mobile touch edits and adds a row without a permanent desktop add button",async({browser})=>{
  const ctx=await browser.newContext({hasTouch:true,isMobile:true,viewport:{width:390,height:844}});
  try{
    const page=await ctx.newPage();await page.goto(route);
    const cell=page.locator('td[data-dt-row="0"][data-dt-column="3"]');
    await cell.tap();
    const textbox=cell.getByRole("textbox");
    await expect(textbox).toBeVisible();
    await textbox.tap();
    await expect(textbox).toBeFocused();
    await textbox.fill("모바일 단원 입력");
    await cell.getByRole("textbox").blur();
    await expect(cell).toContainText("모바일 단원 입력");
    await page.getByRole("button",{name:"새 줄 입력",exact:true}).tap();
    await expect(page.locator(".dt-grid tbody tr")).toHaveCount(2);
  }finally{await ctx.close();}
});

test("authors a task from a lesson cell and saves the whole plan with irregular scores",async({page})=>{
  await page.goto(route+"?plan=1");
  const plan=page.locator(".assessment-doc-layout:visible");
  const tab=(name:string)=>page.getByRole("navigation",{name:"문서 편집 메뉴"}).getByRole("button",{name,exact:true});
  const sheet=page.locator(".op-weeks");
  const paper=page.locator(".assessment-doc-paper:visible");
  const btn=(name:string)=>plan.getByRole("button",{name,exact:true});
  const cell=sheet.locator('td[data-dt-row="0"][data-dt-column="8"]');
  await expect(sheet).toBeVisible();
  await expect(paper).toHaveCount(0);
  await cell.focus();await page.keyboard.press("F2");
  await cell.getByRole("button",{name:"평가계획 연결"}).click();
  const panel=page.getByRole("complementary",{name:"평가계획 연결"});
  await panel.getByLabel("평가 영역 검색").fill("독서 발표");
  await panel.getByRole("button",{name:"입력한 이름으로 과제 만들고 연결"}).click();
  await tab("평가계획").click();
  await expect(sheet).toBeHidden();
  await expect(paper).toBeVisible();
  await expect(btn("과제 상세 편집")).toHaveCount(0);
  await page.getByRole("navigation",{name:"평가계획 문서 목차"}).getByRole("button",{name:/평가 종류와 반영 비율/}).click();
  await expect(plan.getByLabel("평가과제 1 이름")).toHaveValue("독서 발표");
  await plan.getByLabel("평가과제 1 이름").fill("독서 토론");
  await plan.getByLabel("평가과제 1 반영 비율",{exact:true}).fill("80");
  await expect(plan.locator(".doc-ratio-summary")).toContainText("합계 80%");
  await expect(plan.locator(".doc-ratio-summary")).toHaveAttribute("data-alert","true");
  await plan.getByLabel("평가과제 1 반영 비율",{exact:true}).fill("100");
  await plan.getByLabel("평가과제 1 만점",{exact:true}).fill("40");
  await plan.getByLabel("평가과제 1 평가 시기",{exact:true}).fill("수시");
  await tab("교수학습계획").click();
  await expect(cell).toContainText("독서 토론");
  await cell.getByRole("button",{name:/★ 독서 토론/}).click();
  await expect(plan.locator(".doc-task-block")).toBeFocused();
  await btn("독서 토론 세부 설정").click();
  await page.getByRole("button",{name:"관련 수업 주차 연결",exact:true}).click();
  const dialog=page.getByRole("dialog");
  await expect(dialog.getByRole("checkbox").first()).toBeChecked();
  await dialog.getByRole("button",{name:/주차 연결 적용/}).click();
  const manage=async(name:string,action:string)=>{
    await btn(name+" 관리").click();
    await page.getByRole("button",{name:action,exact:true}).click();
  };
  await manage("독서 토론","과제 복사");
  await expect(plan.getByLabel("평가과제 2 이름")).toHaveValue("독서 토론 (복사)");
  await manage("독서 토론 (복사)","앞으로 이동");
  await expect(plan.getByLabel("평가과제 2 이름")).toHaveValue("독서 토론");
  for(const name of ["독서 토론 (복사)","독서 토론"]){
    await manage(name,"과제 삭제");
    await page.getByRole("alertdialog").locator('[data-slot="alert-dialog-action"]').click();
  }
  await expect(plan.locator(".doc-task-block")).toHaveCount(0);
  await btn("실행 취소").click();
  await expect(plan.locator(".doc-task-block")).toHaveCount(1);
  await btn("실행 취소").click();
  await expect(plan.locator(".doc-task-block")).toHaveCount(2);
  await btn("실행 취소").click();
  await btn("실행 취소").click();
  await expect(plan.locator(".doc-task-block")).toHaveCount(1);
  await expect(plan.getByLabel("평가과제 1 이름")).toHaveValue("독서 토론");
  await btn("평가요소 추가").click();
  await btn("1번 요소 설정").click();
  await page.getByRole("button",{name:"배점 일괄 설정",exact:true}).click();
  await dialog.getByLabel("요소 배점",{exact:true}).fill("40");
  await dialog.getByLabel("수준별 점수").fill("40 / 35 / 24.5 / 10");
  await dialog.getByRole("button",{name:"세부 배점 적용"}).click();
  await plan.getByLabel("1번 요소 평가요소").fill("표현의 적절성");
  await plan.getByLabel("1번 요소 3수준 평가 기준").fill("자기 생각을\n근거와 함께 쓴다.");
  await plan.locator(".doc-task-block .doc-week-chip").first().click();
  await expect(sheet).toBeVisible();
  await expect(page.locator('[id^="lesson-"]').first()).toBeFocused();
  await tab("평가계획").click();
  await page.getByRole("navigation",{name:"평가계획 문서 목차"}).getByRole("button",{name:/1. 독서 토론/}).click();
  await expect(plan.getByLabel("1번 요소 3수준 배점")).toHaveValue("24.5");
  await page.getByRole("button",{name:"가상 평가계획 저장"}).click();
  await expect(page.getByText("주차표와 평가계획을 함께 저장했습니다.")).toBeVisible();
  await page.reload();
  await expect(cell).toContainText("독서 토론");
  await tab("평가계획").click();
  await expect(plan.getByLabel("1번 요소 3수준 평가 기준")).toHaveValue("자기 생각을\n근거와 함께 쓴다.");
  await expect(plan.getByLabel("1번 요소 3수준 배점")).toHaveValue("24.5");
  await expect(plan.locator(".doc-task-block .doc-rubric-min-cell strong")).toHaveText("10");
});
