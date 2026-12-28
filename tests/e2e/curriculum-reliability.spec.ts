import { useClassicEditor, enterHours } from "./curriculum-sheet-helpers";
import { test, expect, type Page } from "@playwright/test";
import { Workbook } from "exceljs";
import { curriculumPreviewContext, readCurriculumPreview } from "../../src/app/recovery-preview/curriculum-fixture";
import { type CurriculumDocument, withCell, withScenarioHours } from "../../src/lib/curriculum-design";

test.beforeEach(async ({page})=>useClassicEditor(page));

async function openHours(page:Page){
  await expect(page.getByRole("cell",{name:/^국어 1학년 1학기 (주당 시수|학점)$/})).toBeVisible();
}

// This route only exists in Preview/local rehearsal mode and uses synthetic
// browser storage. Never authenticate against or write to a school backend.
test.beforeEach(async({page,context})=>{
  const saved=Object.fromEntries((["초등학교","중학교","고등학교"] as const).map(school=>{
    const c=curriculumPreviewContext(school);
    const seed = readCurriculumPreview(c, null);
    if (school === "중학교") {
      const korean = c.subjects.find(subject => subject.name === "국어")!;
      seed.document = withScenarioHours(seed.document, korean.id, 1, 1, "weekly", 3);
    }
    return [school,{...seed,planVersion:3,documentVersion:2}];
  }));
  await context.addInitScript(seeds=>{
    for(const [school,document] of Object.entries(seeds)){
      const key="eduplan-curriculum-rehearsal-v1:"+school;
      if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(document));
    }
  },saved);
  await page.goto("/recovery-preview/curriculum");
  await expect(page.getByRole("heading",{name:"교육과정 편성 실습"})).toBeVisible();
  await openHours(page);
});
test("term weeks, direct totals, clipboard and reload keep the same values",async({page})=>{
  const errors:string[]=[];
  page.on("pageerror",error=>errors.push(error.message));
  const first=page.getByRole("cell",{name:"국어 1학년 1학기 주당 시수",exact:true});
  await enterHours(first,"4","Tab");
  await expect(page.getByText("자동 저장 완료",{exact:false})).toBeVisible();
  const weeks = page.getByLabel("1학년 1학기 편성 주수", { exact: true });
  await page.getByRole("button",{name:"1학년 1학기 편성 주수 수정",exact:true}).click();
  await weeks.fill("17");
  await weeks.press("Enter");
  await expect(page.getByText("자동 저장 완료",{exact:false})).toBeVisible();
  const total=page.getByRole("cell",{name:"국어 1학년 1학기 최종 시수",exact:true});
  await expect(total.locator(".dt-display-value")).toHaveText("68");
  await enterHours(total,"55","Tab");
  await expect(page.getByText("자동 저장 완료",{exact:false})).toBeVisible();
  await page.reload();await openHours(page);
  await expect(page.getByRole("button",{name:"1학년 1학기 편성 주수 수정",exact:true})).toHaveText("17주");
  await expect(first.locator(".dt-display-value")).toHaveText("3.2");
  await first.focus();await first.press("Tab"); // A rounded display must not change the stored total.
  await expect(total.locator(".dt-display-value")).toHaveText("55");
  await enterHours(total,"99","Escape");
  await expect(total.locator(".dt-display-value")).toHaveText("55");
  await total.focus();
  // The paired worksheet orders columns as total, weekly average, then next term total.
  await total.evaluate(element=>{
    const data=new DataTransfer();data.setData("text/plain","60\t3.53\t");
    element.dispatchEvent(new ClipboardEvent("paste",{clipboardData:data,bubbles:true,cancelable:true}));
  });
  await expect(total.locator(".dt-display-value")).toHaveText("60");
  await expect(page.getByRole("cell",{name:"국어 1학년 2학기 최종 시수",exact:true}).locator(".dt-display-value")).toHaveText("0");
  await total.press("Tab");
  await expect(page.getByText("자동 저장 완료",{exact:false})).toBeVisible();
  await page.reload();await openHours(page);
  await expect(total.locator(".dt-display-value")).toHaveText("60");
  await expect(page.getByRole("cell",{name:"국어 1학년 2학기 최종 시수",exact:true}).locator(".dt-display-value")).toHaveText("0");
  expect(errors).toEqual([]);
});
test("failed saves retain edits and allow retry",async({page})=>{
  await page.evaluate(()=>{
    const original=Storage.prototype.setItem;
    Storage.prototype.setItem=function(key,value){
      if(key.startsWith("eduplan-curriculum-rehearsal")){
        Storage.prototype.setItem=original;
        throw new Error("simulated storage failure");
      }
      return original.call(this,key,value);
    };
  });
  const input=page.getByRole("cell",{name:"국어 1학년 1학기 주당 시수",exact:true});
  await enterHours(input,"5","Tab");
  await expect(page.locator(".cv2-errors")).toContainText("입력 내용은 유지됩니다");
  await expect(input.locator(".dt-display-value")).toHaveText("5");
  await page.getByRole("button",{name:"저장",exact:true}).click();
  await expect(page.getByText("자동 저장 완료",{exact:false})).toBeVisible();
  await page.reload();await openHours(page);await expect(input.locator(".dt-display-value")).toHaveText("5");
});
test("edits made while saving are saved in the next revision",async({page})=>{
  const one=page.getByRole("cell",{name:"국어 1학년 1학기 주당 시수",exact:true});
  const two=page.getByRole("cell",{name:"국어 1학년 2학기 주당 시수",exact:true});
  await enterHours(one,"4","Tab");
  await page.getByRole("button",{name:"저장",exact:true}).click();
  await enterHours(two,"5","Tab");
  await expect.poll(()=>page.evaluate(()=>{
    const saved = JSON.parse(localStorage.getItem("eduplan-curriculum-rehearsal-v1:중학교") || "{}");
    const hours = saved.document?.cells
      .filter((c:{subjectId:string;grade:number})=>c.grade===1&&c.subjectId==="d1500000-0000-4000-8000-000000000033")
      .map((c:{weekly:number})=>c.weekly);
    return {version: saved.documentVersion, hours};
  })).toEqual({version: 4, hours: [4, 5]});
  await page.reload();await openHours(page);await expect(one.locator(".dt-display-value")).toHaveText("4");await expect(two.locator(".dt-display-value")).toHaveText("5");
});
test("elementary grade six and high-school credits remain editable without middle-school checks",async({page})=>{
  await page.getByLabel("실습 학교급").selectOption("초등학교");await openHours(page);
  const sixth=page.getByRole("cell",{name:"국어 6학년 2학기 주당 시수",exact:true});
  await enterHours(sixth,"2","Tab");
  await expect(page.getByText("자동 저장 완료",{exact:false})).toBeVisible();
  await expect(page.getByRole("button",{name:"국가 기준 비교",exact:true})).toHaveCount(0);
  await expect(sixth.locator(".dt-display-value")).toHaveText("2");
  await expect(page.getByRole("cell",{name:"실과 6학년 2학기 주당 시수",exact:true})).toBeVisible();
  await page.getByLabel("실습 학교급").selectOption("고등학교");await openHours(page);
  const credits=page.getByRole("cell",{name:"국어 1학년 1학기 학점",exact:true});
  await enterHours(credits,"5","Tab");
  await expect(page.getByText("자동 저장 완료",{exact:false})).toBeVisible();
  await expect(credits.locator(".dt-display-value")).toHaveText("5");
  await expect(page.getByRole("cell",{name:"통합과학 1학년 1학기 학점",exact:true}).locator(".dt-display-value")).toHaveText("4");
  await expect(page.getByRole("button",{name:"주당시수 편집",exact:true})).toHaveCount(0);
  await expect(page.locator(".cv5-weeks-settings")).toHaveCount(0);
  await expect(page.getByRole("button",{name:"국가 기준 비교",exact:true})).toHaveCount(0);
  // The isolated worksheet can be resized independently of the app's mobile access guard.
  await page.setViewportSize({width:390,height:844});
  await expect(credits).toBeVisible();
  await enterHours(credits,"6","Tab");
  await expect(page.getByText("자동 저장 완료",{exact:false})).toBeVisible();
  await expect(credits.locator(".dt-display-value")).toHaveText("6");
  await page.screenshot({path:".artifacts/curriculum-high-mobile.png",fullPage:true});
  await page.goto("/recovery-preview/mobile-access/curriculum/manage");
  await expect(page.getByRole("region", { name: "PC 전용 기능" })).toBeVisible();
  await expect(credits).toBeHidden();
});

