import { readFileSync, readdirSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, expect, it } from "vitest";
import { emptyAssessment,emptyTeachingDocument,emptyUnit } from "../../src/lib/teaching";
import { defaultAnnual, calculateAcademic } from "../../src/lib/academic";
import { recoveryPreviewContext } from "../../src/app/recovery-preview/fixture";
import { curriculumTargets, targetHours } from "../../src/lib/academic-rebuild";
import { academicTimetableLookup } from "../../src/lib/academic-timetable";
import { newTimetableDocument } from "../../src/lib/timetable-bridge";
import { buildAcademicWorkbook } from "../../src/lib/academic-workbook";
import { buildSchoolTables } from "../../src/lib/academic-school-report";
import { exportCurriculumWorkbook } from "../../src/lib/curriculum-export";
import type { CurriculumDocument } from "../../src/lib/curriculum-design";
import type { CurriculumPublication } from "../../src/lib/school-publications";
import { Workbook } from "exceljs";

const db = new PGlite();
const admin = "15000000-0000-4000-8000-000000000001";
const teacher = "15000000-0000-4000-8000-000000000002";
const outsider = "15000000-0000-4000-8000-000000000003";
const school = "25000000-0000-4000-8000-000000000001";
const year = "35000000-0000-4000-8000-000000000001";
const historicCourse = "55000000-0000-4000-8000-000000000099";
const historicPlan = { lesson_status: "확정", units: [{title:"이전 제출용 단원"}], evaluations: [] };
let historicSubmission: string;
let historicSnapshot: unknown;
const oldDoc = { ...defaultAnnual([1, 2, 3]), holidays: { "2026-05-11": "공개 행사일" } };
const newDoc = { ...oldDoc, holidays: { "2026-05-12": "미공개 초안" } };
const query = (sql: string, ...params: unknown[]) => db.query(sql, params);
const act = (user: string) => query("select set_config('request.jwt.claim.sub',$1,false)", user);

