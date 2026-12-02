import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import { loadEnvConfig } from "@next/env";
import { createClient } from "@supabase/supabase-js";
import { emptyAssessment, emptyTeachingDocument } from "../../src/lib/teaching";
loadEnvConfig(process.cwd());
const {users}=JSON.parse(readFileSync(".test-secrets.json","utf8")) as {users:{role:string;email:string;password:string}[]};
const admin=users.find(u=>u.role==="admin")!;
test.use({actionTimeout:30000});
test("saves and reopens the only lesson editor, then submits the saved revision",async({page})=>{
  page.on("dialog", d=>d.accept());
  test.setTimeout(300000);
  const url=process.env.NEXT_PUBLIC_SUPABASE_URL!;
  const key=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!;
  if (new URL(url).hostname!=="qvohqvwhjkgvgzbzyzrr.supabase.co") throw new Error("Run this writing test against EduPlan acceptance only.");
  const db=createClient(url,key,{auth:{persistSession:false}});
  const login=await db.auth.signInWithPassword({email:admin.email,password:admin.password});
  if(login.error)throw login.error;
  const take=<T>(r:{data:T;error:{message:string}|null})=>{if(r.error)throw Error(r.error.message);return r.data;};
  let workspace=process.env.EDUPLAN_ACCEPTANCE_WORKSPACE;
  if(!workspace){
  workspace=take(await db.rpc("create_school",{school_name:"새 표 검증 "+Date.now(),school_region:"부산",school_type:"중학교"}));
  take(await db.rpc("save_planning_permission",{target:workspace,member:login.data.user.id,area:"assessment",allowed:true,expected:0}));
  const year=take(await db.rpc("save_academic_year",{target:workspace,school_year:2026,expected_version:0,
    terms:[{start_date:"2026-03-01",end_date:"2026-07-31"},{start_date:"2026-08-01",end_date:"2027-02-28"}],class_counts:[1,1,1]}));
  const cls=take(await db.from("classes").select("id").eq("academic_year_id",year).eq("grade",1).single());
  const course=take(await db.rpc("save_teaching_course",{target:workspace,target_course:null,expected_version:0,copy_from:null,
    settings:{workspace_id:workspace,academic_year_id:year,grade:1,semester:1,class_ids:[cls!.id],subject_id:null,subject_name:"국어 작성 검증",
      teacher_name:"가상 테스트 관리자",link_reason:"인수용 수업",visibility:"private",manual_hours:null,plan_scope:"separate"}}));
  const doc=emptyTeachingDocument(1);
  doc.evaluations[0].items.push({...emptyAssessment(),name:"시 감상 발표",period:"6월"});
  take(await db.rpc("save_teaching_plan",{target_course:course,expected_version:1,payload:doc,confirm_plan:false}));
  take(await db.from("achievement_standards").insert({workspace_id:workspace,created_by:login.data.user.id,code:"TEST-P",content:"시의 어조를 설명한다.",curriculum_version:"2022 개정",subject:"국어 작성 검증",grade_band:"1~3학년",school_type:"중학교"}));
  }
  await page.goto("/login");
  await page.getByLabel("이메일", { exact: true }).fill(admin.email);
  await page.getByLabel("비밀번호", { exact: true }).fill(admin.password);
  await page.getByRole("button", { name: "로그인", exact: true }).click();
  await expect(page).toHaveURL(/\/app/,{timeout:40000});
  await page.goto("/app/"+workspace+"/teaching?year=2026");
  await page.getByText("조회 설정",{exact:true}).click();
  await page.getByLabel("수업 학기 필터").selectOption("1");
  await page.getByRole("button",{name:/1학년 국어 작성 검증/}).click();
  const editor=page.locator(".dynamic-lesson-author");
  await expect(page.getByRole("button",{name:"기존 작성 방식"})).toHaveCount(0);
  await editor.getByRole("button",{name:"개인 양식으로 작성 시작"}).click();
  await editor.getByRole("textbox",{name:"단원명",exact:true}).fill("시의 어조 시험 계획");
  await editor.getByRole("button",{name:"성취기준 선택",exact:true}).click();
  let modal=page.getByRole("dialog");
  await modal.getByRole("checkbox",{name:/TEST-P/}).click();
  await modal.getByRole("button",{name:/선택 완료/}).click();
  await editor.getByRole("button",{name:"평가 영역 선택",exact:true}).click();
  modal=page.getByRole("dialog");
  await modal.getByRole("checkbox",{name:/시 감상 발표/}).check();
  await modal.getByRole("button",{name:"선택 완료",exact:true}).click();
  await editor.getByRole("button",{name:"교수학습계획 저장",exact:true}).click();
  await expect(editor.getByText("교수학습계획을 저장했습니다.",{exact:false})).toBeVisible();
  await editor.getByRole("button",{name:"최신 불러오기"}).click();
  await expect(editor.getByRole("textbox",{name:"단원명",exact:true})).toHaveValue("시의 어조 시험 계획");
  await page.getByRole("navigation",{name:"수업·평가 보기"}).getByRole("button",{name:"제출·출력",exact:true}).click();
  const lesson=page.locator(".teaching-submission-card").filter({has:page.getByRole("heading",{name:"교수학습계획",exact:true})});
  await lesson.getByRole("button",{name:"계획 제출",exact:true}).click();
  await expect(lesson.getByText("검토 대기",{exact:true})).toBeVisible();
  await expect(page.locator(".teaching-print")).toContainText("시의 어조 시험 계획");
  await expect(page.locator(".teaching-print")).toContainText("TEST-P");
  await expect(page.locator(".teaching-print")).toContainText("시 감상 발표");
});
