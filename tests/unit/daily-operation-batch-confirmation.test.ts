import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const db=new PGlite();
const id=(n:number)=>`90700000-0000-4000-8000-${String(n).padStart(12,"0")}`;
const school=id(1), other=id(2), year=id(3), pub=id(4), two=id(5), actor=id(6), first=id(7), cover=id(8), cls=id(9), subject=id(10), reader=id(11);
const calendar=id(12);
const dates=["2030-03-04","2030-03-11","2030-03-18"];
const doc={weekly:[{id:"slot",weekday:1,period:1,scope:"class",scopeId:cls,subjectId:subject,teacherId:first,room:""},{id:"second",weekday:2,period:2,scope:"class",scopeId:cls,subjectId:subject,teacherId:cover,room:""}],
  classes:[{id:cls,grade:1}],groups:[],subjects:[{id:subject,kind:"subject"}],teachers:[{id:first},{id:cover}],rooms:[],overrides:[],timetableConfig:{bell:[1,2,3].map(p=>({type:"lesson",period:p,start:(8+p).toString().padStart(2,"0")+":00",end:(8+p).toString().padStart(2,"0")+":45"}))}};
const calendarPayload={semesters:[{number:1,start_date:"2030-03-01",end_date:"2030-07-20"}],document:{
  days:{},holidays:{},vacations:[],allocations:[],recurring:[],timetable:[1,2,3,4,5].map(weekday=>({weekday,grade:1,start:1,end:6}))}};
