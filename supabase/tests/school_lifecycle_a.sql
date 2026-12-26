-- Scenario A: synthetic 15-teacher, 6-class middle school. Run only on isolated acceptance DB.
-- Uses current school-only onboarding and independent planning permissions.
-- All records are rolled back; no persistent test accounts or school.
begin;
create temp table a_test(k text primary key,v uuid);
grant all on a_test to authenticated;
insert into a_test select 'teacher-'||i,gen_random_uuid() from generate_series(1,15) i;
insert into auth.users(id,aud,role,email,email_confirmed_at,raw_user_meta_data)
select v,'authenticated','authenticated',v||'@example.invalid',now(),jsonb_build_object('display_name','가상 A학교 교사 '||k) from a_test;
create function pg_temp.a_key(k text) returns uuid language sql as $$select v from a_test where a_test.k=$1$$;
create function pg_temp.a_ok(v boolean,label text) returns void language plpgsql as $$begin if v is distinct from true then raise exception 'FAIL %',label;end if;end$$;
set local role authenticated;
select set_config('request.jwt.claim.sub',pg_temp.a_key('teacher-1')::text,true);
insert into a_test values('school',public.create_school('가상 A중학교 안정화 '||left(gen_random_uuid()::text,8),'부산','중학교'));
select pg_temp.a_ok(not private.can_plan(pg_temp.a_key('school'),'calendar'),'fresh admin has no calendar permission');
insert into a_test values('year',public.save_academic_year(pg_temp.a_key('school'),2027,0,'[{"start_date":"2027-03-02","end_date":"2027-07-20"},{"start_date":"2027-08-23","end_date":"2028-02-29"}]',array[2,2,2]));
select pg_temp.a_ok((select count(*) from public.classes where academic_year_id=pg_temp.a_key('year'))=6,'six classes saved without calendar authority');
reset role;
insert into public.workspace_members(workspace_id,user_id,role)
select pg_temp.a_key('school'),v,'viewer' from a_test where k like 'teacher-%' and k<>'teacher-1';
select pg_temp.a_ok((select count(*) from public.workspace_members where workspace_id=pg_temp.a_key('school'))=15,'15 teachers');
set local role authenticated;
select set_config('request.jwt.claim.sub',pg_temp.a_key('teacher-1')::text,true);
do $test$
declare s uuid:=pg_temp.a_key('school'); y uuid:=pg_temp.a_key('year'); n uuid; event_id uuid;
begin
  begin
    insert into public.events(workspace_id,academic_year_id,title,start_date,end_date,event_type,target_grades) values(s,y,'전교 체험학습','2027-10-15','2027-10-15','school',array[1,2,3]::smallint[]);
    raise exception 'FAIL no-permission event unexpectedly saved';
  exception when insufficient_privilege then null; end;
  perform public.save_planning_permission(s,pg_temp.a_key('teacher-2'),'calendar',true,0);
  perform set_config('request.jwt.claim.sub',pg_temp.a_key('teacher-2')::text,true);
  insert into public.events(workspace_id,academic_year_id,title,start_date,end_date,event_type,target_grades) values(s,y,'전교 체험학습','2027-10-15','2027-10-15','school',array[1,2,3]::smallint[]) returning id into event_id;
  update public.events set start_date='2027-10-18',end_date='2027-10-18' where id=event_id;
  perform pg_temp.a_ok((select start_date from public.events where id=event_id)='2027-10-18'::date,'event moved');
  perform set_config('request.jwt.claim.sub',pg_temp.a_key('teacher-3')::text,true);
  begin
    update public.events set title='무단 변경' where id=event_id;
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claim.sub',pg_temp.a_key('teacher-2')::text,true);
  perform pg_temp.a_ok((select title from public.events where id=event_id)='전교 체험학습','viewer cannot change event; verify using authorized reader');
  perform set_config('request.jwt.claim.sub',pg_temp.a_key('teacher-1')::text,true);
  n:=public.save_academic_year(s,2028,0,'[{"start_date":"2028-03-02","end_date":"2028-07-20"},{"start_date":"2028-08-21","end_date":"2029-02-28"}]',array[2,2,3]);
  perform pg_temp.a_ok((select count(*) from public.classes where academic_year_id=n)=7,'new year seven classes');
  perform pg_temp.a_ok((select count(*) from public.classes where academic_year_id=y)=6,'old year still six classes');
  perform public.manage_member(s,pg_temp.a_key('teacher-4'),'admin');
  perform public.transfer_school_owner(s,pg_temp.a_key('teacher-4'));
  perform set_config('request.jwt.claim.sub',pg_temp.a_key('teacher-4')::text,true);
  perform public.manage_member(s,pg_temp.a_key('teacher-1'),null);
  perform pg_temp.a_ok((select owner_id from public.workspaces where id=s)=pg_temp.a_key('teacher-4'),'new admin owner');
  perform pg_temp.a_ok((select count(*) from public.classes where academic_year_id=y)=6,'old year survives handoff');
  perform set_config('request.jwt.claim.sub',pg_temp.a_key('teacher-1')::text,true);
  perform pg_temp.a_ok(not exists(select 1 from public.workspaces where id=s),'removed admin cannot read');
end $test$;
reset role;
rollback;
select 'PASS: school lifecycle A; rolled back' as result;
