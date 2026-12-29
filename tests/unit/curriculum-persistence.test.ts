import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { recoveryPreviewContext } from "../../src/app/recovery-preview/fixture";
import { evaluateCell, initializeDesign, withTermWeeks, withWeeklyHours } from "../../src/lib/curriculum-design";

// Real PostgreSQL functions, tables, RLS and transactions. Only the Auth service
// bootstrap is emulated. No network, credentials or hosted school data is used.
const db = new PGlite();
const sql = (name: string) => readFileSync(`supabase/migrations/${name}.sql`, "utf8");
const actor="10000000-0000-4000-8000-000000000001";
const workspace="20000000-0000-4000-8000-000000000001";
const planId="30000000-0000-4000-8000-000000000001";
const subject="40000000-0000-4000-8000-000000000001";
const group="50000000-0000-4000-8000-000000000001";
const nextMigration="20261126032804_curriculum_consistent_term_hours";
const cell={subjectId:subject,grade:1,semester:1,weekly:3,manual:0,adjustments:[]};
const doc={format:"eduplan-curriculum-v2",cohortYear:2027,
  weeks:{"2027":{count:16,status:"confirmed"}},
  termWeeks:{"2027:1":{count:17,status:"confirmed"}},cells:[cell]};
async function save(document:unknown,planVersion=1,docVersion=0){
  return db.query<{value:{planVersion:number;documentVersion:number}}>(
    "select public.curriculum_design_save($1,$2,$3,$4::jsonb) as value",
    [planId,planVersion,docVersion,JSON.stringify(document)]);
}
async function hours(){return (await db.query<{hours:number}>("select hours from curriculum_hours where plan_id=$1",[planId])).rows[0]?.hours;}