const sql=(file:string)=>readFileSync(`supabase/migrations/${file}.sql`,"utf8");
beforeAll(async()=>{
  await db.exec(`
    create role anon; create role authenticated; create schema auth; create schema private;
    grant usage on schema private,auth to authenticated;
    create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('app.uid',true),'')::uuid$$;
    create function private.workspace_role(uuid) returns text language sql as $$select case when $1='${school}' and auth.uid() is not null then 'member' end$$;
    create function private.can_plan(uuid,text) returns boolean language sql as $$select $1='${school}' and auth.uid()='${actor}' and $2='timetable'$$;
    create table public.academic_years(workspace_id uuid,id uuid,year int,primary key(workspace_id,id));
    create table public.timetable_publications(workspace_id uuid,academic_year_id uuid,id uuid,published_at timestamptz,document jsonb,
      primary key(workspace_id,academic_year_id,id));
    create table public.timetable_effective_versions(workspace_id uuid,academic_year_id uuid,publication_id uuid,starts_on date);
    create table public.school_plan_publications(id uuid,workspace_id uuid,academic_year_id uuid,domain text,starts_on date,source_version int,published_at timestamptz);
    insert into public.school_plan_publications values('${calendar}','${school}','${year}','calendar','2030-03-01',1,now());
    create table public.bell_applications(id uuid,workspace_id uuid,academic_year_id uuid,schedule_id uuid,starts_on date);
    create table public.bell_schedules(id uuid,workspace_id uuid);
    create table public.bell_periods(schedule_id uuid,kind text,period int,label text,starts_at time,ends_at time,position int);
    create table public.workspace_members(workspace_id uuid,user_id uuid);
    create table public.staff_appointments(id uuid,workspace_id uuid,academic_year_id uuid,user_id uuid);
    create table public.operation_notifications(workspace_id uuid,academic_year_id uuid,user_id uuid,publication_id uuid,request_id uuid,
      request_version int,task_id uuid,task_version int,title text,body text,
      constraint operation_source check (publication_id is not null or request_id is not null or task_id is not null));
    create table public.lesson_records(id uuid, snapshot text);
    insert into public.academic_years values('${school}','${year}',2030);
    insert into public.timetable_publications values('${school}','${year}','${pub}',now(),'${JSON.stringify(doc)}'),
      ('${school}','${year}','${two}',now(),'${JSON.stringify(doc)}');
    insert into public.timetable_effective_versions values('${school}','${year}','${pub}','2030-03-01');
    insert into public.workspace_members values('${school}','${actor}'),('${school}','${reader}');
    insert into public.staff_appointments values('${first}','${school}','${year}','${actor}'),('${cover}','${school}','${year}','${reader}');
    insert into public.lesson_records values('${id(50)}','never changed');
    grant select on public.timetable_publications,public.timetable_effective_versions to authenticated;
    create function private.planning_source_stamp(uuid,uuid) returns text language sql stable as $$select 'bootstrap'$$;
  `);
  await db.exec(sql("20261128175447_independent_timetable_operation_days"));
  await db.exec(`
    create or replace function private.planning_source_stamp(uuid,uuid) returns text language sql stable as
      $$select md5(public.effective_timetables($1,$2)::text)$$;
    create function public.planning_source_stamp(uuid,uuid) returns text language sql stable as $$select private.planning_source_stamp($1,$2)$$;
  `);
  await db.exec(sql("20261203022500_daily_operation_drafts"));
  await db.exec(sql("20261203024500_daily_operation_batch_confirmation"));
  await db.exec("alter table public.school_plan_publications add column payload jsonb default '{}'::jsonb");
  await db.query("update public.school_plan_publications set payload=$1::text::jsonb",[JSON.stringify(calendarPayload)]);
  await db.exec(sql("20261203214208_timetable_registered_absences"));
  await db.exec(sql("20261203214855_timetable_linked_rotations"));
  await db.exec(sql("20261204024417_timetable_daily_lesson_changes"));
  await db.exec("alter table public.staff_appointments add column status text default '재직'");
  await db.exec(sql("20261204025029_timetable_shared_resource_validation"));
  await db.exec(`
    create table public.classes(id uuid,workspace_id uuid,academic_year_id uuid,grade int,class_number int);
    insert into public.classes values('${cls}','${school}','${year}',1,2);
    alter table public.staff_appointments add column homeroom_class_id uuid;
    update public.staff_appointments set homeroom_class_id='${cls}' where id='${first}';
    insert into public.workspace_members values('${school}','${id(501)}'),('${school}','${id(502)}');
    insert into public.staff_appointments values
      ('${id(511)}','${school}','${year}','${id(501)}','재직','${cls}'),
      ('${id(512)}','${school}','${year}','${id(502)}','퇴직','${cls}');
  `);
  await db.exec(sql("20261226122424_daily_homeroom_notices"));
  await asUser();
},30000);
afterAll(async()=>{await db.close();});
async function asUser(user=actor) { await db.exec(`set role authenticated; set app.uid='${user}';`); }
async function owner() {await db.exec("reset role;");}
async function stamp(){return (await db.query<{v:string}>("select public.planning_source_stamp($1,$2) v",[school,year])).rows[0].v;}
async function saved(batch:string) {
  const effective=(await db.query<{v:{id:string;operation_stamp:string}[]}>("select public.effective_timetables($1,$2) v",[school,year])).rows[0].v.find(row=>row.id===pub)!;
  const payload={sourceDate:dates[0],sourceStamp:JSON.stringify([pub,effective.operation_stamp,calendar]),cursor:3,
    work:{kind:"absence",from:dates[0],to:dates[2],reason:"출장",teacherIds:[first],periods:[1]},
    steps:dates.map(date=>({kind:"cover",source:{id:"slot",date,period:1},teacherId:cover}))};
  await db.query("select public.save_daily_operation_draft($1,$2,$3,0,$4::text::jsonb)",[school,year,batch,JSON.stringify(payload)]);
}
const added=dates.map((date,index)=>({date,overrides:[{id:id(100+index),date,period:1,scope:"class",scopeId:cls,subjectId:subject,teacherId:cover,room:"",action:"replace",note:"보결"}]}));
async function commit(batch:string, expected:string,days=added, target=school,version=1){
  return db.query("select public.commit_daily_operation_batch($1,$2,$3,$4,$5,$6,$7::text::jsonb)",[target,year,batch,version,pub,expected,JSON.stringify(days)]);
}
async function rows(){return (await db.query("select day from public.timetable_operation_days order by day")).rows;}
async function noticeCount(){await owner();const v=(await db.query("select * from public.operation_notifications")).rows.length;await asUser();return v;}

