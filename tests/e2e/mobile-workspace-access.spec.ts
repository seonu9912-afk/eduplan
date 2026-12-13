import {test,expect} from "@playwright/test";
const route="/recovery-preview/mobile-access";
test("mobile menu keeps readers and daily work but hides desktop-only management",async({page})=>{
 await page.setViewportSize({width:390,height:844});
 await page.goto(route+"/curriculum/manage");
 await expect(page.getByRole("region",{name:"PC 전용 기능"})).toBeVisible();
 await expect(page.getByRole("link",{name:"조회 화면으로 이동"})).toHaveAttribute("href",/\/curriculum\?year=/);
 await page.getByRole("button",{name:"전체 메뉴"}).click();
 const nav=page.getByRole("navigation",{name:"추가 기능"});
 for(const name of ["교육과정 편성","학사일정 편성","시간표 편성","수업·평가 관리","학교 설정","교직원 관리","수업 운영"])await expect(nav.getByRole("link",{name,exact:true})).toHaveCount(0);
 for(const name of ["교육과정","수업·평가"])await expect(nav.getByRole("link",{name,exact:true})).toBeVisible();
});
for(const section of ["calendar/manage","timetable/manage","teaching/manage","settings","teachers","lesson-operations/manage"])test("mobile direct access is limited: "+section,async({page})=>{
 await page.setViewportSize({width:390,height:844});
 await page.goto(route+"/"+section);
 await expect(page.getByRole("region",{name:"PC 전용 기능"})).toBeVisible();
});
test("desktop retains planning navigation and mobile retains personal teaching reader",async({page})=>{
 await page.setViewportSize({width:1440,height:900});
 await page.goto(route+"/curriculum/manage");
 await expect(page.getByRole("region",{name:"PC 전용 기능"})).toHaveCount(0);
 await expect(page.getByRole("navigation",{name:"교육과정 편성 단계"})).toBeVisible();
 await expect(page.getByRole("link",{name:"교직원 관리",exact:true})).toBeVisible();
 await expect(page.getByRole("link",{name:"수업 운영",exact:true})).toBeVisible();
 await page.setViewportSize({width:390,height:844});
 await page.goto(route+"/teaching");
 await expect(page.getByText("모바일에서는 문서를 조회할 수 있습니다. 작성 및 수정은 PC에서 이용해 주세요.",{exact:true})).toBeVisible();
 await expect(page.getByRole("button",{name:"계획 작성",exact:true})).toHaveCount(0);
 await expect(page.getByRole("button",{name:"계획 더보기",exact:true})).toHaveCount(0);
});