describe("curriculum PostgreSQL persistence",()=>{
  beforeAll(async()=>{
    await db.exec(`create role anon; create role authenticated;
      create schema auth; create schema extensions;
      create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,raw_user_meta_data jsonb default '{}');
      create function auth.uid() returns uuid language sql stable as $$
        select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
      grant usage on schema auth to authenticated,anon;
      grant execute on function auth.uid() to authenticated,anon;`);
    // pgcrypto is used only by invitation functions, outside these scenarios.
    await db.exec(sql("20261107134127_eduplan_foundation").replace("create extension if not exists pgcrypto with schema extensions;",""));
    for(const migration of ["20261108002808_validate_rpc_payloads","20261108062036_school_levels",
      "20261108104848_lock_school_grade_scope","20261118113301_curriculum_design_documents"])
      await db.exec(sql(migration));
    await db.exec(`insert into auth.users(id,email) values('${actor}','fixture@example.invalid');
      insert into workspaces(id,kind,name,owner_id) values('${workspace}','school','격리 검증 학교','${actor}');
      insert into workspace_members(workspace_id,user_id,role) values('${workspace}','${actor}','admin');
      select set_config('request.jwt.claim.sub','${actor}',false);
      insert into subject_groups(id,workspace_id,name) values('${group}','${workspace}','국어');
      insert into subjects(id,workspace_id,group_id,name) values('${subject}','${workspace}','${group}','국어');
      insert into curriculum_plans(id,workspace_id,cohort_year) values('${planId}','${workspace}',2027);
      select set_config('request.jwt.claim.sub','${actor}',false);
      set role authenticated;
      select public.curriculum_design_acquire('${planId}');`);
  },30000);
  afterAll(()=>db.close());

  it("reproduces the old 51-on-screen / 48-in-storage bug then fixes it without rewriting data",async()=>{
    await save(doc);
    expect(await hours()).toBe(48);
    await db.exec("reset role");
    await db.exec(sql(nextMigration));
    expect(await hours()).toBe(48); // migration itself must not rewrite any school data
    await db.exec("set role authenticated");
    await save(doc,2,1);
    expect(await hours()).toBe(51);
    const saved=await db.query<{document:typeof doc}>("select document from curriculum_design_documents where plan_id=$1",[planId]);
    expect(saved.rows[0].document).toEqual(doc);
  });
  it("rejects stale and null versions atomically",async()=>{
    await expect(save({...doc,cells:[{...cell,weekly:5}]},2,1)).rejects.toThrow();
    await expect(db.query("select public.curriculum_design_save($1,3,null,$2::jsonb)",[planId,JSON.stringify(doc)])).rejects.toThrow();
    expect(await hours()).toBe(51);
  });
  it("validates direct RPC exclusion, choices, weeks and numeric payloads",async()=>{
    for(const bad of [
      {...doc,excludedSubjectIds:[subject]},
      {...doc,termWeeks:{"2027:1":{count:18,status:"confirmed"}}},
      {...doc,cells:[{...cell,weekly:null}]},
      {...doc,cells:[{...cell,manual:null}]},
      {...doc,cells:[{...cell,weekly:101}]},
      {...doc,choiceSets:[{id:"choice",grade:1,semester:1,requiredCount:1,subjectIds:[subject,subject]}]},
    ])await expect(save(bad,3,2)).rejects.toThrow();
    expect(await hours()).toBe(51);
  });
  it("preserves old recurring-decimal weekly values and 16-week documents",async()=>{
    await save({...doc,termWeeks:undefined,cells:[{...cell,weekly:50/17,manual:50-(50/17)*16}]},3,2);
    expect(await hours()).toBe(50);
    await save({...doc,termWeeks:undefined},4,3);
    expect(await hours()).toBe(48);
  });
  it("keeps confirmation snapshots and blocks viewers/expired leases",async()=>{
    await expect(db.query("select public.curriculum_design_confirm_version($1,4,3)",[planId])).rejects.toThrow(/변경/);
    await db.query("select public.curriculum_design_confirm_version($1,5,4)",[planId]);
    await save(doc,5,4);
    const snapshots=await db.query<{hours:{hours:number}[]}>("select hours from curriculum_design_snapshots where plan_id=$1",[planId]);
    expect(snapshots.rows[0].hours[0].hours).toBe(48);
    await db.exec(`reset role; update workspace_members set role='viewer' where workspace_id='${workspace}'; set role authenticated;`);
    await expect(save(doc,6,5)).rejects.toThrow(/권한/);
    await db.exec(`reset role; update workspace_members set role='admin' where workspace_id='${workspace}';
      update curriculum_design_locks set expires_at=now()-interval '1 minute'; set role authenticated;`);
    await expect(save(doc,6,5)).rejects.toThrow(/만료/);
    expect(await hours()).toBe(51);
  });
  it("closes only the draft, rejecting stale saves, expired leases and revoked grants",async()=>{
    await db.exec(`reset role;
      create function private.can_plan(w uuid,domain text) returns boolean language sql stable as $$
        select domain='curriculum' and private.workspace_role(w)='admin' $$;`);
    await db.exec(sql("20261229010000_curriculum_closing"));
    const close=(version:number,state:boolean)=>db.query("select public.set_curriculum_closed($1,6,$2,$3) as version",[planId,version,state]);
    await db.exec("set role authenticated");
    await expect(close(5,true)).rejects.toThrow(/편집권/);
    await db.query("select public.curriculum_design_acquire($1)",[planId]);
    expect((await close(5,true)).rows).toEqual([{version:6}]);
    await expect(save({...doc,cells:[{...cell,weekly:5}]},6,6)).rejects.toThrow(/마감/);
    await expect(close(5,false)).rejects.toThrow(/변경/);
    await db.exec("reset role; update workspace_members set role='viewer'; set role authenticated;");
    await expect(close(6,false)).rejects.toThrow(/권한/);
    await db.exec("reset role; update workspace_members set role='admin'; set role authenticated;");
    expect((await close(6,false)).rows).toEqual([{version:7}]);
    expect(await hours()).toBe(51);
    await save({...doc,cells:[{...cell,weekly:4}]},6,7);
    expect(await hours()).toBe(68);
    const snapshots=await db.query<{hours:{hours:number}[]}>("select hours from curriculum_design_snapshots where plan_id=$1",[planId]);
    expect(snapshots.rows[0].hours[0].hours).toBe(48);
  });

  it("atomically promotes creative draft rows, preserves area/group separation, retries idempotently, and rolls back on error",async()=>{
    await db.exec(`reset role;
      alter table public.curriculum_plans
        add column if not exists unit text not null default 'hours',
        add column if not exists source text;
      alter table public.curriculum_design_snapshots
        add column if not exists starts_on date,
        add column if not exists change_note text,
        add column if not exists subject_names jsonb default '{}'::jsonb;`);
    await db.exec(sql("20261229020000_curriculum_sheet_atomic"));
    await db.exec("set role authenticated;");
    const tempClub="11111111-1111-4111-8111-111111111111";
    const tempSports="22222222-2222-4222-8222-222222222222";
    const atomicDoc={
      ...doc,
      termWeeks:undefined,
      cells:[
        {subjectId:subject,grade:1,semester:1,weekly:4,manual:0,adjustments:[]},
        {subjectId:tempClub,grade:1,semester:1,weekly:1.3125,manual:0,adjustments:[]},
        {subjectId:tempSports,grade:1,semester:1,weekly:0.8125,manual:0,adjustments:[]},
      ],
      subjectMeta:{
        [tempClub]:{area:"creative",group:"동아리활동",name:"동아리활동"},
        [tempSports]:{area:"creative",group:"동아리활동",name:"학교스포츠클럽"},
      },
      sheet:{
        order:[subject,tempClub,tempSports],
        drafts:[
          {id:tempClub,cells:{area:["창의적 체험활동"],group:"동아리활동",subject:"동아리활동"}},
          {id:tempSports,cells:{area:["창의적 체험활동"],group:"동아리활동",subject:"학교스포츠클럽"}},
        ],
      },
    };
    const entries=[
      {tempId:tempClub,area:"creative",group:"동아리활동",name:"동아리활동"},
      {tempId:tempSports,area:"creative",group:"동아리활동",name:"학교스포츠클럽"},
    ];
    // Rollback test: stale version must NOT leave orphan groups or subjects
    await expect(db.query(
      "select public.curriculum_design_save_atomic($1,$2,$3,$4::jsonb,$5::jsonb) as value",
      [planId,6,999,JSON.stringify(atomicDoc),JSON.stringify(entries)],
    )).rejects.toThrow();
    const afterFail=await db.query<{cnt:string}>("select count(*)::text as cnt from subject_groups where workspace_id=$1 and name='동아리활동'",[workspace]);
    expect(afterFail.rows[0].cnt).toBe("0");

    // Atomic success: creates 동아리활동 group and both creative subjects + saves document remapped
    const res=await db.query<{value:{planVersion:number;documentVersion:number;idMap:Record<string,string>;createdGroups:{id:string;name:string}[];createdSubjects:{id:string;name:string;area:string}[]}}>(
      "select public.curriculum_design_save_atomic($1,$2,$3,$4::jsonb,$5::jsonb) as value",
      [planId,7,8,JSON.stringify(atomicDoc),JSON.stringify(entries)],
    );
    const payload=res.rows[0].value;
    expect(payload.createdGroups).toHaveLength(1);
    expect(payload.createdGroups[0].name).toBe("동아리활동");
    expect(payload.createdSubjects).toHaveLength(2);
    const realClubId=payload.idMap[tempClub];
    const realSportsId=payload.idMap[tempSports];
    expect(realClubId).toBeTruthy();
    expect(realSportsId).toBeTruthy();
    expect(realClubId).not.toBe(realSportsId);
    const stored=await db.query<{document:{cells:{subjectId:string}[];subjectMeta:Record<string,{area:string;group:string;name:string}>;sheet:{drafts:unknown[];order:string[]}}}>(
      "select document from curriculum_design_documents where plan_id=$1",[planId],
    );
    expect(stored.rows[0].document.sheet.drafts).toEqual([]);
    expect(stored.rows[0].document.sheet.order).toEqual([subject,realClubId,realSportsId]);
    expect(stored.rows[0].document.subjectMeta[realSportsId]).toEqual({area:"creative",group:"동아리활동",name:"학교스포츠클럽"});

    // Idempotent save with same (area, group, name) reuses existing subject IDs without duplicates
    const retryTemp="33333333-3333-4333-8333-333333333333";
    const retryRes=await db.query<{value:{idMap:Record<string,string>;createdSubjects:unknown[]}}>(
      "select public.curriculum_design_save_atomic($1,$2,$3,$4::jsonb,$5::jsonb) as value",
      [
        planId,payload.planVersion,payload.documentVersion,
        JSON.stringify({...stored.rows[0].document,excludedSubjectIds:[realSportsId]}),
        JSON.stringify([{tempId:retryTemp,area:"creative",group:"동아리활동",name:"학교스포츠클럽"}]),
      ],
    );
    expect(retryRes.rows[0].value.idMap[retryTemp]).toBe(realSportsId);
    expect(retryRes.rows[0].value.createdSubjects).toEqual([]);
    const afterRetry=await db.query<{document:{excludedSubjectIds?:string[]}}>("select document from curriculum_design_documents where plan_id=$1",[planId]);
    expect(afterRetry.rows[0].document.excludedSubjectIds??[]).not.toContain(realSportsId);
  });
});

it("keeps a 50-hour legacy value exact when initializing a 17-week term",()=>{
  const c=recoveryPreviewContext(),p=c.plans[0];
  const initial=withTermWeeks(initializeDesign(c,p),p.cohort_year,1,{count:17,status:"confirmed"});
  const existing={...initial,cells:[]};
  const context={...c,hours:[{...c.hours[0],plan_id:p.id,subject_id:c.subjects[0].id,grade:1,semester:1,hours:50}]};
  const reopened=initializeDesign(context,p,existing);
  const target=reopened.cells.find(x=>x.subjectId===c.subjects[0].id&&x.grade===1&&x.semester===1)!;
  expect(evaluateCell(reopened,target).total).toBe(50);
  expect(target.weekly).toBe(2);
  expect(target.manual).toBe(16);
  expect(evaluateCell(withWeeklyHours(reopened,target.subjectId,1,1,3),{...target,weekly:3}).total).toBe(67);
});