describe("atomic daily operation batch confirmation",()=>{
  it("commits a three-day adjustment with related in-app notices and restores the entire batch",async()=>{
    const batch=id(70); await saved(batch);
    await commit(batch,await stamp());
    expect(await rows()).toHaveLength(3);
    expect(await noticeCount()).toBe(3);
    await owner();
    const notices=await db.query<{user_id:string;body:string}>("select user_id,body from operation_notifications");
    expect(new Set(notices.rows.map(n=>n.user_id))).toEqual(new Set([id(501),actor,reader]));
    for(const n of notices.rows){
      expect(n.body).toContain("2030-03-04 1교시 · 1학년 2반 · 보결");
      expect(n.body).not.toContain("출장");
    }
    await asUser();
    const result=await db.query<{v:{dates:string[]}[]}>("select public.list_daily_operation_batches($1,$2) v",[school,year]);
    expect(result.rows[0].v[0].dates).toEqual(dates);
    await db.query("select public.restore_daily_operation_batch($1,$2,$3,$4)",[school,year,batch,await stamp()]);
    expect(await rows()).toHaveLength(0);
    expect(await noticeCount()).toBe(6);
    await owner();
    expect((await db.query<{snapshot:string}>("select snapshot from public.lesson_records")).rows[0].snapshot).toBe("never changed");
    await asUser();
  });
  it("rolls back every day when a later day belongs to another publication",async()=>{
    await owner();
    await db.query("insert into public.timetable_effective_versions values($1,$2,$3,'2030-03-15')",[school,year,two]);
    await asUser();
    const batch=id(71); await saved(batch);
    await expect(commit(batch,await stamp())).rejects.toThrow(/기본 시간표가 변경/);
    expect(await rows()).toHaveLength(0);
    expect(await noticeCount()).toBe(6);
    await owner(); await db.query("delete from public.timetable_effective_versions where publication_id=$1",[two]); await asUser();
  });
  it("rejects stale versions, a substituted payload and a teacher without permission",async()=>{
    const batch=id(72); await saved(batch);
    await expect(commit(batch,await stamp(),added,school,2)).rejects.toThrow(/저장 버전/);
    await expect(commit(batch,"stale")).rejects.toThrow(/운영 자료/);
    await expect(commit(batch,await stamp(),added.slice(0,2))).rejects.toThrow(/조정안과 다릅니다/);
    await expect(commit(batch,await stamp(),added,other)).rejects.toThrow(/권한/);
    await asUser(reader);
    await expect(commit(batch,await stamp())).rejects.toThrow(/권한/);
    expect(await rows()).toHaveLength(0);
    await asUser();
  });
  it("rejects a partially matched pair and restores a connected two-way swap",async()=>{
    const idBatch=id(74), date=dates[0], secondDate="2030-03-05", swapId=id(90);
    const effective=(await db.query<{v:{id:string;operation_stamp:string}[]}>("select public.effective_timetables($1,$2) v",[school,year])).rows[0].v.find(row=>row.id===pub)!;
    const payload={sourceDate:date,sourceStamp:JSON.stringify([pub,effective.operation_stamp,calendar]),cursor:1,
      work:{kind:"absence",from:date,to:date,reason:"출장",teacherIds:[first],periods:[1]},
      steps:[{kind:"swap",source:{id:"slot",date,period:1},target:{id:"second",date:secondDate,period:2}}]};
    await db.query("select public.save_daily_operation_draft($1,$2,$3,0,$4::text::jsonb)",[school,year,idBatch,JSON.stringify(payload)]);
    const firstRow={...added[0].overrides[0],swapId,note:"수업 교환"};
    const secondRow={...firstRow,date:secondDate,period:2,teacherId:first,id:id(92)};
    const pair=[{date,overrides:[firstRow]},{date:secondDate,overrides:[secondRow]}];
    await expect(commit(idBatch,await stamp(),[pair[0]])).rejects.toThrow(/연결된 두 교환/);
    await expect(commit(idBatch,await stamp(),[pair[0],{date:secondDate,overrides:[{...secondRow,swapId:id(93)}]}])).rejects.toThrow(/연결된 두 교환/);
    await commit(idBatch,await stamp(),pair);
    expect(await rows()).toHaveLength(2);
    await db.query("select public.restore_daily_operation_batch($1,$2,$3,$4)",[school,year,idBatch,await stamp()]);
    expect(await rows()).toHaveLength(0);
  });

it("commits a three-date rotation as one linked change, blocks a partial restore and rolls back all dates",async()=>{
    const batch=id(88), from=[{date:dates[0],period:1,id:"slot"},{date:"2030-03-05",period:2,id:"second"},{date:dates[1],period:1,id:"slot"}];
    const effective=(await db.query<{v:{id:string;operation_stamp:string}[]}>("select public.effective_timetables($1,$2) v",[school,year])).rows[0].v.find(row=>row.id===pub)!;
    const work={kind:"absence",from:dates[0],to:dates[0],reason:"출장",teacherIds:[cover],periods:[2]};
    const payload={sourceDate:dates[0],sourceStamp:JSON.stringify([pub,effective.operation_stamp,calendar]),work,cursor:1,
      steps:[{kind:"cycle",source:from[0],target:from[1],third:from[2]}]};
    await db.query("select public.save_daily_operation_draft($1,$2,$3,0,$4::text::jsonb)",[school,year,batch,JSON.stringify(payload)]);
    const days=from.map((origin,i)=>{
      const dest=from[(i+1)%3];return {date:dest.date,overrides:[{...added[0].overrides[0],id:id(130+i),date:dest.date,period:dest.period,
        teacherId:origin.id==="slot"?first:cover,swapId:id(129),note:"연쇄 교환",cycleSize:3,fromDate:origin.date,fromPeriod:origin.period,fromLessonId:origin.id}]};
    });
    await expect(commit(batch,await stamp(),days.slice(0,2))).rejects.toThrow(/세 교환/);
    expect(await rows()).toHaveLength(0);
    await commit(batch,await stamp(),days);expect(await rows()).toHaveLength(3);
    await expect(db.query("select public.save_timetable_operation_days($1,$2,$3,$4,$5::text::jsonb)",
      [school,year,pub,await stamp(),JSON.stringify([{date:dates[0],overrides:[]}])])).rejects.toThrow(/함께 해제/);
    expect(await rows()).toHaveLength(3);
    await db.query("select public.restore_daily_operation_batch($1,$2,$3,$4)",[school,year,batch,await stamp()]);
    expect(await rows()).toHaveLength(0);
  });

it("persists scoped cases with CAS and rechecks absences on direct changes, batch confirmation and restoration",async()=>{
  const work={kind:"absence",from:dates[0],to:dates[2],reason:"출장",teacherIds:[cover],periods:[1]};
  const item={id:1,input:work,title:"출장",status:"미처리"};
  const write=(v:number,cases:unknown[])=>db.query("select public.daily_case_registry($1,$2,$3,$4::text::jsonb)",[school,year,v,JSON.stringify(cases)]);
  const read=(w=school)=>db.query<{v:{version:number,cases:unknown[]}}>("select public.daily_case_registry($1,$2) v",[w,year]);
  await write(0,[item]);
  expect((await read()).rows[0].v).toEqual({version:1,cases:[item]});
  await expect(write(0,[])).rejects.toThrow(/다른 담당자/);
  await expect(write(1,[{...item,input:{...work,teacherIds:[id(555)]}}])).rejects.toThrow(/부재 교원/);
  await expect(read(other)).rejects.toThrow(/권한/);
  await asUser(reader); await expect(read()).rejects.toThrow(/권한/); await asUser();
  const batch=id(82);await saved(batch);
  await expect(commit(batch,await stamp())).rejects.toThrow(/등록된 교원 부재/);
  await expect(db.query("select public.save_timetable_operation_days($1,$2,$3,$4,$5::text::jsonb)",[school,year,pub,await stamp(),JSON.stringify([added[0]])])).rejects.toThrow(/등록된 교원 부재/);
  await write(1,[{...item,input:{...work,periods:[2]}}]);await commit(batch,await stamp());
  await write(2,[{...item,input:{...work,teacherIds:[first],periods:[]}}]);
  const restore=async()=>db.query("select public.restore_daily_operation_batch($1,$2,$3,$4)",[school,year,batch,await stamp()]);
  await expect(restore()).rejects.toThrow(/등록된 교원 부재/);
  expect(await rows()).toHaveLength(3);
  await write(3,[]);await restore();expect(await rows()).toHaveLength(0);
});

  it("confirms a linked move without duplicating the unit and requires history to restore both cells",async()=>{
    const batch=id(160), edit=id(161), source={date:dates[0],scope:"class",scopeId:cls,period:1};
    const dest={...source,date:"2030-03-06",period:3};
    const replacement={subjectId:subject,teacherId:first,room:""};
    const step={kind:"edit",id:edit,type:"move",reason:"행사 조정",cells:[
      {...source,beforeId:"slot",replacement:null},{...dest,beforeId:null,inheritFrom:0,replacement}]};
    const effective=(await db.query<{v:{id:string;operation_stamp:string}[]}>("select public.effective_timetables($1,$2) v",[school,year])).rows[0].v.find(row=>row.id===pub)!;
    const payload={work:{kind:"schedule",from:source.date,to:dest.date},sourceDate:source.date,sourceStamp:JSON.stringify([pub,effective.operation_stamp,calendar]),steps:[step],cursor:1};
    await db.query("select public.save_daily_operation_draft($1,$2,$3,0,$4::text::jsonb)",[school,year,batch,JSON.stringify(payload)]);
    const common={dailyChangeId:edit,note:"수업 이동 · 행사 조정"};
    const days=[{date:source.date,overrides:[{...common,...source,action:"cancel",id:edit+":0"}]},
      {date:dest.date,overrides:[{...common,...dest,action:"replace",id:edit+":1",...replacement,unitId:"slot"}]}];
    const confirm=async(data:unknown)=>db.query("select public.commit_daily_operation_batch($1,$2,$3,1,$4,$5,$6::text::jsonb)",[school,year,batch,pub,await stamp(),JSON.stringify(data)]);
    await expect(confirm(days.slice(0,1))).rejects.toThrow(/조정안과 다릅니다/);
    await confirm(days);
    expect(await rows()).toHaveLength(2);
    await expect(db.query("select public.save_timetable_operation_days($1,$2,$3,$4,$5::text::jsonb)",[school,year,pub,await stamp(),JSON.stringify([{date:source.date,overrides:[]}])])).rejects.toThrow(/전체를 복원/);
    await db.query("select public.restore_daily_operation_batch($1,$2,$3,$4)",[school,year,batch,await stamp()]);expect(await rows()).toHaveLength(0);
    const duplicate=id(165);
    const renewed=(await db.query<{v:{id:string;operation_stamp:string}[]}>("select public.effective_timetables($1,$2) v",[school,year])).rows[0].v.find(row=>row.id===pub)!;
    await db.query("select public.save_daily_operation_draft($1,$2,$3,0,$4::text::jsonb)",[school,year,duplicate,JSON.stringify({...payload,sourceStamp:JSON.stringify([pub,renewed.operation_stamp,calendar])})]);
    await expect(db.query("select public.commit_daily_operation_batch($1,$2,$3,1,$4,$5,$6::text::jsonb)",[school,year,duplicate,pub,await stamp(),JSON.stringify(days)])).rejects.toThrow(/이미 사용한/);
    expect(await rows()).toHaveLength(0);
  });
  it("uses the same split, teacher occupancy and room capacities for publication validation",async()=>{
    await owner();
    const activity={...doc,year:2030,dayRules:[],groups:["g1","g2","g3"].map(id=>({id,classIds:[cls]})),
      groupSplits:Object.fromEntries(["g1","g2","g3"].map(id=>[id,{bundleId:"sports",exclusive:true,coverage:"full"}])),
      rooms:["hall"],teachers:[...doc.teachers,{id:id(177)}],timetableConfig:{roomCapacities:{hall:3},bell:[{type:"lesson",period:1,start:"09:00",end:"09:45"}]},
      weekly:[first,cover,id(177)].map((teacherId,i)=>({...doc.weekly[0],id:"group"+i,scope:"group",scopeId:"g"+(i+1),teacherId,room:"hall"}))};
    const validate=(plan:unknown)=>db.query("select private.check_timetable_publication($1,$2,$3::text::jsonb)",[school,year,JSON.stringify(plan)]);
    await validate(activity);
    await expect(validate({...activity,timetableConfig:{...activity.timetableConfig,roomCapacities:{hall:2}}})).rejects.toThrow(/공간/);
    await expect(validate({...activity,groupSplits:{}})).rejects.toThrow(/학급/);
    const additionalTeachers=[{teacherId:first,role:"co",credit:.5,occupies:true,absence:"replace"}];
    await expect(validate({...activity,weekly:activity.weekly.map((r,i)=>i===1?{...r,additionalTeachers}:r)})).rejects.toThrow(/교원/);
    await expect(validate({...activity,weekly:activity.weekly.map((r,i)=>i===0?{...r,allocationId:"block",blockLength:2,blockIndex:0,blockOffset:0}:r)})).rejects.toThrow(/묶음/);
    await asUser();
  });
  it("rechecks official holidays, class activities and shortened grade hours on direct writes",async()=>{
    const day=dates[0], base=calendarPayload.document;
    const updateCalendar=async(document:unknown)=>{
      await owner();
      await db.query("update public.school_plan_publications set payload=$1::text::jsonb where id=$2",[JSON.stringify({...calendarPayload,document}),calendar]);
      await asUser();
    };
    const save=async()=>db.query("select public.save_timetable_operation_days($1,$2,$3,$4,$5::text::jsonb)",[school,year,pub,await stamp(),JSON.stringify([added[0]])]);
    try {
      await updateCalendar({...base,holidays:{[day]:"학교 휴일"}});
      await expect(save()).rejects.toThrow(/운영일/);
      await updateCalendar({...base,days:{[day]:{type:"instructional",enabled:true,gradePeriods:{"1":{start:2,end:4}}}}});
      await expect(save()).rejects.toThrow(/학년별 운영/);
      const event={id:"trip",eventId:"trip",date:day,start:1,end:1,classId:cls,areas:{"1":"진로"}};
      await updateCalendar({...base,allocations:[event]});
      await expect(save()).rejects.toThrow(/행사/);
      expect(await rows()).toHaveLength(0);
      await updateCalendar({...base,allocations:[{...event,classId:id(999)}]});
      await save();
      expect(await rows()).toHaveLength(1);
      await db.query("select public.save_timetable_operation_days($1,$2,$3,$4,$5::text::jsonb)",[school,year,pub,await stamp(),JSON.stringify([{date:day,overrides:[]}])]);
    } finally {await updateCalendar(base);}
  });
  it("does not restore over a newer change on an affected date",async()=>{
    const batch=id(73); await saved(batch);
    await commit(batch,await stamp());
    await db.query("select public.save_timetable_operation_days($1,$2,$3,$4,$5::text::jsonb)",
      [school,year,pub,await stamp(),JSON.stringify([{date:dates[1],overrides:[]}])]);
    await expect(db.query("select public.restore_daily_operation_batch($1,$2,$3,$4)",[school,year,batch,await stamp()])).rejects.toThrow(/확정 후 다른 변경/);
    expect(await rows()).toHaveLength(2);
  });
});

