-- Acceptance only; patch and all synthetic records are rolled back.
begin;
-- Candidate only. Extend the existing definitions rather than copying an
-- acceptance schema over production (annual constraints differ).
do $sports_area$
declare original text; updated text; cnt int;
begin
 select pg_get_constraintdef(oid) into strict original from pg_constraint where conrelid='public.events'::regclass and conname='events_activity_area_check';
 if position('스포츠 동아리' in original)=0 then
  updated:=replace(original,'''동아리''::text','''동아리''::text, ''스포츠 동아리''::text');
  if updated=original then raise exception 'unexpected events area constraint'; end if;
  execute 'alter table public.events drop constraint events_activity_area_check';
  execute 'alter table public.events add constraint events_activity_area_check '||updated;
 end if;
 select pg_get_constraintdef(oid) into strict original from pg_constraint where conrelid='public.annual_academic_plans'::regclass and conname='annual_document_schema';
 if position('스포츠 동아리' in original)=0 then
  cnt:=(length(original)-length(replace(original,'"동아리","진로"','')))/length('"동아리","진로"');
  if cnt<>2 then raise exception 'unexpected annual area enum count: %',cnt; end if;
  updated:=replace(original,'"동아리","진로"','"동아리","스포츠 동아리","진로"');
  execute 'alter table public.annual_academic_plans drop constraint annual_document_schema';
  execute 'alter table public.annual_academic_plans add constraint annual_document_schema '||updated;
 end if;
 select pg_get_functiondef('private.review_activity_request(uuid,uuid,integer,text,text,text,text)'::regprocedure) into original;
 if position('스포츠 동아리' in original)=0 then
  updated:=replace(original,'''동아리'',''진로''','''동아리'',''스포츠 동아리'',''진로''');
  if updated=original then raise exception 'unexpected activity review function'; end if;
  execute updated;
 end if;
end $sports_area$;

create temp table s(k text primary key,v uuid);grant all on s to authenticated;
create function pg_temp.id(k text) returns uuid language sql as $$select v from s where s.k=$1$$;
create function pg_temp.ok(v boolean,msg text) returns void language plpgsql as $$begin if v is distinct from true then raise exception 'FAIL: %',msg; end if;end$$;
insert into s values('admin',gen_random_uuid()),('event',gen_random_uuid());
insert into auth.users(id,aud,role,email,email_confirmed_at,raw_user_meta_data) values(pg_temp.id('admin'),'authenticated','authenticated',pg_temp.id('admin')||'@example.invalid',now(),'{}');
set local role authenticated;
select set_config('request.jwt.claim.sub',pg_temp.id('admin')::text,true);
insert into s values('school',public.create_school('가상 스포츠 동아리 '||left(gen_random_uuid()::text,8),'부산','중학교'));
insert into s values('year',public.save_academic_year(pg_temp.id('school'),2027,0,'[{"start_date":"2027-03-02","end_date":"2027-07-20"},{"start_date":"2027-08-23","end_date":"2028-02-29"}]',array[2,2,2]));
select public.save_planning_permission(pg_temp.id('school'),pg_temp.id('admin'),'calendar',true,0);
select public.save_planning_permission(pg_temp.id('school'),pg_temp.id('admin'),'plans',true,0);
create function pg_temp.base() returns jsonb language sql as $$select '{"vacations":[],"days":{},"holidays":{},"recurring":[{"id":"sports","name":"학교스포츠클럽","area":"스포츠 동아리","grade":1,"semester":1,"weekday":3,"start":6,"end":6,"exclude":[]}],"allocations":[],"business":[],"timetable":[{"grade":1,"weekday":3,"start":1,"end":6}],"departments":["교무실"],"weather":{"nx":60,"ny":127,"landCode":"11B00000","tempCode":"11B10101"}}'::jsonb$$;
select pg_temp.ok((public.save_calendar_changes(pg_temp.id('school'),pg_temp.id('year'),jsonb_build_array(jsonb_build_object('kind','event','id',pg_temp.id('event'),'version',0,'beforeAllocations','[]'::jsonb,'allocations',jsonb_build_array(jsonb_build_object('id','sports-event','eventId',pg_temp.id('event'),'date','2027-04-07','title','스포츠클럽 활동','department','교무실','start',6,'end',6,'areas',jsonb_build_object('1','스포츠 동아리'))),'value',jsonb_build_object('title','스포츠클럽 활동','start_date','2027-04-07','end_date','2027-04-07','event_type','school','target_grades',jsonb_build_array(1),'target_class_ids','[]'::jsonb,'department','교무실','description','','activity_area','스포츠 동아리'))),pg_temp.base())->>'ok')::boolean,'calendar event and recurring area saved');
select pg_temp.ok((select activity_area='스포츠 동아리' from public.events where id=pg_temp.id('event')),'event metadata stored');
select pg_temp.ok((select document#>>'{recurring,0,area}'='스포츠 동아리' and document#>>'{allocations,0,areas,1}'='스포츠 동아리' from public.annual_academic_plans where academic_year_id=pg_temp.id('year')),'both area fields persisted');
insert into s values('publication',public.publish_school_plan(pg_temp.id('school'),pg_temp.id('year'),'calendar',1,'2027-03-01','스포츠 동아리 검증'));
select pg_temp.ok((select payload::text like '%스포츠 동아리%' from public.school_plan_publications where id=pg_temp.id('publication')),'calendar publication stored');
reset role;
rollback;
select 'PASS sports club distinct calendar area and publication' result;
