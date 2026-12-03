import {test,expect} from "@playwright/test";
import {randomUUID} from "node:crypto";
import {readFileSync} from "node:fs";
import {loadEnvConfig} from "@next/env";
import {createClient} from "@supabase/supabase-js";
import {emptyCatalog,newTemplate,setWeekPlan,blankWeek} from "../../src/lib/teaching-template-catalog";
import {personalDraft} from "../../src/lib/dynamic-teaching-draft";
import {emptyAssessment,emptyTeachingDocument,emptyUnit} from "../../src/lib/teaching";
import {applyCellStyle} from "../../src/lib/dynamic-table-presentation";

loadEnvConfig(process.cwd());
type Fixture={role:string;email:string;password:string};
type Response<T>={data:T;error:{message:string;code?:string}|null};
function take<T>(step:string,response:Response<T>):T{
  if(response.error)throw Error(step+": "+response.error.message+(response.error.code?" ("+response.error.code+")":""));
  process.stdout.write(`✓ ${step}\n`);
  return response.data;
}

test("an authenticated isolated school can author, collect, resubmit and reopen the immutable printed plan",async({page})=>{
  test.setTimeout(360_000);
  const url=process.env.NEXT_PUBLIC_SUPABASE_URL!,key=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!;
  if(new URL(url).hostname!=="qvohqvwhjkgvgzbzyzrr.supabase.co")throw Error("Use EduPlan isolated acceptance only.");
  const fixtures=JSON.parse(readFileSync(".test-secrets.json","utf8")).users as Fixture[];
  const admin=fixtures.find(f=>f.role==="admin")!, teacher=fixtures.find(f=>f.role==="invitee")!;
  const db=createClient(url,key,{auth:{persistSession:false}});
  const viewer=createClient(url,key,{auth:{persistSession:false}});
  const reviewerLogin=await db.auth.signInWithPassword({email:admin.email,password:admin.password});
  if(reviewerLogin.error)throw Error("reviewer login: "+reviewerLogin.error.message);
  const teacherLogin=await viewer.auth.signInWithPassword({email:teacher.email,password:teacher.password});
  if(teacherLogin.error)throw Error("teacher login: "+teacherLogin.error.message);
  const account=reviewerLogin.data.user,member=teacherLogin.data.user;
  process.stdout.write('✓ synthetic accounts signed in\n');
  const scope=take("synthetic school",await db.rpc("create_school",{school_name:"통합검증 "+randomUUID().slice(0,8),school_region:"부산",school_type:"중학교"}));
  const y=take("synthetic year",await db.rpc("save_academic_year",{target:scope,school_year:2027,expected_version:0,
    terms:[{start_date:"2027-03-01",end_date:"2027-07-31"},{start_date:"2027-08-01",end_date:"2028-02-29"}],class_counts:[1,1,1]}));
  const schoolArgs={target:scope,year_id:y};
  for(const area of ["assessment","curriculum"]){
    take("assign synthetic reviewer "+area,await db.rpc("save_planning_permission",{target:scope,member:account.id,area,allowed:true,expected:0}));
  }
  const group=take("group",await db.from("subject_groups").insert({workspace_id:scope,name:"검증 교과군"}).select("id").single())!;
  const subject=take("subject",await db.from("subjects").insert({workspace_id:scope,group_id:group.id,name:"검증 국어"}).select("id").single())!;
  const tpl=newTemplate(randomUUID());
  tpl.columns[0].options.appearance={wrap:true,merge:true,print:true};
  const cat=setWeekPlan({...emptyCatalog(),templates:[tpl],headerFields:[{id:"teachers",label:"지도교사",width:180},{id:"hours",label:"편성 시수",width:95}]},2,
    [{...blankWeek(randomUUID()),month:8,week:1,start:"2027-08-23",end:"2027-08-27"}]);
  expect(take("save real schema catalog",await db.rpc("save_teaching_template_catalog",{...schoolArgs,expected_version:0,payload:cat}))).toBe(1);
  const request=take("publish school request",await db.rpc("publish_teaching_request",{...schoolArgs,payload:{semester:2,templateId:tpl.id,sourceVersion:1,title:"가상 통합 작성 요청",deadline:null,note:""}}));
  expect((await viewer.rpc("list_teaching_requests",schoolArgs)).error?.code).toBe("42501");
  const invite=take("invite synthetic teacher without sending mail",await db.rpc("create_invitation",{target:scope,recipient:teacher.email,member_role:"viewer"}));
  take("join synthetic school",await viewer.rpc("accept_invitation",{token:invite.token}));
  expect(take("teacher lists published request",await viewer.rpc("list_teaching_requests",schoolArgs))[0].id).toBe(request);
  const courseSettings={workspace_id:scope,academic_year_id:y,grade:1,semester:2,class_ids:[],subject_id:null,subject_name:"개인 작성",
    teacher_id:null,teacher_name:"가상 검증 교사",link_reason:"",visibility:"private",manual_hours:null,plan_scope:"legacy"};
  const personal=take("private draft without staff appointment",await viewer.rpc("save_teaching_course",{target:scope,target_course:null,expected_version:0,settings:courseSettings,copy_from:null}));
  expect((await db.from("teaching_courses").select("id").eq("id",personal)).data).toEqual([]);
  const course=take("school plan without current curriculum",await db.rpc("save_teaching_course",{target:scope,target_course:null,expected_version:0,
    settings:{...courseSettings,subject_id:subject.id,subject_name:"검증 국어",visibility:"workspace",plan_scope:"grade",link_reason:"가상 검증 학교에서 교원 연결 없이 공유 계획 작성"},copy_from:null}));
  const courseArgs={target_course:course};
  expect(take("existing shared plan opens even for unlinked teacher",await viewer.rpc("start_teaching_request",{...schoolArgs,request_id:request,grade:1,subject_id:subject.id}))).toBe(course);
  const draft=personalDraft(randomUUID);
  const row=draft.table.rows[0];
  row.cells["base:title"]="검증 원본 단원";
  draft.table=applyCellStyle(draft.table,{top:0,bottom:0,left:3,right:3},{underline:true}) as typeof draft.table;
  expect((await viewer.rpc("save_dynamic_teaching_draft",{...courseArgs,term:2,expected_version:0,payload:draft})).error?.code).toBe("42501");
  expect(take("explicit collaborator grant",await db.rpc("set_teaching_plan_editors",{...courseArgs,expected_version:1,editors:[member.id]}))).toBe(2);
  expect(take("display header",await db.rpc("save_teaching_document_header",{...courseArgs,expected_version:2,values_to_save:{teachers:"제출 당시 안내 교사",hours:"43"}}))).toBe(3);
  const doc=emptyTeachingDocument(2);
  doc.evaluations[0].items=[{...emptyAssessment(),name:"가상 독서 평가",period:"12~2월"}];
  expect(take("save incomplete draft",await viewer.rpc("save_teaching_plan",{...courseArgs,expected_version:3,payload:doc,confirm_plan:false}))).toBe(4);
  const release=take("save and project an underlined teaching table",await viewer.rpc("save_dynamic_lesson_release",{...courseArgs,term:2,expected_version:4,expected_draft:0,payload:draft,
    projected_units:[{...emptyUnit(),id:row.id,title:"검증 원본 단원"}]}));
  expect(release.course_version).toBe(5);
  const stale=await db.rpc("save_dynamic_teaching_draft",{...courseArgs,term:2,expected_version:0,payload:draft});
  expect(stale.error?.code,stale.error?.message).toBe("40001");
  expect(take("collection independent of curriculum",await db.rpc("save_teaching_collection_targets",{...schoolArgs,expected_version:0,entries:[{semester:2,grade:1,subjectId:subject.id}]}))).toBe(1);
  const [first]=take("first submission",await viewer.rpc("submit_teaching_version",{...courseArgs,expected_version:5,scopes:["lesson"]}));
  take("reviewer correction",await db.rpc("change_teaching_submission",{target_submission:first,expected_status:"submitted",next_status:"changes_requested",note:"가상 수정 요청"}));
  expect(take("new revision",await db.rpc("save_teaching_document_header",{...courseArgs,expected_version:5,values_to_save:{teachers:"수정 후 안내 교사"}}))).toBe(6);
  const [second]=take("resubmit",await viewer.rpc("submit_teaching_version",{...courseArgs,expected_version:6,scopes:["lesson"]}));
  take("accept revision",await db.rpc("change_teaching_submission",{target_submission:second,expected_status:"submitted",next_status:"accepted",note:"확인 완료"}));
  const before=take("historical saved header",await db.rpc("read_teaching_submission",{target_submission:first}));
  const after=take("reviewed new header",await db.rpc("read_teaching_submission",{target_submission:second}));
  expect(before.header_print).toContainEqual({id:"teachers",label:"지도교사",value:"제출 당시 안내 교사",width:180});
  expect(after.header_print).toContainEqual({id:"teachers",label:"지도교사",value:"수정 후 안내 교사",width:180});

  await page.goto("/login");
  await page.getByLabel("이메일",{exact:true}).fill(teacher.email);
  await page.getByLabel("비밀번호",{exact:true}).fill(teacher.password);
  await page.getByRole("button",{name:"로그인",exact:true}).click();
  await expect(page).toHaveURL(/\/app/,{timeout:30000});
  await page.goto("/app/"+scope+"/teaching?year=2027");
  await page.getByRole("button",{name:/1학년 검증 국어/}).click();
  await expect(page.getByRole("region",{name:"문서 기본 정보"})).toContainText("수정 후 안내 교사");
  await expect(page.locator(".dt-grid td[data-dt-underline=true]").filter({hasText:"검증 원본 단원"})).toBeVisible();
});
