import JSZip from "jszip";
import { readFile } from "node:fs/promises";
import { expect,test } from "@playwright/test";
import { workbookAction, workbookCanvas, workbookCell, workbookPaste } from "./workbook-helpers";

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

test("a 21-week imported Korean plan preserves references, multiline content, dates and edit history",async({page})=>{
  const posts:string[]=[];page.on("request",r=>{if(r.method()==="POST")posts.push(r.url());});
  await page.goto(route);
  const selected=page.getByLabel("선택한 셀 내용");
  await expect(workbookCanvas(page)).toBeVisible();
  await expect(page.getByText("학교 배부 양식 v1",{exact:false})).toBeVisible();
  await expect(page.getByRole("button",{name:"열 구성 편집"})).toHaveCount(0);
  await expect(page.getByRole("button",{name:"＋ 행 추가"})).toHaveCount(0);
  await workbookCell(page,0,1);
  await workbookPaste(page,rows);
  await workbookCell(page,4,1);
  await expect(selected).toContainText("맥락에 비추어 글의 의미를 설명한다.");
  await expect(selected).toContainText("표현 효과를 근거와 함께 설명한다.");
  await workbookCell(page,4,21);
  await expect(selected).toContainText("전 성취기준");
  await workbookCell(page,6,1);
  await expect(selected).toContainText('인용: "함께 읽기"');
  await workbookCell(page,2,2);
  await expect(selected).toContainText("2027-08-30 ~ 2027-09-03");
  await workbookAction(page,"행 추가");
  await expect(page.getByLabel("선택 범위",{exact:true})).toHaveText("A24");
  await workbookCanvas(page).press("Control+z");
  await workbookCell(page,3,1);
  await expect(selected).toContainText("읽기의 즐거움");
  await workbookAction(page,"셀 상세");
  const cellDialog=page.getByRole("dialog");
  await cellDialog.getByRole("textbox").fill("취소할 변경");
  await page.keyboard.press("Escape");
  const discard=page.getByRole("alertdialog");
  if(await discard.isVisible().catch(()=>false)){
    await discard.locator('[data-slot="alert-dialog-action"]').click();
  }
  await expect(cellDialog).toBeHidden();
  await expect(selected).toContainText("읽기의 즐거움");
  await workbookPaste(page,"한글");
  await expect(selected).toContainText("한글");
  await workbookCanvas(page).press("Control+z");
  await expect(selected).toContainText("읽기의 즐거움");
  await workbookCanvas(page).press("Control+y");
  await expect(selected).toContainText("한글");
  await workbookCell(page,8,1);
  await workbookAction(page,"셀 상세");
  await page.getByRole("button",{name:"평가계획 연결"}).click();
  const panel=page.getByRole("dialog",{name:"평가계획 연결"});
  await panel.getByRole("checkbox",{name:/작품 비교 발표/}).check();
  await panel.getByRole("button",{name:/적용 \(1\)/}).click();
  await expect(panel).toBeHidden();
  await page.keyboard.press("Escape");
  await expect(selected).toContainText("작품 비교 발표");
  await workbookCell(page,4,1);
  await workbookAction(page,"셀 상세");
  await page.getByRole("button",{name:"성취기준 선택",exact:true}).click();
  const standards=page.getByRole("dialog",{name:"성취기준 선택"});
  await expect(standards).toContainText("맥락에 비추어 글의 의미를 설명한다.");
  await standards.getByRole("button",{name:/선택 완료/}).click();
  await expect(standards).toBeHidden();
  await page.keyboard.press("Escape");
  await page.getByRole("button",{name:"저장",exact:true}).click();
  await expect(page.getByText("저장 v1",{exact:false})).toBeVisible();
  await page.reload();
  await expect(workbookCanvas(page)).toBeVisible();
  await workbookCell(page,3,1);
  await expect(selected).toContainText("한글");
  await workbookCell(page,8,1);
  await expect(selected).toContainText("작품 비교 발표");
  await workbookCell(page,4,21);
  await expect(selected).toContainText("전 성취기준");
  expect(posts).toEqual([]);
});

