import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, expect, it } from "vitest";

// Run the old public wrapper and replacement function against isolated tables.
// Emulate Supabase Auth and can_plan only. No remote database is needed.
const db = new PGlite();
const migration = (name: string) => readFileSync(`supabase/migrations/${name}.sql`, "utf8");
const school = "11111111-1111-4111-8111-111111111111";
const course = "22222222-2222-4222-8222-222222222222";
const first = "33333333-3333-4333-8333-333333333333";
const second = "44444444-4444-4444-8444-444444444444";
const plans = JSON.stringify([{id: second, version: 3}, {id: first, version: 1}]);
const remove = (versions = plans) => db.query("select public.delete_subject($1,$2,$3::jsonb)", [school, course, versions]);
const cell = {subjectId:course, weekly:0, manual:0, adjustments:[]};
const doc = JSON.stringify({format:"eduplan-curriculum-v2",cells:[cell]});
beforeAll(async () => {
  await db.exec(`
    create role anon; create role authenticated;
    create schema private; create schema auth;
    grant usage on schema private to authenticated;
    create function auth.uid() returns uuid language sql as $$select '${school}'::uuid$$;
    create function private.can_plan(uuid,text) returns boolean language sql as $$
      select $1='${school}' and $2='curriculum' and current_setting('test.permission',true)::boolean $$;
    create table workspaces(id uuid primary key);
    create table subjects(id uuid primary key, workspace_id uuid, name text);
    create table curriculum_plans(id uuid primary key, workspace_id uuid, version int, updated_at timestamptz);
    create table curriculum_hours(workspace_id uuid, subject_id uuid references subjects, plan_id uuid, hours int);
    create table curriculum_term_inputs(workspace_id uuid, subject_id uuid references subjects, plan_id uuid, weekly numeric, manual numeric);
    create table curriculum_term_adjustments(plan_id uuid, subject_id uuid);
    create table teaching_courses(workspace_id uuid, subject_id uuid references subjects on delete set null);
    create table curriculum_design_documents(workspace_id uuid, document jsonb);
    create table curriculum_design_revisions(workspace_id uuid, document jsonb);
    create table curriculum_design_snapshots(workspace_id uuid, document jsonb, hours jsonb);
    create table activity_log(workspace_id uuid,actor_id uuid,action text,label text);
    insert into workspaces values ('${school}');
    insert into subjects values ('${course}','${school}','국어');
    insert into curriculum_plans values ('${first}','${school}',1), ('${second}','${school}',3);
    insert into curriculum_hours values ('${school}','${course}','${second}',0);
    insert into curriculum_term_inputs values ('${school}','${course}','${first}',0,0);
    insert into curriculum_design_revisions values ('${school}','${doc}');
  `);
  await db.exec(migration("20261108161524_subject_deletion"));
  await db.exec(migration("20261213080000_protect_used_subjects"));
}, 30000);
afterAll(() => db.close());

it("checks permission and the entire plan set before touching any subject", async () => {
  await db.exec("set role authenticated");
  await expect(remove()).rejects.toThrow(/권한/);
  await db.exec("set test.permission='true'");
  await expect(remove("[]")).rejects.toThrow(/변경/);
  await db.exec("reset role");
});
it.each([
  ["other cohort", "update curriculum_hours set hours=68"],
  ["manual correction", "update curriculum_term_inputs set manual=-2"],
  ["term adjustment", `insert into curriculum_term_adjustments values ('${first}','${course}')`],
  ["teaching reference", `insert into teaching_courses values ('${school}','${course}')`],
  ["saved hours", `insert into curriculum_design_snapshots values ('${school}','${doc}','[{"subject_id":"${course}","hours":34}]')`],
  ["previous revision", `update curriculum_design_revisions set document='${JSON.stringify({format:"eduplan-curriculum-v2",cells:[{...cell,weekly:2}]})}'`],
  ["elective", `insert into curriculum_design_documents values ('${school}','{"format":"eduplan-curriculum-v2","cells":[],"choiceSets":[{"subjectIds":["${course}"]}]}')`],
  ["unreadable cells", "update curriculum_design_revisions set document='{}'"],
])("preserves a subject with %s", async (_, seed) => {
  await db.exec("begin; " + seed + "; set local role authenticated; set local test.permission='true'");
  try {
    await expect(remove()).rejects.toThrow(/삭제할 수 없습니다/);
  } finally {
    await db.exec("rollback");
  }
});
it("removes only unused projections, keeps history and advances all versions once", async () => {
  await db.exec("set role authenticated; set test.permission='true'");
  await remove();
  await db.exec("reset role");
  for (const table of ["subjects","curriculum_term_inputs","curriculum_hours"])
    expect((await db.query("select * from " + table)).rows).toEqual([]);
  expect((await db.query("select document from curriculum_design_revisions")).rows).toEqual([{document: JSON.parse(doc)}]);
  expect((await db.query("select version from curriculum_plans order by id")).rows).toEqual([{version:2},{version:4}]);
  expect((await db.query("select action from activity_log")).rows).toEqual([{action:"delete"}]);
});
