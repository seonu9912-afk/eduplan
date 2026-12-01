begin;
create temporary table item_test(key text primary key,id uuid);
grant all on item_test to authenticated;
create function pg_temp.ok(v boolean,label text) returns void language plpgsql as $$begin if v is distinct from true then raise exception 'FAIL: %',label; end if; end$$;
insert into item_test values ('admin',gen_random_uuid()),('other',gen_random_uuid()),('editor',gen_random_uuid()),('viewer',gen_random_uuid()),('event',gen_random_uuid());
insert into auth.users(id,aud,role,email,email_confirmed_at,raw_user_meta_data)
 select id,'authenticated','authenticated',id||'@example.test',now(),'{}' from item_test where key<>'event';
set local role authenticated;
select set_config('request.jwt.claim.sub',(select id::text from item_test where key='admin'),true);
insert into item_test values('school',public.create_school('공식 학사력 검증','부산','중학교'));
insert into item_test values('year',public.save_academic_year((select id from item_test where key='school'),2027,0,
 '[{"start_date":"2027-03-01","end_date":"2027-07-20"},{"start_date":"2027-08-17","end_date":"2028-02-29"}]',array[1,2,1]));
reset role;
insert into public.workspace_members(workspace_id,user_id,role) select s.id,u.id,u.key from item_test s,item_test u where s.key='school' and u.key in('editor','viewer');
create function pg_temp.base() returns jsonb language sql as $$select '{"vacations":[],"days":{},"holidays":{},"recurring":[],"allocations":[],"business":[],"timetable":[],"departments":["교무실"],"weather":{"nx":60,"ny":127,"landCode":"11B00000","tempCode":"11B10101"}}'::jsonb$$;
create function pg_temp.rule(label text) returns jsonb language sql as $$select jsonb_build_object('type','discretionary','name',label,'enabled',true,'weekday',1)$$;
create function pg_temp.day(d text,label text,prior jsonb default 'null') returns jsonb language sql as $$select jsonb_build_object('kind','day','date',d,'before',prior,'value',pg_temp.rule(label))$$;
create function pg_temp.save(items jsonb) returns jsonb language sql as $$select public.save_calendar_changes((select id from item_test where key='school'),(select id from item_test where key='year'),items,pg_temp.base())$$;
set local role authenticated;
select public.save_planning_permission((select id from item_test where key='school'),(select id from item_test where key='admin'),'calendar',true,0);
-- Both ordinary members receive the identical domain grant, not school administrator status.
select public.save_planning_permission((select id from item_test where key='school'),id,'calendar',true,0) from item_test where key in ('editor','viewer');
insert into item_test values('sports',gen_random_uuid()),('trip',gen_random_uuid()),('overlap',gen_random_uuid()),('independent',gen_random_uuid());
create function pg_temp.actor(k text) returns text language sql as $$select set_config('request.jwt.claim.sub',(select id::text from item_test where key=k),true)$$;
create function pg_temp.ev(k text,d text,title text,g integer,p1 integer,p2 integer,v integer default 0,before_slots jsonb default '[]') returns jsonb language sql as $$select jsonb_build_object('kind','event','id',id,'version',v,'beforeAllocations',before_slots,'allocations',jsonb_build_array(jsonb_build_object('id',k||'-slots','eventId',id,'date',d,'title',title,'department','교무실','start',p1,'end',p2,'areas',jsonb_build_object(g::text,'진로'))),'value',jsonb_build_object('title',title,'start_date',d,'end_date',d,'event_type','school','target_grades',jsonb_build_array(g),'target_class_ids','[]'::jsonb,'department','교무실','description','','activity_area','없음')) from item_test where key=k$$;
select pg_temp.actor('editor');
select pg_temp.ok((pg_temp.save(jsonb_build_array(pg_temp.ev('sports','2027-10-15','체육대회',2,1,4)))->>'ok')::boolean,'head creates sports event');
select pg_temp.actor('viewer');
select pg_temp.ok((pg_temp.save(jsonb_build_array(pg_temp.ev('trip','2027-10-18','현장체험학습',2,1,4)))->>'ok')::boolean,'planner creates trip from original blank calendar');
create temp table captured as select pg_temp.ev('sports','2027-10-22','체육대회 변경',2,1,4,version,(select jsonb_agg(a) from public.annual_academic_plans p cross join lateral jsonb_array_elements(p.document->'allocations') a where a->>'eventId'=e.id::text)) as edit from public.events e where id=(select id from item_test where key='sports');
grant all on captured to authenticated;
select pg_temp.actor('editor');
select pg_temp.ok((pg_temp.save(jsonb_build_array((select edit from captured)))->>'ok')::boolean,'head moves sports day');
select pg_temp.actor('viewer');
select pg_temp.ok(not (pg_temp.save(jsonb_build_array((select edit from captured)))->>'ok')::boolean,'stale same event rejected');
update captured set edit=(select pg_temp.ev('sports','2027-10-25','기획 수정',2,1,4,e.version,(select jsonb_agg(a) from public.annual_academic_plans p cross join lateral jsonb_array_elements(p.document->'allocations') a where a->>'eventId'=e.id::text)) from public.events e where id=(select id from item_test where key='sports'));
select pg_temp.actor('editor');
select pg_temp.ok((pg_temp.save(jsonb_build_array((select edit||'{"value":null,"allocations":[]}'::jsonb from captured)))->>'ok')::boolean,'head cancels sports day');
select pg_temp.actor('viewer');
select pg_temp.ok(not (pg_temp.save(jsonb_build_array((select edit from captured)))->>'ok')::boolean,'deleted event not resurrected');
select pg_temp.ok(not exists(select 1 from public.events where id=(select id from item_test where key='sports')),'cancelled event absent');
select pg_temp.ok((pg_temp.save(jsonb_build_array(pg_temp.ev('independent','2027-10-18','1학년 진로',1,1,4)))->>'ok')::boolean,'different grade same date accepted');
-- Date-by-date vacation editing uses the same CAS endpoint as individual days.
select pg_temp.actor('editor');
select pg_temp.ok((pg_temp.save(jsonb_build_array(pg_temp.day('2027-10-21','기획 협의용 휴업')))->>'ok')::boolean,'head day edit retained');
select pg_temp.actor('viewer');
select pg_temp.ok((pg_temp.save(jsonb_build_array(
 jsonb_build_object('kind','day','date','2027-07-21','before',null,'value',jsonb_build_object('type','vacation','name','여름방학','enabled',true,'weekday',3)),
 jsonb_build_object('kind','day','date','2027-07-22','before',null,'value',jsonb_build_object('type','vacation','name','여름방학','enabled',true,'weekday',4))
))->>'ok')::boolean,'independent vacation range merged');
select pg_temp.ok(not (pg_temp.save(jsonb_build_array(pg_temp.day('2027-10-20','범위 첫째 날'),pg_temp.day('2027-10-21','겹치는 범위')))->>'ok')::boolean,'overlapping stale range entirely rejected');
select pg_temp.ok((select document#>>'{days,2027-10-21,name}'='기획 협의용 휴업' and not(document->'days'?'2027-10-20') and document#>>'{days,2027-07-21,type}'='vacation' and document#>>'{days,2027-07-22,type}'='vacation' from public.annual_academic_plans where academic_year_id=(select id from item_test where key='year')),'both independent changes retained and no partial stale batch');
select pg_temp.actor('editor');
do $publish$ declare s uuid:=(select id from item_test where key='school'); y uuid:=(select id from item_test where key='year'); v int; begin
 select version into v from public.annual_academic_plans where academic_year_id=y;
 begin
  perform public.publish_school_plan(s,y,'calendar',v-1,'2027-08-17','이전 검토본');
  raise exception 'FAIL stale publication';
 exception when serialization_failure then null; end;
 perform public.publish_school_plan(s,y,'calendar',v,'2027-08-17','공동 검토 확정');
end $publish$;
select pg_temp.actor('admin');
select public.save_planning_permission((select id from item_test where key='school'),(select id from item_test where key='viewer'),'calendar',false,1);
select pg_temp.actor('viewer');
do $revoke$ begin
 begin
  perform pg_temp.save(jsonb_build_array(pg_temp.day('2027-10-26','회수 후 수정')));
  raise exception 'FAIL revoked planner save';
 exception when insufficient_privilege then null; end;
end $revoke$;
select pg_temp.actor('editor');
select pg_temp.ok((pg_temp.save(jsonb_build_array(pg_temp.day('2027-10-29','부장 재량휴업')))->>'ok')::boolean,'head remains authorized');
select pg_temp.ok((select count(*)=2 from public.events where workspace_id=(select id from item_test where key='school')),'two accepted events preserved');
rollback;
select 'PASS two ordinary calendar managers' result;