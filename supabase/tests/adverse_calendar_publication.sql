begin;
create temporary table calendar_test(key text primary key, id uuid);
grant all on calendar_test to authenticated;
create function pg_temp.ok(result boolean, label text) returns void language plpgsql as $$
begin
  if result is distinct from true then raise exception 'FAIL: %', label; end if;
end $$;

insert into calendar_test values ('admin',gen_random_uuid()), ('editor',gen_random_uuid()), ('viewer',gen_random_uuid());
insert into auth.users (id,aud,role,email,email_confirmed_at,raw_user_meta_data)
  select id,'authenticated','authenticated',id||'@example.test',now(),'{}' from calendar_test;
set local role authenticated;
select set_config('request.jwt.claim.sub', (select id::text from calendar_test where key='admin'), true);
insert into calendar_test values ('school',public.create_school('일정 확정 검증','서울','중학교'));
insert into calendar_test values ('year',public.save_academic_year(
  (select id from calendar_test where key='school'),2027,0,
  '[{"start_date":"2027-03-01","end_date":"2027-07-20"},{"start_date":"2027-08-17","end_date":"2028-02-29"}]',
  array[1,1,1]));
reset role;
insert into public.workspace_members(workspace_id,user_id,role)
  select s.id,u.id,u.key from calendar_test s, calendar_test u
  where s.key='school' and u.key in ('editor','viewer');

create function pg_temp.new_annual() returns jsonb language sql as $$
  select '{"vacations":[],"days":{},"holidays":{},"recurring":[],"allocations":[],"business":[],
    "timetable":[],"departments":["교무실"],"weather":{"nx":60,"ny":127,"landCode":"11B00000","tempCode":"11B10101"}}'::jsonb;
$$;
set local role authenticated;
select public.save_planning_permission((select id from calendar_test where key='school'),(select id from calendar_test where key='admin'),'calendar',true,0);
select public.save_planning_permission((select id from calendar_test where key='school'),(select id from calendar_test where key='editor'),'plans',true,0);
select set_config('request.jwt.claim.sub', (select id::text from calendar_test where key='editor'), true);
select pg_temp.ok(public.save_annual_plan(s.id,y.id,0,pg_temp.new_annual())=1,'editor can initialize default work plan')
  from calendar_test s,calendar_test y where s.key='school' and y.key='year';
do $$
declare school uuid := (select id from calendar_test where key='school');
  school_year uuid := (select id from calendar_test where key='year');
begin
  begin
    perform public.save_annual_plan(school,school_year,1,
      jsonb_set(pg_temp.new_annual(),'{holidays}','{"2027-05-05":"공휴일"}'));
    raise exception 'editor changed a calendar date';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.publish_school_plan(school,school_year,'calendar',1,'2027-03-01','');
    raise exception 'editor confirmed a calendar';
  exception when insufficient_privilege then null;
  end;
end $$;

select set_config('request.jwt.claim.sub', (select id::text from calendar_test where key='admin'), true);
insert into calendar_test values('release1',public.publish_school_plan((select id from calendar_test where key='school'),(select id from calendar_test where key='year'),'calendar',1,'2027-03-01','첫 학기 공개'));
create temp table first_release as select payload from public.school_plan_publications where id=(select id from calendar_test where key='release1');
select pg_temp.ok(public.save_annual_plan(s.id,y.id,1,
  jsonb_set(pg_temp.new_annual(),'{holidays}','{"2027-05-05":"공휴일"}'))=2,'admin modifies calendar')
  from calendar_test s,calendar_test y where s.key='school' and y.key='year';
-- Test transaction has not committed; flush the deferred projection explicitly.
set constraints all immediate;
select set_config('request.jwt.claim.sub', (select id::text from calendar_test where key='viewer'), true);
select pg_temp.ok((select payload #> '{document,holidays}' = '{"2027-05-05":"공휴일"}'::jsonb
  and payload ? 'last_modified_at'
  and jsonb_array_length(payload->'classes')=3
  and jsonb_array_length(payload->'semesters')=2
  and payload is distinct from (select payload from first_release)
  from public.school_plan_publications where id=(select id from calendar_test where key='release1')),
  'members see latest saved calendar without access to draft tables');
select pg_temp.ok(not exists(select 1 from public.annual_academic_plans where academic_year_id=(select id from calendar_test where key='year')),
  'viewer still cannot access annual draft');
select set_config('request.jwt.claim.sub', (select id::text from calendar_test where key='admin'), true);
do $release$
declare s uuid:=(select id from calendar_test where key='school'); y uuid:=(select id from calendar_test where key='year'); r1 uuid:=(select id from calendar_test where key='release1');
begin
 perform pg_temp.ok(public.publish_school_plan(s,y,'calendar',2,'2027-05-01','재공개 시도')=r1,'same publication identity');
 perform pg_temp.ok((select count(*)=1 from public.school_plan_publications where academic_year_id=y and domain='calendar'),'no duplicate publication');
 perform pg_temp.ok((select starts_on='2027-03-01' and payload->>'calendar_version'='2' from public.school_plan_publications where id=r1),'entire year uses latest calendar');
end $release$;
set constraints all deferred;
select set_config('request.jwt.claim.sub', (select id::text from calendar_test where key='admin'), true);
do $$
declare school uuid := (select id from calendar_test where key='school');
  school_year uuid := (select id from calendar_test where key='year');
  enrolled uuid := (select id from public.classes where academic_year_id=school_year and grade=2);
  event_id uuid;
  slot jsonb;
  plan jsonb;
begin
  insert into public.events(workspace_id,academic_year_id,title,start_date,end_date,event_type,target_grades)
    values(school,school_year,'진로 행사','2027-05-06','2027-05-06','school',array[2]::smallint[])
    returning id into event_id;
  slot := jsonb_build_object('id','exception','eventId',event_id,'classId',enrolled,
    'date','2027-05-06','title','진로 행사','department','','start',1,'end',1,'areas','{"2":"진로"}'::jsonb);
  plan := pg_temp.new_annual() || jsonb_build_object('allocations',jsonb_build_array(slot));
  plan := jsonb_set(plan,'{days}','{"2027-05-06":{"type":"swap","name":"","enabled":true,"weekday":1,
    "gradePeriods":{"2":{"start":1,"end":4}}}}');
  perform pg_temp.ok(public.save_annual_plan(school,school_year,2,plan)=3,'valid grade and class exceptions');
  begin
    perform public.save_annual_plan(school,school_year,3,jsonb_set(plan,'{allocations,0,areas}','{"1":"진로"}'));
    raise exception 'class outside the event grade accepted';
  exception when check_violation then null; end;
  begin
    perform public.save_annual_plan(school,school_year,3,jsonb_set(plan,'{allocations,0,classId}',to_jsonb(gen_random_uuid())));
    raise exception 'class outside the workspace and year accepted';
  exception when check_violation then null; end;
  begin
    perform public.save_annual_plan(school,school_year,3,jsonb_set(plan,'{days,2027-05-06,gradePeriods,4}',
      '{"start":1,"end":4}'));
    raise exception 'grade outside the school type accepted';
  exception when check_violation then null; end;
end $$;
rollback;
