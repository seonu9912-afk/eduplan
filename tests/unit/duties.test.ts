import { readFileSync, readdirSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { expect, it } from "vitest";

it("isolates duty drafts, dates, grants and competing updates by school", async () => {
  const db = new PGlite();
  const id = (n: number) => "00000000-0000-4000-8000-" + String(n).padStart(12,"0");
  const [school, other, user, staff, outsider] = [1,2,3,4,5].map(id);
  try {
    await db.exec(`
      create schema private; create schema auth;
      create role anon; create role authenticated;
      grant usage on schema private, auth to authenticated;
      create table auth.users(id uuid primary key);
      insert into auth.users values ('${user}');
      create function auth.uid() returns uuid language sql stable as $$ select '${user}'::uuid $$;
      create function private.workspace_role(uuid) returns text language sql stable as
        $$ select case when $1='${school}'::uuid then current_setting('app.role') end $$;
      create table public.schools(id uuid primary key);
      insert into public.schools values ('${school}'), ('${other}');
      create table public.school_teachers(workspace_id uuid,id uuid,primary key(workspace_id,id));
      create table public.academic_years(workspace_id uuid,id uuid);
      insert into public.academic_years values ('${school}','${id(8)}');
      create table public.staff_appointments(id uuid,workspace_id uuid,user_id uuid,status text,teacher_id uuid default '${id(7)}',academic_year_id uuid default '${id(8)}');
      insert into public.staff_appointments values ('${staff}','${school}','${user}','재직'), ('${outsider}','${other}','${user}','재직');
      create table public.planning_permissions(workspace_id uuid,user_id uuid,domain text,can_edit boolean);
      insert into public.planning_permissions values ('${school}','${user}','plans',true);
    `);
    const file = readdirSync("supabase/migrations").find(x=>x.endsWith("_duty_book.sql"));
    await db.exec(readFileSync("supabase/migrations/"+file,"utf8"));
    await db.exec("set role authenticated; set app.role='admin';");
    const apply = (rev: number, when: string, who=staff, target=school) =>
      db.query(`select public.duty_book($1,$2,$3::jsonb,${when})`, [target,rev, JSON.stringify([{
        id:id(9),department:"교무",title:"일정",people:[who],permissions:["calendar","plans"],
      }])]);
    const can = async (domain: string) => (await db.query<{ok:boolean}>(
      "select private.can_plan($1,$2) ok", [school,domain])).rows[0].ok;
    await expect(db.query("select public.edit_roster($1,$2,null)",[school,id(8)])).resolves.toBeDefined();
    await expect(db.query("select public.edit_roster($1,$2,null)",[school,id(6)])).rejects.toThrow();
    await expect(apply(0,"null",staff,other)).rejects.toThrow();
    await expect(apply(0,"null",outsider)).rejects.toThrow();
    await apply(0,"null");
    expect(await can("calendar")).toBe(false);
    await expect(apply(0,"null")).rejects.toThrow();
    const today = "(now() at time zone 'Asia/Seoul')::date";
    await apply(1,today);
    expect(await can("calendar")).toBe(true);
    await apply(2,today+"+1");
    await expect(apply(3,today)).rejects.toThrow();
    await db.exec("set app.role='viewer'");
    await expect(db.query("select public.edit_roster($1,$2,null)",[school,id(8)])).rejects.toThrow();
    await expect(apply(3,"null")).rejects.toThrow();
    await expect(db.exec("select * from private.duty_revisions")).rejects.toThrow();
    await db.exec("reset role; update public.staff_appointments set status='퇴직'; set role authenticated;");
    expect(await can("calendar")).toBe(false);
    expect(await can("plans")).toBe(true);
  } finally { await db.close(); }
}, 90000);