test("a stale tab retains its edits and requires consent before discarding them",async({page,context})=>{
  const second=await context.newPage();
  await second.goto("/recovery-preview/curriculum");await openHours(second);
  const name="국어 1학년 1학기 주당 시수";
  await expect(second.getByRole("cell",{name,exact:true}).locator(".dt-display-value")).toHaveText("3");
  await enterHours(page.getByRole("cell",{name,exact:true}),"4");
  await expect(page.getByText("자동 저장 완료",{exact:false})).toBeVisible();
  await enterHours(second.getByRole("cell",{name,exact:true}),"5");
  await expect(second.locator(".cv2-errors")).toContainText("다른 창");
  await expect(second.getByRole("cell",{name,exact:true}).locator(".dt-display-value")).toHaveText("5");
  await second.getByRole("button",{name:"최신 저장본 다시 불러오기",exact:true}).click();
  await second.getByRole("alertdialog").locator('[data-slot="alert-dialog-cancel"]').click();
  await expect(second.getByRole("cell",{name,exact:true}).locator(".dt-display-value")).toHaveText("5");
  await second.getByRole("button",{name:"최신 저장본 다시 불러오기",exact:true}).click();
  await second.getByRole("alertdialog").locator('[data-slot="alert-dialog-action"]').click();
  await expect(second.getByRole("cell",{name,exact:true}).locator(".dt-display-value")).toHaveText("4");
  await second.close();
});

