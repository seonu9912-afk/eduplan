import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const db = new PGlite();
const a = "10000000-0000-4000-8000-000000000001";
const b = "10000000-0000-4000-8000-000000000002";
const ay = "20000000-0000-4000-8000-000000000001";
const by = "20000000-0000-4000-8000-000000000002";
const id = "30000000-0000-4000-8000-000000000001";
const payload = { sourceDate:"2027-03-02", sourceStamp:"test", work:{kind:"absence",reason:"출장",from:"2027-03-02",to:"2027-03-02",teacherIds:["teacher"],periods:[2]}, steps:[], cursor:0 };

beforeAll(async () => {
  await db.exec(`
    create role authenticated; create role anon;
    create schema auth; create schema private;
    grant usage on schema private to authenticated;
    create table public.academic_years(workspace_id uuid, id uuid, primary key(workspace_id,id));
    insert into public.academic_years values ('${a}','${ay}'), ('${b}','${by}');
    create function auth.uid() returns uuid language sql as $$ select nullif(current_setting('app.user_id',true),'')::uuid $$;
    create function private.can_plan(w uuid, d text) returns boolean language sql as
      $$ select w::text=current_setting('app.school',true) and d='timetable' $$;
  `);
  const sql = readFileSync(new URL("../../supabase/migrations/20261203022500_daily_operation_drafts.sql",import.meta.url),"utf8");
  await db.exec(sql);
  await db.exec(`set role authenticated; set app.school='${a}'; set app.user_id='40000000-0000-4000-8000-000000000001';`);
});
afterAll(async () => { await db.close(); });

const save = (school: string, year: string, version: number, body = payload) =>
  db.query<{ value: { version:number; payload:unknown } }>("select public.save_daily_operation_draft($1,$2,$3,$4,$5::text::jsonb) value",[school,year,id,version,JSON.stringify(body)]);
const list = (school:string,year:string) =>
  db.query<{value:{version:number}[]}>("select public.list_daily_operation_drafts($1,$2) value",[school,year]);

describe("daily operation drafts isolated persistence", () => {
  it("allows scoped read/write, rejects stale writes and never changes the saved version on conflict", async () => {
    expect((await save(a,ay,0)).rows[0].value.version).toBe(1);
    const attempts = await Promise.allSettled([save(a,ay,1),save(a,ay,1)]);
    expect(attempts.filter(x => x.status === "fulfilled")).toHaveLength(1);
    expect(attempts.filter(x => x.status === "rejected")).toHaveLength(1);
    expect((await list(a,ay)).rows[0].value[0].version).toBe(2);
    await expect(save(a,ay,0)).rejects.toThrow(/다른 곳에서/);
  });

  it("rejects access across schools, mismatched year IDs, direct DML and unauthorized users", async () => {
    await expect(list(b,by)).rejects.toThrow(/권한/);
    await expect(save(b,by,0)).rejects.toThrow(/권한/);
    await expect(save(a,by,0)).rejects.toThrow(/foreign key/);
    await expect(db.query("select payload from private.daily_operation_drafts")).rejects.toThrow(/permission denied/);
    await expect(save(a,ay,2,{...payload,work:{...payload.work,reason:"noncanonical"}})).rejects.toThrow(/저장 형식/);
    await db.exec("set app.user_id='';");
    await expect(list(a,ay)).rejects.toThrow(/권한/);
  });
});
