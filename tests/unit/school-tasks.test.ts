import { readFileSync, readdirSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  compareActiveTasks,
  isWithinCompletedRetention,
  resolveSchoolTask,
  taskAudience,
  taskCommandSchema,
  taskDateDisplay,
  taskOverdue,
  urgentTask,
  taskPlanSources,
  taskSaveSchema,
  type SchoolTask,
} from "../../src/lib/school-tasks";
import type { SchoolPlanPublication } from "../../src/lib/school-publications";

const id = (n: number) => `16800000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const [sender, a, b, admin, other, unlinked] = [1, 2, 3, 4, 5, 6].map(id);
const [school, outsideSchool, year, outsideYear, firstClass, secondClass] = [10, 11, 12, 13, 14, 15].map(id);
const [sendTeacher, teacherA, teacherB, teacherOther] = [20, 21, 22, 23].map(id);
const versionOneSource = { id: "published-work", text: "교육과정 자료", date: "2026-12-03", department: "교무부", kind: "업무" };
const taskInput = { kind: "distributed", title: "자료 제출", description: "", department: "교무부",
  due_date: "2026-12-12", due_time: "16:30", resources: [], audience: [] as { teacher_id: string; user_id: string }[] };
const pool = [
  { teacher_id: sendTeacher, user_id: sender }, { teacher_id: teacherA, user_id: a }, { teacher_id: teacherB, user_id: b },
];
const taskMock = {
  id: id(99), title: "최초 업무", source_business_id: versionOneSource.id,
  deadline_from_source: true, due_date: null, due_time: "16:30:00",
} as SchoolTask;

it("uses calendar dates through overdue and retains automatic urgency without a flag", () => {
  expect(urgentTask("2028-03-01","2028-02-28")).toBe(true);
  expect(urgentTask("2028-03-02","2028-02-28")).toBe(false);
  expect(urgentTask("2025-12-31","2026-04-01")).toBe(true);
  expect(urgentTask(null,"2026-04-01",true)).toBe(true);
  expect(urgentTask(null,"2026-04-01")).toBe(false);
});

describe("task audiences and published sources", () => {
  it("unions department, homeroom and individual targets and reports deadlines at local time", () => {
    const roster = pool.map((teacher, index) => ({ ...teacher, display_name: String(index),
      department: index < 2 ? "교무부" : "연구부", grade: index === 0 ? null : index }));
    expect(taskAudience(roster, { all: false, homerooms: false, departments: ["교무부"], grades: [1], teachers: [teacherA] })
      .map((row) => row.teacher_id)).toEqual([sendTeacher, teacherA]);
    expect(taskAudience(roster, { all: true, homerooms: true, departments: [], grades: [], teachers: [teacherA] })).toHaveLength(3);
    expect(taskOverdue("2026-11-27", "16:30", "2026-11-27", "16:29")).toBe(false);
    expect(taskOverdue("2026-11-27", "16:30", "2026-11-27", "16:30")).toBe(true);
    expect(taskOverdue("2026-11-27", null, "2026-11-27", "23:59")).toBe(false);
    expect(taskOverdue("2026-11-27", null, "2026-11-28", "00:00")).toBe(true);
  });
  it("follows effective releases and keeps the last published identity and date if the item is removed", () => {
    const releases: SchoolPlanPublication[] = [
      { id: id(32), domain: "plans", starts_on: "2026-03-01", source_version: 1, published_at: "2026-03-01", payload: { business: [versionOneSource] } },
      { id: id(33), domain: "plans", starts_on: "2026-11-27", source_version: 2, published_at: "2026-04-01", payload: { business: [{ ...versionOneSource, text: "변경된 자료", date: "2026-12-04" }] } },
      { id: id(34), domain: "plans", starts_on: "2026-12-06", source_version: 3, published_at: "2026-04-02", payload: { business: [] } },
    ].map((release) => ({
      ...release, domain: "plans", workspace_id: school, academic_year_id: year, published_by: admin, change_note: "",
    }));
    const resolve = (today: string, task = taskMock) => resolveSchoolTask(task, taskPlanSources(releases, 2026, today));
    expect(resolve("2026-11-26")).toMatchObject({ title: "교육과정 자료", dueDate: "2026-12-03", sourceMissing: false });
    expect(resolve("2026-11-27")).toMatchObject({ title: "변경된 자료", dueDate: "2026-12-04", sourceMissing: false });
    expect(resolve("2026-12-07")).toMatchObject({ title: "변경된 자료", dueDate: "2026-12-04", sourceMissing: true });
    expect(resolve("2026-12-07", { ...taskMock, deadline_from_source: false, due_date: "2026-12-30" }).dueDate).toBe("2026-12-30");
  });
});

describe("school task database boundaries", () => {
  const db = new PGlite();
  const q = (sql: string, ...params: unknown[]) => db.query(sql, params);
  const as = (actor: string) => q("select set_config('request.jwt.claim.sub',$1,false)", actor);
  const save = (task: string, version: number, values: unknown, workspace = school, yearId = year) =>
    q("select public.save_school_task($1,$2,$3,$4,$5::jsonb)", workspace, yearId, task, version, JSON.stringify(values));
  const change = (task: string, version: number, command: string, input: unknown = {}, workspace = school) =>
    q("select public.change_school_task($1,$2,$3,$4,$5::jsonb)", workspace, task, version, command, JSON.stringify(input));
  const visible = (task: string) => q("select id from school_tasks where id=$1", task);
  const statuses = (task: string) => q("select teacher_id,completed_at is not null as completed,removed_at is not null as removed from school_task_recipients where task_id=$1 order by teacher_id", task);

  beforeAll(async () => {
    await db.exec(`
      create role anon; create role authenticated; create role service_role;
      create schema auth; create schema extensions; create schema vault;
      create table vault.decrypted_secrets(id uuid,decrypted_secret text);
      create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,raw_user_meta_data jsonb default '{}');
      create function auth.uid() returns uuid language sql stable as
        $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
      create function extensions.jsonb_matches_schema(json,jsonb) returns boolean language sql immutable as $$select true$$;
      create function auth.role() returns text language sql stable as $$select 'service_role'::text$$;
      grant usage on schema auth,extensions to authenticated,anon;
      grant execute on function auth.uid() to authenticated,anon;
    `);
    const dir = "supabase/migrations";
    for (const migration of readdirSync(dir).filter((name) => name.endsWith(".sql")).sort()) {
      await db.exec(readFileSync(`${dir}/${migration}`, "utf8")
        .replace(/create extension if not exists (pgcrypto|pg_jsonschema|pg_net) with schema extensions;/g, "")
        .replace("create extension if not exists pg_cron;", ""));
    }
    for (const user of [sender, a, b, admin, other, unlinked])
      await q("insert into auth.users(id,email) values($1,$2)", user, `${user}@example.invalid`);
    await q("insert into workspaces(id,kind,owner_id,name) values ($1,'school',$2,'가상 A학교'),($3,'school',$4,'가상 B학교')", school, admin, outsideSchool, other);
    await q("insert into schools(id) values($1),($2)", school, outsideSchool);
    await q("insert into workspace_members(workspace_id,user_id,role) values($1,$2,'admin'),($1,$3,'viewer'),($1,$4,'viewer'),($1,$5,'viewer'),($1,$6,'viewer'),($7,$8,'admin')",
      school, admin, sender, a, b, unlinked, outsideSchool, other);
    await as(admin);
    await q("insert into academic_years(id,workspace_id,year) values($1,$2,2026)", year, school);
    await as(other);
    await q("insert into academic_years(id,workspace_id,year) values($1,$2,2026)", outsideYear, outsideSchool);
    await as(admin);
    await q("insert into classes(id,workspace_id,academic_year_id,grade,class_number) values($1,$2,$3,1,1),($4,$2,$3,2,1)", firstClass, school, year, secondClass);
    for (const [teacher, account, name, workspace, yearId, home] of [
      [sendTeacher, sender, "배포 교원", school, year, null], [teacherA, a, "김가상", school, year, firstClass],
      [teacherB, b, "이가상", school, year, secondClass], [teacherOther, other, "타교 교원", outsideSchool, outsideYear, null],
    ]) {
      await as(workspace === school ? admin : other);
      await q("insert into school_teachers(id,workspace_id) values($1,$2)", teacher, workspace);
      await q(`insert into staff_appointments(workspace_id,academic_year_id,teacher_id,user_id,display_name,department,homeroom_class_id,
        employment,status,target_hours,reduction_hours) values($1,$2,$3,$4,$5,'교무부',$6,'정규','재직',20,0)`,
        workspace, yearId, teacher, account, name, home);
    }
    await as(admin);
    await db.exec("set role authenticated");
    await q("select public.write_shared_work($1,$2,gen_random_uuid(),$3::jsonb)",school,year,
      JSON.stringify({op:"create",items:[{...versionOneSource,department:"교무지원부"}]}));
  }, 45_000);
  afterAll(() => db.close());

  it("allows only the owner of a personal group to read and change it", async () => {
    await as(a);
    const insert = (scope:string) => q("insert into school_task_groups(workspace_id,name,members) values ($1,'자료 검토',array[$2::uuid])",scope,teacherB);
    await insert(school);
    await expect(insert(outsideSchool)).rejects.toMatchObject({code:"42501"});
    await as(admin);
    expect((await q("select name from school_task_groups")).rows).toEqual([]);
    expect((await q("delete from school_task_groups where workspace_id=$1 returning name",school)).rows).toEqual([]);
    await as(a);
    expect((await q("update school_task_groups set name='자료 점검' where workspace_id=$1 returning name",school)).rows).toEqual([{name:"자료 점검"}]);
    expect((await q("delete from school_task_groups where workspace_id=$1 returning name",school)).rows).toHaveLength(1);
  });

  it("keeps a personal task private, including from the school administrator", async () => {
    const task = id(50);
    const values = { ...taskInput, kind: "personal", department: "", title: "나만 보는 할 일", due_date: null, due_time: null };
    await as(a);
    await save(task, 0, values);
    expect((await visible(task)).rows).toHaveLength(1);
    await q("insert into school_task_flags(workspace_id, task_id) values ($1,$2)",school,task);
    expect((await q("select * from school_task_flags")).rows).toHaveLength(1);
    await as(admin);
    expect((await q("select * from school_task_flags")).rows).toHaveLength(0);
    await expect(q("insert into school_task_flags(workspace_id, task_id) values ($1,$2)",school,task)).rejects.toMatchObject({code:"42501"});
    expect((await visible(task)).rows).toEqual([]);
    await expect(change(task, 1, "complete", { completed: true })).rejects.toMatchObject({ code: "42501" });
    await expect(save(task, 1, values)).rejects.toMatchObject({ code: "42501" });
    await as(other);
    expect((await visible(task)).rows).toEqual([]);
    await as(a);
    await change(task, 1, "complete", { completed: true });
    expect((await q("select completed_at is not null as done from school_tasks where id=$1", task)).rows).toEqual([{ done: true }]);
    await change(task, 2, "complete", { completed: false });
    await change(task, 3, "delete");
    expect((await visible(task)).rows).toEqual([]);
  });

  it("takes a deduplicated recipient snapshot and keeps completion, notice and author controls separate", async () => {
    const task = id(51);
    const values = { ...taskInput, audience: [...pool, pool[1]] };
    await as(unlinked);
    expect((await q("select public.school_task_audience($1,$2)", school, year)).rows).toEqual([{ school_task_audience: [] }]);
    await expect(save(task, 0, values)).rejects.toMatchObject({ code: "42501" });
    await as(admin);
    await expect(save(task, 0, values)).rejects.toMatchObject({ code: "42501" });
    await as(sender);
    await expect(save(task, 0, { ...taskInput, audience: [{ teacher_id: teacherOther, user_id: other }] }))
      .rejects.toMatchObject({ code: "40001" });
    await save(task, 0, values);
    expect((await statuses(task)).rows).toHaveLength(3);
    await as(a);
    expect((await visible(task)).rows).toHaveLength(1);
    await expect(save(task, 1, { ...taskInput, title: "탈취" })).rejects.toMatchObject({ code: "42501" });
    await expect(change(task, 1, "cancel")).rejects.toMatchObject({ code: "42501" });
    await expect(q("update school_task_recipients set completed_at=now() where task_id=$1", task))
      .rejects.toMatchObject({ code: "42501" });
    await q("update operation_notifications set read_at=now() where task_id=$1", task);
    expect((await statuses(task)).rows).toEqual([{ teacher_id: teacherA, completed: false, removed: false }]);
    await change(task, 1, "complete", { completed: true });
    await as(b);
    expect((await statuses(task)).rows).toEqual([{ teacher_id: teacherB, completed: false, removed: false }]);
    await as(admin);
    expect((await visible(task)).rows).toEqual([]);
    expect((await statuses(task)).rows).toEqual([]);
    await as(other);
    expect((await visible(task)).rows).toEqual([]);
    await expect(change(task, 1, "complete", { completed: true }, outsideSchool)).rejects.toMatchObject({ code: "42501" });
    await as(sender);
    await save(task, 1, { ...taskInput, title: "마감 변경한 업무", due_date: "2026-12-21" });
    expect((await statuses(task)).rows).toEqual([
      { teacher_id: sendTeacher, completed: false, removed: false },
      { teacher_id: teacherA, completed: true, removed: false },
      { teacher_id: teacherB, completed: false, removed: false },
    ]);
    await change(task, 2, "cancel");
    await as(a);
    expect((await q("select cancelled_at is not null as cancelled from school_tasks where id=$1", task)).rows).toEqual([{ cancelled: true }]);
    expect((await statuses(task)).rows[0]).toMatchObject({ completed: true });
    expect((await q("select title from operation_notifications where task_id=$1 order by task_version", task)).rows)
      .toEqual([{ title: "새 업무 배포" }, { title: "업무 마감 변경" }, { title: "업무 취소" }]);
  });

  it("prevents duplicate source distribution and supports adding, excluding and explicit redo", async () => {
    const task = id(52);
    const values = { ...taskInput, audience: [pool[1]], source_business_id: versionOneSource.id,
      due_date: null, deadline_from_source: true };
    await as(sender);
    await expect(save(task, 0, { ...values, source_business_id: "unpublished-draft" })).rejects.toMatchObject({ code: "22023" });
    await save(task, 0, values);
    await expect(save(id(53), 0, values)).rejects.toMatchObject({ code: "23505" });
    await as(a);
    await change(task, 1, "complete", { completed: true });
    await as(sender);
    await change(task, 1, "remove", { teacher_id: teacherA });
    await as(a);
    expect((await visible(task)).rows).toEqual([]);
    await as(sender);
    await change(task, 2, "add", { audience: [pool[1], pool[2], pool[1]] });
    expect((await statuses(task)).rows).toEqual([
      { teacher_id: teacherA, completed: true, removed: false }, { teacher_id: teacherB, completed: false, removed: false },
    ]);
    await db.exec("reset role");
    await q("update staff_appointments set department='연구부',homeroom_class_id=null where teacher_id=$1", teacherA);
    await db.exec("set role authenticated");
    expect((await statuses(task)).rows).toHaveLength(2);
    await change(task, 3, "redo", { teacher_id: teacherA });
    await as(a);
    expect((await statuses(task)).rows[0]).toMatchObject({ completed: false });
    await expect(change(task, 3, "complete", { completed: true })).rejects.toMatchObject({ code: "40001" });
  });

  it("enforces owner-only RLS on custom task lists, moves tasks safely on delete, blocks distributed moves, and cleans only >30d personal history", async () => {
    const list1 = id(60);
    const list2 = id(61);
    const personalTask = id(62);
    const completedPersonalOld = id(63);
    const completedPersonalRecent = id(64);
    const distributedOld = id(65);

    // 1. User A creates two custom lists, renames/changes icon, and reorders them.
    await as(a);
    await q("select public.save_school_task_list($1,$2,$3::jsonb)", school, list1, JSON.stringify({ name: "수업 준비", icon: "book" }));
    await q("select public.save_school_task_list($1,$2,$3::jsonb)", school, list2, JSON.stringify({ name: "담임 업무", icon: "users" }));
    await q("select public.save_school_task_list($1,$2,$3::jsonb)", school, list1, JSON.stringify({ name: "수업·평가 준비", icon: "graduation" }));
    await q("select public.reorder_school_task_lists($1,$2::uuid[])", school, [list2, list1]);
    expect((await q("select id, name, icon, sort_order from school_task_lists order by sort_order")).rows).toEqual([
      { id: list2, name: "담임 업무", icon: "users", sort_order: 0 },
      { id: list1, name: "수업·평가 준비", icon: "graduation", sort_order: 1 },
    ]);

    // 2. Neither school admin nor other workspace users can view, edit, delete, reorder, or assign into User A's lists.
    for (const intruder of [admin, b, other]) {
      await as(intruder);
      expect((await q("select id from school_task_lists where id in ($1,$2)", list1, list2)).rows).toEqual([]);
      await expect(q("select public.save_school_task_list($1,$2,$3::jsonb)", school, list1, JSON.stringify({ name: "탈취", icon: "list" }))).rejects.toMatchObject({ code: "42501" });
      await expect(q("select public.delete_school_task_list($1,$2)", school, list1)).rejects.toMatchObject({ code: "42501" });
      await expect(q("select public.reorder_school_task_lists($1,$2::uuid[])", school, [list1])).rejects.toMatchObject({ code: "42501" });
    }
    await as(b);
    await expect(save(id(66), 0, { ...taskInput, kind: "personal", department: "", title: "남의 목록", due_date: null, due_time: null, list_id: list1 }))
      .rejects.toMatchObject({ code: "42501" });

    // 3. User A creates a personal task in list1, moves it to list2, and creates recent/old completed tasks in list2.
    await as(a);
    await save(personalTask, 0, { ...taskInput, kind: "personal", department: "", title: "지도안 작성", due_date: null, due_time: null, list_id: list1 });
    expect((await q("select list_id from school_tasks where id=$1", personalTask)).rows).toEqual([{ list_id: list1 }]);
    await change(personalTask, 1, "move", { list_id: list2 });
    expect((await q("select list_id, version from school_tasks where id=$1", personalTask)).rows).toEqual([{ list_id: list2, version: 2 }]);

    await save(completedPersonalRecent, 0, { ...taskInput, kind: "personal", department: "", title: "최근 완료 업무", due_date: null, due_time: null, list_id: list2 });
    await change(completedPersonalRecent, 1, "complete", { completed: true });
    await save(completedPersonalOld, 0, { ...taskInput, kind: "personal", department: "", title: "35일 전 완료 업무", due_date: null, due_time: null, list_id: list2 });
    await change(completedPersonalOld, 1, "complete", { completed: true });

    // 4. Deleting list2 preserves both active and completed tasks by moving them to Personal (list_id = null).
    await q("select public.delete_school_task_list($1,$2)", school, list2);
    expect((await q("select id, list_id, completed_at is not null as done from school_tasks where id in ($1,$2,$3) order by id",
      personalTask, completedPersonalOld, completedPersonalRecent)).rows).toEqual([
      { id: personalTask, list_id: null, done: false },
      { id: completedPersonalOld, list_id: null, done: true },
      { id: completedPersonalRecent, list_id: null, done: true },
    ]);

    // 5. Distributed tasks cannot be assigned to or moved into a custom list.
    await as(sender);
    await expect(save(distributedOld, 0, { ...taskInput, audience: [pool[1]], list_id: list1 })).rejects.toMatchObject({ code: "22023" });
    await save(distributedOld, 0, { ...taskInput, audience: [pool[1]] });
    await as(a);
    await expect(change(distributedOld, 1, "move", { list_id: list1 })).rejects.toMatchObject({ code: "42501" });
    await change(distributedOld, 1, "complete", { completed: true });

    // 6. Backdate both old personal task and distributed recipient completion > 30 days, then run retention cleanup.
    await db.exec("reset role");
    await q("update school_tasks set completed_at = now() - interval '35 days' where id = $1", completedPersonalOld);
    await q("update school_task_recipients set completed_at = now() - interval '35 days' where task_id = $1 and user_id = $2", distributedOld, a);
    await db.exec("set role authenticated");

    await as(a);
    const cleaned = await q("select public.cleanup_my_expired_personal_tasks($1, 30) as removed", school);
    expect(cleaned.rows).toEqual([{ removed: 1 }]);
    expect((await visible(completedPersonalOld)).rows).toEqual([]);
    expect((await visible(completedPersonalRecent)).rows).toHaveLength(1);
    expect((await visible(personalTask)).rows).toHaveLength(1);
    // Distributed original & recipient completion record remain completely untouched!
    expect((await visible(distributedOld)).rows).toHaveLength(1);
    await as(sender);
    expect((await statuses(distributedOld)).rows).toEqual([{ teacher_id: teacherA, completed: true, removed: false }]);

    // 7. Re-running the migration SQL must succeed idempotently.
    await db.exec("reset role");
    await db.exec(readFileSync("supabase/migrations/20261223060000_school_task_lists.sql", "utf8"));
    await db.exec("set role authenticated");
  });
  it("resolves current duty departments from a prior appointment without changing receipts",async()=>{
    await db.exec("reset role");
    await as(admin);
    await q("insert into academic_years(id,workspace_id,year) values($1,$2,2025)",id(801),school);
    await q(`insert into staff_appointments(id,workspace_id,academic_year_id,teacher_id,user_id,display_name,department,employment,status,target_hours,reduction_hours)
      values($1,$2,$3,$4,$5,'김가상','옛 부서','정규','재직',20,0)`,id(802),school,id(801),teacherA,a);
    await db.exec("set role authenticated");
    await q(`select public.duty_book($1,0,$2::jsonb,(now() at time zone 'Asia/Seoul')::date)`,school,
      JSON.stringify(["연구부","교무부"].map((department,i)=>({id:id(810+i),department,title:"지원",people:[id(802)],permissions:[]}))));
    await as(sender);
    const result=await q("select public.school_task_audience($1,$2) roster",school,year);
    expect((result.rows[0] as {roster:unknown[]}).roster).toContainEqual(expect.objectContaining({teacher_id:teacherA,departments:["교무부","연구부"]}));
  });

  it("only links an unambiguous verified caller, with a fresh eligibility check", async()=>{
    const options=()=>q("select * from public.my_school_options()");
    const link=()=>q("select public.link_my_school($1)",school);
    await db.exec("reset role");
    await q("update staff_appointments set user_id=null where teacher_id=$1",teacherB);
    await q("insert into private.roster_contacts values($1,$2,$3)",school,teacherB,unlinked+"@example.invalid");
    await as(unlinked);
    await db.exec("set role authenticated");
    expect((await options()).rows).toEqual([]);
    await expect(link()).rejects.toThrow();
    await db.exec("reset role");
    await q("update auth.users set email_confirmed_at=now() where id=$1",unlinked);
    await db.exec("set role authenticated");
    expect((await options()).rows).toEqual([{school_id:school,school_name:"가상 A학교",region:""}]);
    await db.exec("reset role");
    await q("insert into private.roster_contacts values($1,$2,$3)",school,teacherA,unlinked+"@example.invalid");
    await db.exec("set role authenticated");
    await expect(link()).rejects.toThrow();
    await db.exec("reset role");
    await q("delete from private.roster_contacts where teacher_id=$1",teacherA);
    await db.exec("set role authenticated");
    await expect(q("select public.link_my_school($1)",outsideSchool)).rejects.toThrow();
    await link();
    await expect(link()).rejects.toThrow();
    expect((await options()).rows).toEqual([]);
  });

  it("requires explicit owner handover to a co-admin in the same school",async()=>{
    const transfer=(target:string)=>q("select public.transfer_school_owner($1,$2)",school,target);
    await as(admin);
    await expect(transfer(a)).rejects.toThrow();
    await expect(transfer(other)).rejects.toThrow();
    await q("select public.manage_member($1,$2,'admin')",school,a);
    await as(a);
    await expect(q("select public.manage_member($1,$2,null)",school,admin)).rejects.toThrow();
    await expect(transfer(a)).rejects.toThrow();
    await as(admin);
    await transfer(a);
    await expect(transfer(a)).rejects.toThrow();
    expect((await q("select owner_id from workspaces where id=$1",school)).rows).toEqual([{owner_id:a}]);
    expect((await q("select private.workspace_role($1) role",school)).rows).toEqual([{role:"admin"}]);
    await expect(q("select * from private.owner_transfers")).rejects.toThrow();
  });

});

it("accepts existing PostgreSQL task UUIDs without weakening ownership checks",()=>{
 const legacy="12345678-1234-1234-1234-123456789abc";
 const command={workspace:school,id:legacy,version:1,command:"complete",completed:true};
 expect(taskCommandSchema.safeParse(command).success).toBe(true);
 expect(taskCommandSchema.safeParse({...command,completed:false}).success).toBe(true);
 expect(taskCommandSchema.safeParse({workspace:school,id:legacy,version:1,command:"move",list_id:null}).success).toBe(true);
 expect(taskCommandSchema.safeParse({...command,id:"not-a-uuid"}).success).toBe(false);
 expect(taskCommandSchema.safeParse({...command,version:0}).success).toBe(false);
 expect(taskSaveSchema.safeParse({workspace:school,year,id:legacy,version:1,kind:"personal",title:"기존 할 일",description:"",department:"",due_date:null,due_time:null,resources:[],submission_url:null,source_business_id:null,deadline_from_source:false}).success).toBe(true);
 expect(taskSaveSchema.safeParse({workspace:school,year,id:legacy,version:1,kind:"distributed",list_id:legacy,title:"배포",description:"",department:"",due_date:null,due_time:null,resources:[],submission_url:null,source_business_id:null,deadline_from_source:false}).success).toBe(false);
});

describe("task sorting, KST date display, and 30-day completed retention", () => {
  it("orders overdue -> today -> upcoming -> undated with stable tie-breaking", () => {
    const today = "2026-12-23";
    const clock = "10:00";
    const items = [
      { task: { id: "u2", created_at: "2026-12-02T00:00:00Z" }, detail: { dueDate: null, dueTime: null } },
      { task: { id: "up2", created_at: "2026-12-01T00:00:00Z" }, detail: { dueDate: "2026-12-28", dueTime: null } },
      { task: { id: "today1", created_at: "2026-12-01T00:00:00Z" }, detail: { dueDate: "2026-12-23", dueTime: "15:00" } },
      { task: { id: "over1", created_at: "2026-12-01T00:00:00Z" }, detail: { dueDate: "2026-12-22", dueTime: null } },
      { task: { id: "over2", created_at: "2026-12-01T00:00:00Z" }, detail: { dueDate: "2026-12-23", dueTime: "09:00" } },
      { task: { id: "up1", created_at: "2026-12-01T00:00:00Z" }, detail: { dueDate: "2026-12-24", dueTime: null } },
      { task: { id: "u1", created_at: "2026-12-01T00:00:00Z" }, detail: { dueDate: null, dueTime: null } },
    ];
    const sorted = [...items].sort((a, b) => compareActiveTasks(a, b, today, clock)).map((x) => x.task.id);
    expect(sorted).toEqual(["over1", "over2", "today1", "up1", "up2", "u1", "u2"]);
  });

  it("formats overdue date, today label, upcoming date, and omits undated", () => {
    expect(taskDateDisplay("2026-12-20", null, "2026-12-23", "10:00")).toEqual({ tone: "overdue", text: "12월 20일" });
    expect(taskDateDisplay("2026-12-23", null, "2026-12-23", "10:00")).toEqual({ tone: "today", text: "오늘" });
    expect(taskDateDisplay("2026-12-23", "15:00", "2026-12-23", "10:00")).toEqual({ tone: "today", text: "오늘 15:00" });
    expect(taskDateDisplay("2026-12-23", "09:30", "2026-12-23", "10:00")).toEqual({ tone: "overdue", text: "12월 23일 09:30" });
    expect(taskDateDisplay("2026-12-25", null, "2026-12-23", "10:00")).toEqual({ tone: "upcoming", text: "12월 25일" });
    expect(taskDateDisplay(null, null, "2026-12-23", "10:00")).toBeNull();
  });

  it("enforces 30-day rolling completed history retention", () => {
    const now = Date.parse("2026-12-23T06:00:00Z");
    expect(isWithinCompletedRetention("2026-12-22T06:00:00Z", now)).toBe(true);
    expect(isWithinCompletedRetention("2026-11-24T06:00:00Z", now)).toBe(true);
    expect(isWithinCompletedRetention("2026-11-22T05:59:59Z", now)).toBe(false);
    expect(isWithinCompletedRetention(null, now)).toBe(false);
  });
});