async function loadMiddleDraft(page: Page, document: CurriculumDocument) {
  await page.evaluate(data => {
    localStorage.setItem("eduplan-curriculum-rehearsal-v1:중학교", JSON.stringify(data));
  }, { document, planVersion: 3, documentVersion: 2 });
  await page.reload();
  await openHours(page);
}

function worksheet(page: Page) {
  return page.getByRole("region", { name: "교육과정 통합 시수 편성표" });
}

async function reviewCurriculum(page: Page) {
  await page.getByRole("button", { name: "교육과정표 보기", exact: true }).click();
  await expect(worksheet(page).getByRole("table")).toHaveAttribute("data-readonly", "");
}

async function editCurriculum(page: Page) {
  await page.getByRole("button", { name: "편성 화면으로", exact: true }).click();
  await openHours(page);
}

async function downloadCurriculum(page: Page, layout: "현대화 엑셀" | "원본형 엑셀") {
  await reviewCurriculum(page);
  const downloaded = page.waitForEvent("download");
  await page.getByRole("button", { name: layout, exact: true }).click();
  const workbook = new Workbook();
  await workbook.xlsx.readFile(await (await downloaded).path());
  return workbook;
}

test("the full school curriculum remains editable and appears in the Excel download",async({page})=>{
  for(const subject of ["국어","사회","역사","도덕","수학","과학","기술·가정","정보","체육","음악","미술","영어","합창실기","노작원예"]){
    await expect(page.getByRole("cell",{name:subject+" 1학년 1학기 주당 시수",exact:true})).toBeVisible();
  }
  await expect(page.getByRole("cell",{name:"학교스포츠클럽 1학년 1학기 최종 시수",exact:true}).locator(".dt-display-value")).toHaveText("16");
  const science=page.getByRole("cell",{name:"과학 2학년 1학기 주당 시수",exact:true});
  await enterHours(science,"5","Tab");
  await expect(page.getByText("자동 저장 완료",{exact:false})).toBeVisible();
  await page.reload();await openHours(page);await expect(science.locator(".dt-display-value")).toHaveText("5");
  const workbook = await downloadCurriculum(page, "현대화 엑셀");
  const sheet=workbook.getWorksheet("학기별 시수")!;
  const names=sheet.getColumn(2).values;
  for(const name of ["사회","과학","체육","영어","합창실기","학교스포츠클럽"])
    expect(names).toContain(name);
  const scienceRow=names.indexOf("과학");
  expect(sheet.getCell(scienceRow,11).value).toBe(5);
  expect(sheet.getCell(scienceRow,14).value).toBe(80);

  const unified = workbook.getWorksheet("통합 편성표 (3.0)")!;
  const unifiedScience = unified.getColumn(3).values.indexOf("과학");
  expect(unified.getCell(unifiedScience, 13).value).toBe(80);
  expect(unified.getCell(unifiedScience, 14).value).toBe(5);
});

