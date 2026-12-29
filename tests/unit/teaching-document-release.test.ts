import {PGlite} from "@electric-sql/pglite";
import {readFileSync} from "node:fs";
import {it,expect} from "vitest";
import {emptyTeachingDocument,emptyAssessment} from "../../src/lib/teaching";
import {personalDraft} from "../../src/lib/dynamic-teaching-draft";
import {linkWeeks,projectOperatingPlan} from "../../src/lib/operating-plan";

const load=(name:string)=>readFileSync("supabase/migrations/"+name+".sql","utf8");
const section=(file:string,start:string,end:string)=>file.slice(file.indexOf(start),file.indexOf(end,file.indexOf(start)));
it("commits one linked revision and rolls it back on either conflict, bad references or missing rights",async()=>{
 const db=new PGlite();
 const id=()=>crypto.randomUUID(),course=id(),user=id(),school=id();
 try{
  await db.exec(`
    create schema private;create schema extensions;create schema auth;create role authenticated;create role anon;
    create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('app.uid',true),'')::uuid$$;
    create function private.teaching_plan_write_access(uuid) returns boolean language sql stable as $$select auth.uid()='${user}' and $1='${course}'$$;
    create table public.teaching_courses(id uuid primary key,workspace_id uuid,academic_year_id uuid,semester int,grade int,subject_id uuid,archived boolean,visibility text,version int,updated_at timestamptz);
    insert into public.teaching_courses values('${course}','${school}',gen_random_uuid(),2,1,gen_random_uuid(),false,'private',1,now());
    create table public.teaching_plans(course_id uuid,document jsonb);
    insert into public.teaching_plans values('${course}','${JSON.stringify(emptyTeachingDocument(2))}');
    create table public.teaching_plan_versions(course_id uuid,version int,document jsonb,course_snapshot jsonb default '{}',primary key(course_id,version));
    insert into public.teaching_plan_versions(course_id,version,document) select course_id,1,document from public.teaching_plans;
    create table public.achievement_standards(id uuid,workspace_id uuid,code text,content text);
    create table private.dynamic_teaching_drafts(course_id uuid,semester int,version int,payload jsonb,updated_by uuid,updated_at timestamptz default now(),primary key(course_id,semester));
    create table private.teaching_template_catalog_versions(workspace_id uuid,academic_year_id uuid,version int,settings jsonb);
    create table public.events(id uuid,workspace_id uuid,academic_year_id uuid);
    create function extensions.jsonb_matches_schema(json,jsonb) returns boolean language sql immutable as $$select true$$;
    create function private.validate_teaching_document(jsonb,uuid,int) returns void language plpgsql as $$begin end$$;
    create function private.teaching_replace_links(uuid,uuid,jsonb) returns void language plpgsql as $$begin end$$;
    create function private.teaching_record_revision(uuid,text) returns void language sql as $$
      insert into public.teaching_plan_versions(course_id,version,document)
      select c.id,c.version,p.document from public.teaching_courses c join public.teaching_plans p on c.id=p.course_id where c.id=$1
    $$;
    set app.uid='${user}';
  `);
  await db.exec(section(load("20261116231649_source_20261115232408_teaching_plan_collaborators_and_copy_scope"),
    "create or replace function private.save_teaching_plan(","create or replace function private.save_teaching_course("));
  await db.exec(section(load("20261202162430_dynamic_teaching_draft"),
    "create function private.save_dynamic_teaching_draft(","create function public.read_dynamic_teaching_draft("));
  const old=load("20261202215635_dynamic_lesson_release");
  await db.exec(old.slice(old.lastIndexOf("do $migration$")));
  await db.exec(load("20261202222128_keep_dynamic_lesson_after_assessment_edits").split("create or replace function private.carry_dynamic_lesson_revision")[0]);
  await db.exec(load("20261221000100_teaching_document_release"));
  const draft=personalDraft(id),doc=emptyTeachingDocument(2);
  const item={...emptyAssessment(),name:"우리말 탐구"};
  doc.evaluations[0].items.push(item);
  draft.table=linkWeeks(draft.table,item.id,new Set([draft.table.rows[0].id]));
  const write=(version:number,expected:number,source=draft)=>db.query<{result:{tables:{references:{label:string}[]}[];course_version:number}}>(
    "select public.save_teaching_document_release($1,2,$2,$3,$4::text::jsonb,$5::text::jsonb) result",
    [course,version,expected,JSON.stringify(source),JSON.stringify(projectOperatingPlan(doc,draft.table,[],2,2,[]))]);
  const saved=(await write(1,0)).rows[0].result;
  expect(saved.course_version).toBe(2);
  expect(saved.tables[0].references[0].label).toBe("우리말 탐구");
  item.name="바뀐 이름";
  await expect(write(1,1)).rejects.toThrow(/버전/);
  await expect(write(2,0)).rejects.toThrow(/버전/);
  const unlinked=structuredClone(draft);
  unlinked.table=linkWeeks(draft.table,id(),new Set([draft.table.rows[0].id]));
  await expect(write(2,1,unlinked)).rejects.toThrow(/연결 원본/);
  await db.exec("set app.uid='';");
  await expect(write(2,1)).rejects.toThrow(/권한/);
  const result=await db.query("select c.version,d.version draft,p.document#>>'{evaluations,0,items,0,name}' name from teaching_courses c, private.dynamic_teaching_drafts d,teaching_plans p");
  expect(result.rows).toEqual([{version:2,draft:1,name:"우리말 탐구"}]);
  expect((await db.query("select count(*)::integer n from teaching_plan_versions")).rows[0]).toEqual({n:2});
  await db.exec(`set app.uid='${user}';`);
  expect((await write(2,1)).rows[0].result.tables[0].references[0].label).toBe("바뀐 이름");
  expect((await db.query("select course_snapshot#>>'{dynamic_lesson,0,references,0,label}' name from teaching_plan_versions where version=2")).rows[0]).toEqual({name:"우리말 탐구"});
 }finally{await db.close();}
},30000);