beforeAll(async () => {
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create schema auth; create schema extensions; create schema vault;
    create table vault.decrypted_secrets(id uuid, decrypted_secret text);
    create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,raw_user_meta_data jsonb default '{}');
    create function auth.uid() returns uuid language sql stable as
      $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
    create function extensions.jsonb_matches_schema(json,jsonb) returns boolean language sql immutable as $$ select true $$;
    create function auth.role() returns text language sql stable as $$select 'service_role'::text$$;
    grant usage on schema auth,extensions to authenticated,anon;
    grant execute on function auth.uid() to authenticated,anon;
  `);
  const dir = "supabase/migrations";
  const migrations = readdirSync(dir).filter((name) => name.endsWith(".sql")).sort();
  const migrate = (name: string) => db.exec(readFileSync(`${dir}/${name}`, "utf8")
    .replace(/create extension if not exists (pgcrypto|pg_jsonschema|pg_net) with schema extensions;/g, "")
    .replace("create extension if not exists pg_cron;", ""));
  const reform = migrations.findIndex((name) => name.endsWith("_school_planning_reform.sql"));
  if (reform < 0) throw Error("School planning migration missing");
  for (const name of migrations.slice(0, reform)) await migrate(name);
  await query("insert into auth.users(id,email) values($1,'a@example.invalid'),($2,'b@example.invalid')", admin, teacher);
  await act(admin);
  await query(`insert into curriculum_plans(workspace_id,cohort_year)
    select id,2025 from workspaces where owner_id=$1 and kind='personal'`, admin);
  await act("");
  await query("insert into workspaces(id,kind,owner_id,name) values($1,'school',$2,'검증 중학교')", school, admin);
  await query("insert into schools(id,region) values($1,'서울')", school);
  await query("insert into workspace_members(workspace_id,user_id,role) values($1,$2,'admin'),($1,$3,'viewer')", school, admin, teacher);
  await act(admin);
  await query("insert into academic_years(id,workspace_id,year) values($1,$2,2026)", year, school);
  await query("insert into annual_academic_plans(workspace_id,academic_year_id,document) values($1,$2,$3::jsonb)", school, year, JSON.stringify(oldDoc));
  await act("");
  for (const name of migrations.slice(reform)) {
    if (name.endsWith("_teaching_document_workflow.sql")) {
      await query(`insert into teaching_courses(id,workspace_id,academic_year_id,grade,semester,subject_name,teacher_name,visibility,reference_snapshot,owner_id)
        values($1,$2,$3,1,1,'이전 국어','가상 교사','workspace','{}',$4)`, historicCourse, school, year, admin);
      await query("insert into teaching_plans(course_id,workspace_id,academic_year_id,document) values($1,$2,$3,$4::jsonb)", historicCourse, school, year, JSON.stringify(historicPlan));
      await query("select private.teaching_record_revision($1,'기존 제출본')", historicCourse);
      await act(admin);
      historicSubmission = (await db.query<{ id: string }>("select public.submit_teaching_version($1,1,array['lesson'])->>0 id", [historicCourse])).rows[0].id;
      historicSnapshot = (await db.query<{ detail: unknown }>("select public.read_teaching_submission($1) detail", [historicSubmission])).rows[0].detail;
      await act("");
    }
    await migrate(name);
  }
  await query("insert into auth.users(id,email) values($1,'c@example.invalid')", outsider);
  await db.exec("set role authenticated");
}, 45_000);
afterAll(() => db.close());

it("isolates personal exports and initializes a school year once without touching the active year", async () => {
  await act(outsider);
  expect((await query("select public.personal_archive() bundle")).rows).toEqual([{ bundle: null }]);
  await expect(query("select public.ensure_school_year($1,2026)", school)).rejects.toMatchObject({ code: "42501" });
  await act(admin);
  const archived = await query("select public.personal_archive()->'curriculum_plans'->0->>'cohort_year' cohort");
  expect(archived.rows).toEqual([{ cohort: "2025" }]);
  expect((await query("select kind from workspaces")).rows).toEqual([{ kind: "school" }]);
  const future = await query("select public.ensure_school_year($1,2027)", school);
  expect((await query("select public.ensure_school_year($1,2027)", school)).rows).toEqual(future.rows);
  expect((await query("select version from academic_years where id=$1", year)).rows).toEqual([{ version: 1 }]);
  await expect(query("select public.create_school('검증중학교','서울','중학교')")).rejects.toThrow(/같은 학교명/);
});

it("grants only the assigned duty and keeps draft changes outside the published version", async () => {
  await act(admin);
  await expect(query("select public.publish_school_plan($1,$2,'calendar',1,'2026-03-01','')", school, year))
    .rejects.toMatchObject({ code: "42501" });
  await query("select public.save_planning_permission($1,$2,'calendar',true,0)", school, teacher);
  await act(teacher);
  await query("select public.publish_school_plan($1,$2,'calendar',1,'2026-03-01','공식 계획')", school, year);
  await expect(query("select public.publish_school_plan($1,$2,'plans',1,'2026-03-01','')", school, year))
    .rejects.toMatchObject({ code: "42501" });
  await query("select public.save_annual_plan($1,$2,1,$3::jsonb)", school, year, JSON.stringify(newDoc));
  await act(admin);
  await query("select public.save_planning_permission($1,$2,'calendar',false,1)", school, teacher);
  await act(teacher);
  expect((await query("select version from annual_academic_plans")).rows).toEqual([]);
  const release = await query("select payload->'document'->'holidays' holidays from school_plan_publications");
  expect(release.rows).toEqual([{ holidays: { "2026-05-11": "공개 행사일" } }]);
  await expect(query("select public.read_timetable_document($1,$2)", school, year)).rejects.toThrow();
  await act(outsider);
  expect((await query("select id from school_plan_publications")).rows).toEqual([]);
});

it("keeps scheduled revisions out of the official views and scopes co-authors to their assigned course", async () => {
  const planId = "45000000-0000-4000-8000-000000000001";
  const courseId = "55000000-0000-4000-8000-000000000001";
  const futureYearId = "35000000-0000-4000-8000-000000000002";
  const doc = JSON.stringify({
    lesson_status: "확정", units: [],
    evaluations: [{ semester: 1, mode: "weighted", status: "작성 중", notes: "", items: [] }],
  });
  const { rows: [schedule] } = await db.query<{ starts: string; cohort: number }>(`with d as (
    select (now() at time zone 'Asia/Seoul')::date+7 as date
  ) select to_char(date,'YYYY-MM-DD') starts,extract(year from date-interval '2 months')::int cohort from d`);
  expect(schedule).toBeDefined();
  await act(admin);
  await query("select public.save_planning_permission($1,$2,'curriculum',true,0)", school, admin);
  await db.exec("reset role");
  await query("insert into curriculum_plans(id,workspace_id,cohort_year) values($1,$2,$3)", planId, school, schedule.cohort);
  await query("insert into curriculum_design_documents(plan_id,workspace_id) values($1,$2)", planId, school);
  await query("insert into curriculum_design_snapshots(plan_id,workspace_id,version,document,hours,confirmed_by) values($1,$2,1,'{}','[]',$3)", planId, school, admin);
  await query("insert into academic_years(id,workspace_id,year) values($1,$2,$3) on conflict(workspace_id,year) do nothing", futureYearId, school, schedule.cohort);
  const { rows: [scopedYear] } = await db.query<{ id: string }>("select id from academic_years where workspace_id=$1 and year=$2", [school, schedule.cohort]);
  await act("");
  await query(`insert into teaching_courses(id,workspace_id,academic_year_id,grade,semester,subject_name,teacher_name,visibility,reference_snapshot,owner_id)
    values($1,$2,$3,1,1,'국어','가상 교사','workspace','{}',$4)`, courseId, school, scopedYear.id, admin);
  await query("insert into teaching_plans(course_id,workspace_id,academic_year_id,document) values($1,$2,$3,$4::jsonb)", courseId, school, scopedYear.id, doc);
  await query("select private.teaching_record_revision($1,'계획 확정')", courseId);
  await db.exec("set role authenticated");

  await act(admin);
  await query("select public.publish_curriculum_from($1,1,1,$2,'새 교육과정')", planId, schedule.starts);
  await expect(query("select public.set_teaching_plan_editors($1,1,array[$2]::uuid[])", courseId, outsider))
    .rejects.toMatchObject({ code: "42501" });
  await query("select public.set_teaching_plan_editors($1,1,array[$2]::uuid[])", courseId, teacher);
  await act(teacher);
  expect((await query("select id from teaching_courses where id=$1", courseId)).rows).toEqual([{ id: courseId }]);
  const published = await query("select public.publish_teaching_from($1,2,$2::jsonb,$3,'새 수업계획') version", courseId, doc, schedule.starts);
  expect(published.rows).toEqual([{ version: 3 }]);
  expect((await query("select starts_on::text,change_note from teaching_plan_versions where course_id=$1 and version=3", courseId)).rows)
    .toEqual([{ starts_on: schedule.starts, change_note: "새 수업계획" }]);
  expect((await query("select public.school_teaching_publications($1,$2)->0->>'version' version", school, scopedYear.id)).rows)
    .toEqual([{ version: "1" }]);
  expect((await query("select starts_on from curriculum_design_snapshots where plan_id=$1", planId)).rows)
    .toEqual([{ starts_on: null }]);
  expect((await query("select public.school_curriculum_publications($1)->0->>'change_note' note", school)).rows)
    .toEqual([{ note: "" }]);
  await act(outsider);
  await expect(query("select public.publish_teaching_from($1,3,$2::jsonb,$3,'')", courseId, doc, schedule.starts))
    .rejects.toMatchObject({ code: "42501" });
});

it("isolates school-wide links and restricts edits to school admins", async () => {
  await act(admin);
  const { rows: [link] } = await db.query<{ id: string }>(`insert into school_links(workspace_id,name,url,category,icon)
    values($1,'양식 모음','https://docs.google.com/document/d/123','documents','folder') returning id`, [school]);
  await expect(query("update school_links set url='javascript:alert(1)' where id=$1", link.id))
    .rejects.toMatchObject({ code: "23514" });
  await query("select public.ensure_school_year($1,2028)", school);
  await act(teacher);
  expect((await query("select name from school_links")).rows).toEqual([{ name: "양식 모음" }]);
  expect((await query("update school_links set name='다른 이름' where id=$1 returning id", link.id)).rows).toEqual([]);
  expect((await query("delete from school_links where id=$1 returning id", link.id)).rows).toEqual([]);
  await expect(query("insert into school_links(workspace_id,name,url,category,icon) values($1,'금지','https://example.com','common','link')", school))
    .rejects.toMatchObject({ code: "42501" });
  await act(outsider);
  expect((await query("select name from school_links")).rows).toEqual([]);
  await act(admin);
  await query("update school_links set position=2, name='공동 양식' where id=$1", link.id);
  expect((await query("select name,position from school_links")).rows).toEqual([{ name: "공동 양식", position: 2 }]);
  await query("delete from school_links where id=$1", link.id);
  expect((await query("select name from school_links")).rows).toEqual([]);
});

it("publishes resource links through the published calendar and the shared work source", async () => {
  await act(admin);
  await query("select public.save_planning_permission($1,$2,'calendar',true,0)", school, admin);
  await query("select public.save_planning_permission($1,$2,'plans',true,0)", school, admin);
  const eventId = "45000000-0000-4000-8000-000000000098";
  const resources = [{ name: "참가 양식", url: "https://docs.google.com/spreadsheets/d/example" }];
  const change = { kind: "event", id: eventId, version: 0, beforeAllocations: [], allocations: [],
    value: { title: "학교 행사", start_date: "2026-08-20", end_date: "2026-08-20", event_type: "school",
      target_grades: [1, 2], target_class_ids: [], department: "교무부", description: "", activity_area: "없음", resources } };
  const invalid = { ...change, value: { ...change.value, resources: [{ name: "금지", url: "data:text/html,test" }] } };
  const commit = (value: unknown) => query("select public.save_calendar_changes($1,$2,$3::jsonb,$4::jsonb) saved",
    school, year, JSON.stringify([value]), JSON.stringify(oldDoc));
  await expect(commit(invalid)).rejects.toMatchObject({ code: "23514" });
  expect((await query("select id from events where id=$1", eventId)).rows).toEqual([]);
  expect((await commit(change)).rows[0]).toMatchObject({ saved: { ok: true } });

  // Legacy callers can update an event without providing resource fields.
  const { resources: ignored, ...legacy } = change.value;
  expect(ignored).toEqual(resources);
  expect((await commit({ ...change, version: 1, value: { ...legacy, title: "수정한 행사" } })).rows[0])
    .toMatchObject({ saved: { ok: true } });
  expect((await query("select resources from events where id=$1", eventId)).rows).toEqual([{ resources }]);

  const { rows: [plan] } = await db.query<{ version: number; document: typeof oldDoc }>(
    "select version,document from annual_academic_plans where academic_year_id=$1", [year],
  );
  await query("select public.publish_school_plan($1,$2,'calendar',$3,'2026-08-01','행사 자료 공개')", school, year, plan.version);
  const item = {id:"task",date:"2026-08-20",department:"교무지원부",kind:"업무",text:"자료 취합",resources};
  await expect(query("select public.save_annual_plan($1,$2,$3,$4::jsonb)",school,year,plan.version,JSON.stringify({...plan.document,business:[item]})))
    .rejects.toThrow("통합 업무 계획");
  await query("select public.write_shared_work($1,$2,gen_random_uuid(),$3::jsonb)",school,year,JSON.stringify({op:"create",items:[item]}));
  await act(teacher);
  expect((await query("select resources from events where id=$1", eventId)).rows).toEqual([]);
  expect((await query(`select payload->'events'->0->'resources' resources from school_plan_publications
    where domain='calendar' and starts_on='2026-08-01'`)).rows).toEqual([{ resources }]);
  expect((await query("select public.shared_work_year($1,$2)->'entries'->0->'item'->'resources' resources",school,year)).rows)
    .toEqual([{ resources }]);
});

it("lets a member without a staff appointment save a private draft without granting school sharing or cross-school access", async () => {
  await act(teacher);
  const input = {workspace_id:school,academic_year_id:year,grade:1,semester:2,
    subject_id:null,subject_name:"검증 국어",teacher_id:null,teacher_name:"가상 교사",
    visibility:"private",plan_scope:"legacy",class_ids:[],link_reason:"",manual_hours:null};
  const create = await query("select public.save_teaching_course($1,null,0,$2::jsonb) id",school,JSON.stringify(input));
  const [{id}] = create.rows as {id:string}[];
  expect((await query("select visibility,owner_id,teacher_id,version from public.teaching_courses where id=$1",id)).rows)
    .toEqual([{visibility:"private",owner_id:teacher,teacher_id:null,version:1}]);
  await query("select public.save_teaching_course($1,$2,1,$3::jsonb)",school,id,JSON.stringify({...input,teacher_name:"가상 공동지도 교사"}));
  await expect(query("select public.save_teaching_course($1,$2,2,$3::jsonb)",school,id,JSON.stringify({...input,visibility:"workspace"})))
    .rejects.toMatchObject({code:"42501"});
  await expect(query("select public.publish_teaching_request($1,$2,'{}'::jsonb)",school,year))
    .rejects.toMatchObject({code:"42501"});
  await act(outsider);
  expect((await query("select id from public.teaching_courses where id=$1",id)).rows).toEqual([]);
  await expect(query("select public.list_teaching_requests($1,$2)",school,year))
    .rejects.toMatchObject({code:"42501"});
  await expect(query("select public.save_teaching_course($1,null,0,$2::jsonb)",school,JSON.stringify(input)))
    .rejects.toMatchObject({code:"42501"});
});

it("does not expose the request tables or public RPCs to anonymous accounts", async () => {
  await act("");
  await db.exec("set role anon");
  try {
    await expect(query("select public.list_teaching_requests($1,$2)",school,year)).rejects.toMatchObject({code:"42501"});
    await expect(query("select id from private.teaching_writing_requests")).rejects.toMatchObject({code:"42501"});
  } finally {await db.exec("set role authenticated");}
});

it("keeps the published template version when an eligible teacher starts after the catalog changes", async () => {
  const group="45000000-0000-4000-8000-000000000001",subject="45000000-0000-4000-8000-000000000002";
  const template="45000000-0000-4000-8000-000000000003",week="45000000-0000-4000-8000-000000000004";
  await act(admin);
  await db.exec("reset role");
  await query("update public.workspace_members set role='editor' where workspace_id=$1 and user_id=$2",school,teacher);
  await query("insert into public.subject_groups(id,workspace_id,name) values($1,$2,'가상 교과군')",group,school);
  await query("insert into public.subjects(id,workspace_id,group_id,name) values($1,$2,$3,'가상 국어')",subject,school,group);
  await query("insert into public.staff_appointments(workspace_id,academic_year_id,user_id,display_name,employment,status,target_hours,reduction_hours) values($1,$2,$3,'가상 교사','정규','재직',18,0)",school,year,teacher);
  await db.exec("set role authenticated");
  await act(admin);
  const tpl={id:template,name:"가상 공통 양식",archived:false,scope:{semesters:[],grades:[],subjectNames:[]},
    columns:[{id:"month",name:"월",type:"month",typeVersion:1,width:85,options:{}}],retiredColumns:[]};
  const cat={schema_version:1,headerFields:[{id:"teachers",label:"배부 당시 지도교사",width:155}],templates:[tpl],weekPlans:[{semester:2,rows:[{id:week,month:8,week:1,start:"2026-08-24",end:"2026-08-28",note:""}]}],distributions:[]};
  await query("select public.save_teaching_template_catalog($1,$2,0,$3::jsonb)",school,year,JSON.stringify(cat));
  const payload=JSON.stringify({semester:2,templateId:template,sourceVersion:1,title:"가상 작성 요청",deadline:null,note:""});
  const [{id:request}]=(await query("select public.publish_teaching_request($1,$2,$3::jsonb) id",school,year,payload)).rows as {id:string}[];
  await query("select public.save_teaching_template_catalog($1,$2,1,$3::jsonb)",school,year,JSON.stringify({...cat,headerFields:[{id:"teachers",label:"변경 후 교사",width:100}],templates:[{...tpl,columns:[{...tpl.columns[0],name:"변경 후"}]}]}));
  await act(teacher);
  expect((await query("select public.list_teaching_requests($1,$2)->0->>'id' id",school,year)).rows).toEqual([{id:request}]);
  const start=()=>query("select public.start_teaching_request($1,$2,$3,2,$4) id",school,year,request,subject);
  const [{id}]=(await start()).rows as {id:string}[];
  expect((await start()).rows).toEqual([{id}]);
  const saved=(await query("select public.read_dynamic_teaching_draft($1,2) v",id)).rows as {v:{version:number;payload:{source:{sourceVersion:number};table:{columns:{name:string}[];rows:{cells:{month:number}}[]}}}}[];
  expect(saved[0].v.version).toBe(1);
  expect(saved[0].v.payload.source.sourceVersion).toBe(1);
  expect(saved[0].v.payload.table.columns[0].name).toBe("월");
  expect(saved[0].v.payload.table.rows[0].cells.month).toBe(8);
  expect((await query("select public.read_teaching_document_header($1)->'layout' layout",id)).rows)
    .toEqual([{layout:cat.headerFields}]);
  await expect(query("select public.save_teaching_document_header($1,1,$2::jsonb)",id,JSON.stringify({school:"다른 학교"})))
    .rejects.toMatchObject({code:"22023"});
  expect((await query("select public.save_teaching_document_header($1,1,$2::jsonb) version",id,JSON.stringify({teachers:"가상 교사 A, B"}))).rows)
    .toEqual([{version:2}]);
  expect((await query("select teacher_name,teacher_id is not null as linked,grade,subject_id from public.teaching_courses where id=$1",id)).rows)
    .toEqual([{teacher_name:"가상 교사",linked:true,grade:2,subject_id:subject}]);
  expect((await query("select public.read_teaching_document_header($1)->'values' fields",id)).rows)
    .toEqual([{fields:{teachers:"가상 교사 A, B"}}]);
  await expect(query("select public.save_teaching_document_header($1,1,'{}')",id)).rejects.toMatchObject({code:"40001"});
  await act(outsider);
  await expect(query("select public.read_teaching_document_header($1)",id)).rejects.toMatchObject({code:"42501"});
  await expect(query("select public.save_teaching_document_header($1,2,'{}')",id)).rejects.toMatchObject({code:"42501"});
  await expect(start()).rejects.toMatchObject({code:"42501"});
  const colleague="15000000-0000-4000-8000-000000000004";
  await db.exec("reset role");
  await act("");
  await query("insert into auth.users(id,email) values($1,'d@example.invalid')",colleague);
  await query("insert into public.workspace_members(workspace_id,user_id,role) values($1,$2,'viewer')",school,colleague);
  await db.exec("set role authenticated");
  await act(colleague);
  expect((await start()).rows).toEqual([{id}]);
  await expect(query("select public.save_dynamic_teaching_draft($1,2,1,$2::jsonb)",id,JSON.stringify(saved[0].v.payload)))
    .rejects.toMatchObject({code:"42501"});
  await expect(query("select public.set_teaching_plan_editors($1,2,array[$2]::uuid[])",id,colleague)).rejects.toMatchObject({code:"42501"});

  await act(teacher);
  expect((await query("select public.set_teaching_plan_editors($1,2,array[$2]::uuid[]) version",id,colleague)).rows).toEqual([{version:3}]);
  const oneTeacher=await Promise.all([1,3].map(g=>query("select public.start_teaching_request($1,$2,$3,$4,$5) id",school,year,request,g,subject)));
  expect(new Set([id,...oneTeacher.map(result=>(result.rows[0] as {id:string}).id)]).size).toBe(3);
  await act(colleague);
  const payloadToSave=structuredClone(saved[0].v.payload);
  payloadToSave.table.rows[0].cells.month=9;
  expect((await query("select public.save_dynamic_teaching_draft($1,2,1,$2::jsonb)->>'version' version",id,JSON.stringify(payloadToSave))).rows)
    .toEqual([{version:"2"}]);
  await act(teacher);
  await expect(query("select public.save_dynamic_teaching_draft($1,2,1,$2::jsonb)",id,JSON.stringify(saved[0].v.payload)))
    .rejects.toMatchObject({code:"40001"});
  expect((await query("select public.read_dynamic_teaching_draft($1,2)#>>'{payload,table,rows,0,cells,month}' as month_value",id)).rows)
    .toEqual([{month_value:"9"}]);
  expect((await query("select public.archive_teaching_course($1,3,true) version",id)).rows).toEqual([{version:4}]);
  await act(colleague);
  await expect(query("select public.save_dynamic_teaching_draft($1,2,2,$2::jsonb)",id,JSON.stringify(payloadToSave)))
    .rejects.toMatchObject({code:"42501"});
  await act(teacher);
  expect((await query("select public.archive_teaching_course($1,4,false) version",id)).rows).toEqual([{version:5}]);
  expect((await query("select public.read_dynamic_teaching_draft($1,2)#>>'{payload,table,rows,0,cells,month}' as month_value",id)).rows)
    .toEqual([{month_value:"9"}]);

});

it("preserves a pre-migration submitted snapshot and excludes a new private draft from official submission", async () => {
  await act(admin);
  const result = await db.query<{ detail: unknown }>("select public.read_teaching_submission($1) detail", [historicSubmission]);
  expect(result.rows[0].detail).toEqual(historicSnapshot);
  expect(result.rows[0].detail).toMatchObject({version:1,content:historicPlan.units});
  const { rows: [{ id }] } = await db.query<{ id: string }>("select public.save_teaching_course($1,null,0,$2::jsonb) id", [
    school, JSON.stringify({workspace_id:school,academic_year_id:year,grade:1,semester:1,subject_id:null,subject_name:"개인 국어",teacher_name:"가상 교사",class_ids:[],visibility:"private",manual_hours:null}),
  ]);
  await expect(query("select public.submit_teaching_version($1,1,array['lesson'])", id))
    .rejects.toMatchObject({code:"42501",message:"학교 공유 문서만 공식 제출할 수 있습니다."});
  await act(outsider);
  await expect(query("select public.read_teaching_submission($1)", historicSubmission)).rejects.toMatchObject({code:"42501"});
});


it("saves an incomplete assessment and a lesson draft with only a planned month range",async()=>{
  await act(teacher);
  const { rows: [{ id }] } = await db.query<{ id: string }>("select public.save_teaching_course($1,null,0,$2::jsonb) id", [
    school, JSON.stringify({workspace_id:school,academic_year_id:year,grade:1,semester:2,subject_id:null,subject_name:"평가 미완성 초안",teacher_name:"가상 교사",class_ids:[],visibility:"private",manual_hours:null}),
  ]);
  const doc=emptyTeachingDocument(2);
  doc.units=[{...emptyUnit(),title:"과제를 준비하는 수업",lessons:null}];
  doc.evaluations[0].items=[{...emptyAssessment(),name:"독서 기록",period:"12~2월"}];
  const saved=await query("select public.save_teaching_plan($1,1,$2::jsonb,false) version", id, JSON.stringify(doc));
  expect(saved.rows).toEqual([{version:2}]);
  const {rows:[persisted]}=await db.query<{document:typeof doc}>("select document from public.teaching_plans where course_id=$1",[id]);
  expect(persisted.document.units[0].title).toBe("과제를 준비하는 수업");
  expect(persisted.document.evaluations[0].items[0]).toMatchObject({period:"12~2월",start:"",end:"",ratio:null});
});

it("stores reviewer collection targets independently of curriculum, requires scope and detects concurrent edits",async()=>{
  const {rows:[subject]}=await db.query<{id:string}>("select id from public.subjects where workspace_id=$1 and name='가상 국어'",[school]);
  const target={semester:2,grade:2,subjectId:subject.id};
  const update=(version:number,entries:unknown)=>query("select public.save_teaching_collection_targets($1,$2,$3,$4::jsonb) version",school,year,version,JSON.stringify(entries));
  await act(admin);
  expect((await query("select public.read_teaching_collection_targets($1,$2) result",school,year)).rows).toEqual([{result:{version:0,targets:[]}}]);
  expect((await update(0,[target])).rows).toEqual([{version:1}]);
  await expect(update(0,[])).rejects.toMatchObject({code:"40001"});
  await expect(update(1,[target,target])).rejects.toMatchObject({code:"22023"});
  await expect(update(1,[{...target,subjectId:outsider}])).rejects.toMatchObject({code:"22023"});
  await expect(update(1,[{...target,grade:6}])).rejects.toMatchObject({code:"22023"});
  await act(teacher);
  await expect(update(1,[])).rejects.toMatchObject({code:"42501"});
  await act(outsider);
  await expect(query("select public.read_teaching_collection_targets($1,$2)",school,year)).rejects.toMatchObject({code:"42501"});
  await act(admin);
  expect((await query("select public.read_teaching_collection_targets($1,$2) result",school,year)).rows)
    .toEqual([{result:{version:1,targets:[target]}}]);
});

it("keeps the original submission snapshot when a revised school plan is reviewed and accepted",async()=>{
  await act(admin);
  const {[0]:{detail:before}}=(await db.query<{detail:{content:unknown}}>("select public.read_teaching_submission($1) detail",[historicSubmission])).rows;
  await query("select public.change_teaching_submission($1,'submitted','changes_requested','근거 설명을 보완하세요.')",historicSubmission);
  expect((await query("select public.save_teaching_document_header($1,1,$2::jsonb) version",historicCourse,JSON.stringify({teachers:"제출 당시 지도교사"}))).rows)
    .toEqual([{version:2}]);
  const doc=emptyTeachingDocument(1);
  doc.units=[{...emptyUnit(),title:"수정 제출용 단원"}];
  expect((await query("select public.save_teaching_plan($1,2,$2::jsonb,false) version",historicCourse,JSON.stringify(doc))).rows)
    .toEqual([{version:3}]);
  const {rows:[{id:newId}]}=await db.query<{id:string}>("select public.submit_teaching_version($1,3,array['lesson'])->>0 id",[historicCourse]);
  await query("select public.change_teaching_submission($1,'submitted','accepted','검토 완료')",newId);
  await query("select public.save_teaching_document_header($1,3,$2::jsonb)",historicCourse,JSON.stringify({teachers:"제출 이후 지도교사"}));
  const result=await db.query<{detail:unknown}>("select public.read_teaching_submission($1) detail union all select public.read_teaching_submission($2) detail",[historicSubmission,newId]);
  expect(result.rows[0].detail).toMatchObject({version:1,status:"changes_requested",content:before.content});
  expect(result.rows[0].detail).not.toHaveProperty("header_print");
  expect(result.rows[1].detail).toMatchObject({version:3,status:"accepted",content:[{title:"수정 제출용 단원"}],
    header_print:expect.arrayContaining([expect.objectContaining({id:"teachers",value:"제출 당시 지도교사"})])});
});

it("publishes only snapshot creative area and audit flags to members",async()=>{
  const planId="30000000-0000-4000-8000-000000000311";
  const activityId="40000000-0000-4000-8000-000000000311";
  const unrelatedId="40000000-0000-4000-8000-000000000312";
  const snapshot={format:"eduplan-curriculum-v2",cohortYear:2039,weeks:{"2039":{count:16,status:"confirmed"}},cells:[],
    creativeActivityGroups:{[activityId]:"동아리활동",[unrelatedId]:"진로활동"},sportsClubActivities:{[activityId]:true,[unrelatedId]:false}};
  await db.exec("reset role");
  await query("insert into curriculum_plans(id,workspace_id,cohort_year) values($1,$2,2039)",planId,school);
  await query("insert into curriculum_design_snapshots(plan_id,workspace_id,version,document,hours,confirmed_by) values($1,$2,1,$3::jsonb,$4::jsonb,$5)",planId,school,JSON.stringify(snapshot),JSON.stringify([{subject_id:activityId,grade:1,semester:1,hours:16}]),admin);
  await db.exec("set role authenticated");
  await act(teacher);
  const read="select p->'design' as design from jsonb_array_elements(public.school_curriculum_publications($1)) p where p->>'cohort_year'='2039' and p->'design'->'creativeActivityGroups' ? $2";
  const result=await query(read,school,activityId);
  expect(result.rows).toHaveLength(1);
  expect(result.rows[0]).toMatchObject({design:{creativeActivityGroups:{[activityId]:"동아리활동"},sportsClubActivities:{[activityId]:true}}});
  expect((result.rows[0] as {design:{creativeActivityGroups:Record<string,string>}}).design.creativeActivityGroups[unrelatedId]).toBeUndefined();
  await act(outsider);
  expect((await query(read,school,activityId)).rows).toEqual([]);
  await act(admin);
});

it("round-trips an explicitly grouped activity through saved curriculum, publication, timetable and workbook",async()=>{
  const cohort=2038;
  const planId="30000000-0000-4000-8000-000000000381";
  const first="40000000-0000-4000-8000-000000000381";
  const second="40000000-0000-4000-8000-000000000382";
  const newGroup="50000000-0000-4000-8000-000000000381";
  const base=recoveryPreviewContext();
  await db.exec("reset role");
  const existing=await db.query<{id:string}>("select id from subject_groups where workspace_id=$1 and name='창의적 체험활동'",[school]);
  const groupId=existing.rows[0]?.id??newGroup;
  if(!existing.rows.length)await query("insert into subject_groups(id,workspace_id,name) values($1,$2,'창의적 체험활동')",groupId,school);
  await query("insert into subjects(id,workspace_id,group_id,name) values($1,$3,$4,'가상 탐구 동아리'),($2,$3,$4,'가상 스포츠동아리')",first,second,school,groupId);
  await query("insert into curriculum_plans(id,workspace_id,cohort_year) values($1,$2,$3)",planId,school,cohort);
  await db.exec("set role authenticated");
  await act(admin);
  await query("select public.curriculum_design_acquire($1)",planId);
  const doc:CurriculumDocument={format:"eduplan-curriculum-v2",cohortYear:cohort,weeks:{[String(cohort)]:{count:16,status:"confirmed"}},
    creativeActivityGroups:{[first]:"동아리활동",[second]:"진로활동"},
    sportsClubActivities:{[first]:true,[second]:false},
    cells:[first,second].map((subjectId,i)=>({subjectId,grade:1,semester:1,weekly:i+1,manual:0,adjustments:[]}))};
  const saveSql="select public.curriculum_design_save($1,1,0,$2::jsonb) result";
  await expect(query(saveSql,planId,JSON.stringify({...doc,sportsClubActivities:{[second]:true}}))).rejects.toThrow(/동아리활동/);
  const saved=await db.query<{result:{planVersion:number;documentVersion:number}}>(saveSql,[planId,JSON.stringify(doc)]);
  const versions=saved.rows[0].result;
  expect(versions).toMatchObject({planVersion:2,documentVersion:1});
  const read=await db.query<{result:{document:CurriculumDocument}}>("select public.read_curriculum_design($1) result",[planId]);
  const reopened=read.rows[0].result.document;
  expect(reopened).toMatchObject({creativeActivityGroups:doc.creativeActivityGroups,sportsClubActivities:doc.sportsClubActivities});
  await query("select public.curriculum_design_confirm_version($1,$2,$3)",planId,versions.planVersion,versions.documentVersion);
  await act(teacher);
  const published=await db.query<{result:CurriculumPublication[]}>("select public.school_curriculum_publications($1) result",[school]);
  const publication=published.rows[0].result.find(p=>p.cohort_year===cohort)!;
  expect(publication.design?.creativeActivityGroups).toEqual(doc.creativeActivityGroups);
  expect(publication.design?.sportsClubActivities).toEqual(doc.sportsClubActivities);
  expect(publication.hours.filter(h=>h.hours>0).map(h=>[h.subject_id,h.hours]).sort()).toEqual([[first,16],[second,32]]);
  const context={...base,year:{...base.year!,year:cohort},grades:[1],
    groups:[{...base.groups[0],id:groupId,name:"창의적 체험활동"}],
    subjects:[{...base.subjects[0],id:first,group_id:groupId,name:"가상 탐구 동아리"},{...base.subjects[0],id:second,group_id:groupId,name:"가상 스포츠동아리"}],
    classes:[{...base.classes[0],grade:1,class_number:1}],semesters:[{...base.semesters[0],number:1,start_date:"2038-03-08",end_date:"2038-03-12"}],
    plans:[{...base.plans[0],id:planId,cohort_year:cohort}],hours:[],events:[],curriculumPublications:[publication],operations:undefined};
  const targets=curriculumTargets(cohort,context);
  expect(targetHours(targets[0],"동아리")).toBe(16);
  expect(targetHours(targets[0],"진로")).toBe(32);
  expect(targetHours(targets[0],"창체")).toBe(48);
  const timetable=newTimetableDocument(context);
  expect(timetable.subjects.find(s=>s.id===first)?.kind).toBe("creative_club");
  expect(timetable.subjects.find(s=>s.id===second)?.kind).toBe("creative_career");
  const classId=context.classes[0].id;
  timetable.weekly=[first,second].map((subjectId,i)=>({id:"lesson-"+i,scope:"class" as const,scopeId:classId,weekday:1,period:i+1,subjectId,teacherId:"",room:""}));
  const operations={effectiveTimetables:[{id:"fixture",starts_on:"2038-03-01",document:timetable}]};
  const data={...context,operations};
  const calendar=defaultAnnual([1]);
  const report=calculateAcademic(cohort,calendar,data.grades,data.semesters,data.classes,true,academicTimetableLookup(cohort,operations,data));
  expect(report.classTotals.find(r=>r.semester===1)?.counts).toMatchObject({"동아리":1,"진로":1});
  const book=await buildAcademicWorkbook(cohort,calendar,data,{paper:"A4",grade:1,semester:1},"검증");
  expect(book.getWorksheet("시수 확보 현황")?.getCell("I2").value).toBe(48);
  const tables=buildSchoolTables(cohort,calendar,data,{paper:"A4",grade:1,semester:1,selected:["creative"]},"가상 중학교","검증");
  const total=tables[0].rows.at(-1)!;
  expect(total.slice(6,10)).toEqual([0,1,1,0]);
  const curriculumBook=new Workbook();
  await curriculumBook.xlsx.load(await exportCurriculumWorkbook({context,view:"cohort",cohort,documents:{[planId]:reopened},layout:"modern"}) as never);
  const sheet=curriculumBook.getWorksheet("학기별 시수")!;
  const rows=sheet.getRows(2,sheet.rowCount-1)!;
  expect(rows.find(r=>r.getCell(2).value==="가상 탐구 동아리")?.getCell(6).value).toBe(16);
  expect(rows.find(r=>r.getCell(2).value==="가상 스포츠동아리")?.getCell(6).value).toBe(32);
  await act(outsider);
  const denied=await db.query<{result:CurriculumPublication[]}>("select public.school_curriculum_publications($1) result",[school]);
  expect(denied.rows[0].result).toEqual([]);
  await act(admin);
},30000);