test("creative hours keep term totals and grade filtering preserves worksheet subtotals",async({page})=>{
  const grid = worksheet(page);
  const subjects = grid;
  const creative = grid;
  await expect(grid.locator(".dt-grid")).toBeVisible();

  // The unified worksheet narrows by grade. Its three-year totals must stay fixed.
  const gradeFilter = page.getByRole("group", { name: "학년별 편성 보기" });
  const gradeOne = gradeFilter.getByRole("button", { name: "1학년", exact: true });
  const secondGrade = subjects.getByRole("cell", { name: "국어 2학년 1학기 주당 시수", exact: true });
  const subtotal = subjects.getByRole("row", { name: /^교과 소계/ });
  const referenceValues = subtotal.locator("td:nth-child(-n+6)");
  await expect(referenceValues).toHaveCount(5);
  const totals = await referenceValues.allTextContents();
  await expect(secondGrade).toBeVisible();
  await gradeOne.click();
  await expect(gradeOne).toHaveAttribute("aria-pressed", "true");
  await expect(secondGrade).toBeHidden();
  await expect(subtotal.getByRole("rowheader")).toHaveText("교과 소계");
  await expect(referenceValues).toHaveText(totals);
  await gradeFilter.getByRole("button", { name: "전체", exact: true }).click();
  await expect(secondGrade).toBeVisible();
  await expect(referenceValues).toHaveText(totals);

  const sports=creative.getByRole("cell",{name:"학교스포츠클럽 1학년 1학기 최종 시수",exact:true});
  const sportsSecond=creative.getByRole("cell",{name:"학교스포츠클럽 1학년 2학기 최종 시수",exact:true});
  const sportsWeekly = creative.getByRole("cell", { name: "학교스포츠클럽 1학년 1학기 주당 시수", exact: true });
  await sports.focus();
  await sports.evaluate(element=>{
    const data=new DataTransfer();data.setData("text/plain","20\t1.25\t22");
    element.dispatchEvent(new ClipboardEvent("paste",{clipboardData:data,bubbles:true,cancelable:true}));
  });
  await expect(sports.locator(".dt-display-value")).toHaveText("20");
  await expect(sportsSecond.locator(".dt-display-value")).toHaveText("22");
  await sports.press("ArrowRight");
  await expect(sportsWeekly).toBeFocused();
  await sportsWeekly.press("ArrowRight");
  await expect(sportsSecond).toBeFocused();
  await expect(page.getByText("자동 저장 완료",{exact:false})).toBeVisible();
  await page.reload();await openHours(page);
  await expect(sports.locator(".dt-display-value")).toHaveText("20");
  await expect(sportsSecond.locator(".dt-display-value")).toHaveText("22");
  // Pasting total + weekly leaves the weekly column as the final edit for term one.
  // Switch explicitly to direct totals before changing weeks, as a teacher would.
  await enterHours(sports,"21","Tab");
  await expect(sportsWeekly.locator(".dt-display-value")).toHaveText("1.3");
  await enterHours(sports,"20","Tab");
  await expect(sportsWeekly.locator(".dt-display-value")).toHaveText("1.3");
  const korean=subjects.getByRole("cell",{name:"국어 1학년 1학기 주당 시수",exact:true});
  await enterHours(korean,"4","Tab");
  await expect(page.getByText("자동 저장 완료",{exact:false})).toBeVisible();
  const weeks = page.getByLabel("1학년 1학기 편성 주수", { exact: true });
  await page.getByRole("button",{name:"1학년 1학기 편성 주수 수정",exact:true}).click();
  await weeks.fill("17");
  await weeks.press("Enter");
  await expect(page.getByText("자동 저장 완료",{exact:false})).toBeVisible();
  await expect(sports.locator(".dt-display-value")).toHaveText("20");
  await expect(sportsSecond.locator(".dt-display-value")).toHaveText("22");
  await expect(sportsWeekly.locator(".dt-display-value")).toHaveText("1.2");
  await expect(subjects.getByRole("cell",{name:"국어 1학년 1학기 최종 시수",exact:true}).locator(".dt-display-value")).toHaveText("68");
  await page.reload();await openHours(page);
  await expect(sports.locator(".dt-display-value")).toHaveText("20");
  await expect(sportsSecond.locator(".dt-display-value")).toHaveText("22");
  const workbook = await downloadCurriculum(page, "현대화 엑셀");
  const sheet=workbook.getWorksheet("학기별 시수")!;
  const names=sheet.getColumn(2).values;
  expect(sheet.getCell(names.indexOf("학교스포츠클럽"),6).value).toBe(20);
  expect(sheet.getCell(names.indexOf("학교스포츠클럽"),10).value).toBe(22);
  expect(sheet.getCell(names.indexOf("국어"),6).value).toBe(68);
});