test("the 21-week saved document reopens, keeps its prepared report, and produces PDF and editable HWPX",async({page},testInfo)=>{
  await page.goto(route);
  const canvas=workbookCanvas(page);
  const selected=page.getByLabel("선택한 셀 내용");
  await expect(canvas).toBeVisible();
  await workbookCell(page,0,1);
  await workbookPaste(page,rows);
  await workbookCell(page,9,1);
  await workbookPaste(page,"독서 활동 안내\n토론 활동 안내");
  await canvas.press("Shift+ArrowDown");
  await workbookAction(page,"셀 병합·해제");
  await workbookCell(page,9,2);
  await workbookCanvas(page).press("Control+z");
  await workbookCell(page,9,2);
  await expect(selected).toContainText("토론 활동 안내");
  await workbookCell(page,3,1);
  for(let i=0;i<4;i++)await canvas.press("Shift+ArrowDown");
  await expect(page.getByLabel("선택 범위",{exact:true})).toHaveText("D3:D7");
  await workbookAction(page,"셀 병합·해제");
  await page.getByRole("button",{name:"저장",exact:true}).click();
  await expect(page.getByText("저장 v1",{exact:false})).toBeVisible();
  await page.reload();
  await expect(canvas).toBeVisible();
  await workbookCell(page,9,1);
  await workbookAction(page,"셀 상세");
  await expect(page.getByRole("dialog")).toContainText("가상 주제: 민주시민교육");
  await page.keyboard.press("Escape");
  await page.getByRole("button",{name:"가상 검토·출력"}).click();
  const report=page.locator(".teaching-report-preview");
  await expect(report.getByRole("columnheader",{name:"수업-평가 계획",exact:true})).toHaveAttribute("colspan","4");
  await expect(report.getByText("3. 읽기의 즐거움",{exact:true})).toHaveAttribute("rowspan","5");
  await expect(report.getByRole("table").filter({has:page.getByRole("columnheader",{name:"수업-평가 계획",exact:true})}).locator("tbody tr")).toHaveCount(21);
  await expect(report).toContainText("맥락에 비추어 글의 의미를 설명한다.");
  await expect(report).toContainText("작품 비교 발표");
  await expect(report).toContainText("졸업·종업식");
  await expect(report).toContainText("가상 주제: 민주시민교육");

  await workbookCell(page,3,21);
  await workbookPaste(page,"저장하지 않은 수정");
  await expect(selected).toContainText("저장하지 않은 수정");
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
    await expect(workbookCanvas(page)).toBeVisible();
    await workbookCell(page,3,1);
    await workbookAction(page,"셀 상세");
    const dialog=page.getByRole("dialog");
    const textbox=dialog.getByRole("textbox");
    await expect(textbox).toBeVisible();
    await textbox.fill("모바일 단원 입력");
    await dialog.getByRole("button",{name:"적용",exact:true}).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByLabel("선택한 셀 내용")).toContainText("모바일 단원 입력");
    await workbookAction(page,"행 추가");
    await expect(page.getByLabel("선택 범위",{exact:true})).toHaveText("A4");
  }finally{await ctx.close();}
});

test("authors a task from a lesson cell and saves the whole plan with irregular scores",async({page})=>{
  await page.goto(route+"?plan=1");
  const plan=page.locator(".assessment-doc-layout:visible");
  const tab=(name:string)=>page.getByRole("navigation",{name:"문서 편집 메뉴"}).getByRole("button",{name,exact:true});
  const sheet=page.locator(".op-weeks");
  const paper=page.locator(".assessment-doc-paper:visible");
  const btn=(name:string)=>plan.getByRole("button",{name,exact:true});
  await expect(sheet).toBeVisible();
  await expect(workbookCanvas(page)).toBeVisible();
  await expect(paper).toHaveCount(0);
  await workbookCell(page,8,1);
  await workbookAction(page,"셀 상세");
  await page.getByRole("button",{name:"평가계획 연결"}).click();
  const panel=page.getByRole("dialog",{name:"평가계획 연결"});
  await panel.getByLabel("평가 영역 검색").fill("독서 발표");
  await panel.getByRole("button",{name:"입력한 이름으로 과제 만들고 연결"}).click();
  await expect(panel).toBeHidden();
  await page.keyboard.press("Escape");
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
  await workbookCell(page,8,1);
  await expect(page.getByLabel("선택한 셀 내용")).toContainText("독서 토론");
  await workbookAction(page,"셀 상세");
  await page.getByRole("dialog").getByRole("button",{name:/★ 독서 토론/}).first().click();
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
  await expect(workbookCanvas(page)).toBeVisible();
  await tab("평가계획").click();
  await page.getByRole("navigation",{name:"평가계획 문서 목차"}).getByRole("button",{name:/1. 독서 토론/}).click();
  await expect(plan.getByLabel("1번 요소 3수준 배점")).toHaveValue("24.5");
  await page.getByRole("button",{name:"가상 평가계획 저장"}).click();
  await expect(page.getByText("주차표와 평가계획을 함께 저장했습니다.")).toBeVisible();
  await page.reload();
  await workbookCell(page,8,1);
  await expect(page.getByLabel("선택한 셀 내용")).toContainText("독서 토론");
  await tab("평가계획").click();
  await expect(plan.getByLabel("1번 요소 3수준 평가 기준")).toHaveValue("자기 생각을\n근거와 함께 쓴다.");
  await expect(plan.getByLabel("1번 요소 3수준 배점")).toHaveValue("24.5");
  await expect(plan.locator(".doc-task-block .doc-rubric-min-cell strong")).toHaveText("10");
});