test("choice groups separate offered and student hours without guessing unequal paths",async({page})=>{
  const choir=page.getByRole("cell",{name:"합창실기 1학년 1학기 주당 시수",exact:true});
  const garden=page.getByRole("cell",{name:"노작원예 1학년 1학기 주당 시수",exact:true});
  await enterHours(choir,"1","Tab");
  await enterHours(garden,"1","Tab");
  await expect(page.getByText("자동 저장 완료",{exact:false})).toBeVisible();
  await reviewCurriculum(page);
  const choices=page.getByRole("region",{name:"선택과목군 · 학생 선택 경로"});
  await choices.getByRole("button",{name:"선택과목군 추가"}).click();
  await choices.getByRole("textbox",{name:"선택과목군 이름"}).fill("가상 목공·재봉 대체 택1");
  await choices.getByRole("checkbox",{name:"합창실기",exact:true}).check();
  await choices.getByRole("checkbox",{name:"노작원예",exact:true}).check();
  await choices.getByRole("button",{name:"과목군 생성"}).click();
  await expect(choices.getByText("개설 합계: 32 시간",{exact:true})).toBeVisible();
  await expect(choices.getByText("학생 1인 이수: 16 시간",{exact:true})).toBeVisible();
  await expect(page.getByText("자동 저장 완료",{exact:false})).toBeVisible();
  await page.reload();await openHours(page);
  await reviewCurriculum(page);
  await expect(choices.getByText("학생 1인 이수: 16 시간",{exact:true})).toBeVisible();
  await editCurriculum(page);
  await enterHours(garden,"2","Tab");
  await expect(page.getByText("자동 저장 완료",{exact:false})).toBeVisible();
  await reviewCurriculum(page);
  await expect(choices.getByText("개설 합계: 48 시간",{exact:true})).toBeVisible();
  await expect(choices.getByText("학생 1인 이수: 확인 필요",{exact:true})).toBeVisible();
});

test("the classic Excel download distinguishes free-semester and ordinary changes",async({page})=>{
  const school=curriculumPreviewContext("중학교");
  const seed=readCurriculumPreview(school,null);
  const korean=school.subjects.find(subject=>subject.name==="국어")!;
  const first=withCell(seed.document,korean.id,1,1,cell=>({...cell,weekly:3,manual:4,adjustments:[
    {id:"b31d419d-2c80-4000-8000-00c832b1c001",kind:"일반 편성 조정",hours:2},
    {id:"b31d419d-2c80-4000-8000-00c832b1c002",kind:"자유학기제 시수 조정",hours:-16},
  ]}));
  const document=withCell(first,korean.id,1,2,cell=>({...cell,weekly:3,manual:4,adjustments:[]}));
  await loadMiddleDraft(page, document);
  const workbook = await downloadCurriculum(page, "원본형 엑셀");
  const sheet=workbook.getWorksheet("원본형 편성표")!;
  const row=sheet.getColumn(3).values.indexOf("국어");
  expect(sheet.getCell(row,9).value).toBe(54);
  expect(sheet.getCell(row,13).value).toBe(38);
  expect(sheet.getCell(row,14).value).toBe(-16);
  expect(sheet.getCell(row,11).value).toBe(52);
  expect(sheet.getCell(row,16).value).toBeNull();
  expect(sheet.getCell(row,17).value).toBeNull();

  const details = workbook.getWorksheet("자유학기 상세")!;
  const koreanRow = details.getColumn(2).values.indexOf("국어");
  expect(details.getCell(koreanRow, 5).value).toBe(54);
  expect(details.getCell(koreanRow, 7).value).toBe(-16);
  expect(details.getCell(koreanRow, 8).value).toBe(38);
});

test("school autonomy adjustments are shown separately without inventing planned hours",async({page})=>{
  const school=curriculumPreviewContext("중학교");
  const seed=readCurriculumPreview(school,null);
  const korean=school.subjects.find(subject=>subject.name==="국어")!;
  const document=withCell(seed.document,korean.id,1,1,cell=>({...cell,adjustments:[
    {id:"710e9b29-30ad-4f91-8c26-79fff7fc1974",kind:"학교자율시간 관련 조정",hours:-8},
  ]}));
  await loadMiddleDraft(page, document);
  await reviewCurriculum(page);
  await page.getByRole("button",{name:"교과군 기준·구성 확인"}).click();
  const review=page.getByRole("region",{name:"학교자율시간 편성 내역"});
  await expect(review.getByText("별도 편성 시수: 기록 없음",{exact:true})).toBeVisible();
  await expect(review.getByText("학교자율시간 관련 조정 순증감: -8시간",{exact:true})).toBeVisible();
});

test("the sports club plan shows both semesters and the yearly planned total",async({page})=>{
  const creative = worksheet(page);
  for(const [semester,value] of [[1,"20"],[2,"24"]] as const){
    const field=creative.getByRole("cell",{name:`학교스포츠클럽 1학년 ${semester}학기 최종 시수`,exact:true});
    await enterHours(field,value,"Tab");
  }
  await expect(page.getByText("자동 저장 완료",{exact:false})).toBeVisible();
  await reviewCurriculum(page);
  await page.getByRole("button",{name:"교과군 기준·구성 확인",exact:true}).click();
  const review=page.getByRole("region",{name:"학교스포츠클럽 계획 시수",exact:true});
  await expect(review.getByText("1학년 합계 44시간 (1학기 20시간 · 2학기 24시간)",{exact:true})).toBeVisible();
});

test("the curriculum review allows every advisory to be opened without blocking editing",async({page})=>{
  const school=curriculumPreviewContext("중학교");
  const seed=readCurriculumPreview(school,null);
  const subjectIds=["합창실기","노작원예"].map(name=>school.subjects.find(s=>s.name===name)!.id);
  const choiceSets=school.grades.flatMap(grade=>[1,2].map(semester=>({
    id:`73be81fa-cc67-47e2-8406-0000000000${grade}${semester}`,grade,semester,name:`가상 검토 ${grade}-${semester}`,subjectIds,requiredCount:1,
  })));
  let document={...seed.document,choiceSets};
  for(const {grade,semester} of choiceSets){
    for(const [i,id] of subjectIds.entries()){
      document={...withCell(document,id,grade,semester,cell=>({...cell,weekly:i+1,manual:0,adjustments:[]})),choiceSets};
    }
  }
  await loadMiddleDraft(page, document);
  await reviewCurriculum(page);
  const review=page.getByRole("region",{name:"교육과정 편성 계산 및 기준 검토"});
  const lateWarning=review.getByText("가상 검토 3-2 선택과목군의 시수·교과군·선택 수를 확인해야 합니다.",{exact:true});
  await expect(lateWarning).toBeHidden();
  await review.getByText(/^나머지 검토 항목 \d+개$/).click();
  await expect(lateWarning).toBeVisible();
  for (const { name } of choiceSets) {
    await expect(review.getByText(name + " 선택과목군의 시수·교과군·선택 수를 확인해야 합니다.", { exact: true })).toBeVisible();
  }
  await editCurriculum(page);
  await expect(page.getByRole("cell",{name:"국어 1학년 1학기 주당 시수",exact:true})).toBeEnabled();
});

test("group hour merge and keyboard unmerge preserve all original inputs",async({page})=>{
  const table=page.getByRole("region",{name:"교육과정 통합 시수 편성표"});
  const snapshot=()=>table.locator("tbody td[aria-label]").evaluateAll(nodes=>
    nodes.map(node=>[node.getAttribute("aria-label"),node.textContent]));
  const before=await snapshot();
  const merge=table.getByRole("button",{name:/ 시수 병합$/}).first();
  await expect(merge).toBeEnabled();
  await merge.press("Enter");
  const unmerge=table.getByRole("button",{name:/ 시수 병합 해제$/});
  await expect(unmerge).toHaveAttribute("aria-pressed","true");
  expect((await snapshot()).length).toBeLessThan(before.length);
  await unmerge.press("Space");
  await expect(merge).toBeEnabled();
  expect(await snapshot()).toEqual(before);
});
