-- Phase 5: synthetic teaching plans. Acceptance only; rollback all fixtures.
begin;
-- Candidate: preserve live event and calendar class references during reduction.
create or replace function private.guard_class_calendar_delete()
returns trigger language plpgsql security definer set search_path='' as $guard$
begin
 if exists(select 1 from public.events e where e.workspace_id=old.workspace_id and e.academic_year_id=old.academic_year_id and old.id=any(e.target_class_ids))
 or exists(select 1 from public.annual_academic_plans p cross join lateral jsonb_array_elements(coalesce(p.document->'allocations','[]'::jsonb)) a where p.workspace_id=old.workspace_id and p.academic_year_id=old.academic_year_id and a->>'classId'=old.id::text) then
 raise exception '학급 %학년 %반에 연결된 행사 또는 운영 교시를 먼저 정리해 주세요.',old.grade,old.class_number using errcode='23503';
 end if;
 return old;
end $guard$;
revoke all on function private.guard_class_calendar_delete() from public,anon,authenticated;
create trigger guard_class_calendar_delete before delete on public.classes for each row execute function private.guard_class_calendar_delete();

create temp table ta(k text primary key,v uuid);
grant all on ta to authenticated;
create function pg_temp.id(k text) returns uuid language sql as $$select v from ta where ta.k=$1$$;
create function pg_temp.ok(v boolean,label text) returns void language plpgsql as $$begin if v is distinct from true then raise exception 'FAIL: %',label; end if; end$$;
insert into ta select k,gen_random_uuid() from unnest(array['admin','teacher','other','staff','other_staff','person','other_person','subject','group','std','item','unit']) k;
insert into auth.users(id,aud,role,email,email_confirmed_at,raw_user_meta_data) select v,'authenticated','authenticated',v||'@example.invalid',now(),'{}' from ta where k in ('admin','teacher','other');
set local role authenticated;
select set_config('request.jwt.claim.sub',pg_temp.id('admin')::text,true);
insert into ta values('school',public.create_school('가상 수업 A '||left(gen_random_uuid()::text,8),'부산','중학교'));
insert into ta values('year',public.save_academic_year(pg_temp.id('school'),2027,0,'[{"start_date":"2027-03-02","end_date":"2027-07-20"},{"start_date":"2027-08-23","end_date":"2028-02-29"}]',array[2,2,2]));
select public.save_planning_permission(pg_temp.id('school'),pg_temp.id('admin'),'assessment',true,0);
select public.save_planning_permission(pg_temp.id('school'),pg_temp.id('admin'),'curriculum',true,0);
select public.save_planning_permission(pg_temp.id('school'),pg_temp.id('admin'),'calendar',true,0);
reset role;
insert into public.workspace_members(workspace_id,user_id,role) select pg_temp.id('school'),v,'viewer' from ta where k in ('teacher','other');
insert into public.subject_groups(id,workspace_id,name) values(pg_temp.id('group'),pg_temp.id('school'),'국어');
insert into public.subjects(id,workspace_id,group_id,name) values(pg_temp.id('subject'),pg_temp.id('school'),pg_temp.id('group'),'국어');
insert into public.school_teachers(id,workspace_id) select v,pg_temp.id('school') from ta where k in ('person','other_person');
insert into public.staff_appointments(id,workspace_id,academic_year_id,user_id,teacher_id,display_name,subject_ids,primary_subject_id,employment,status,target_hours,reduction_hours)
values(pg_temp.id('staff'),pg_temp.id('school'),pg_temp.id('year'),pg_temp.id('teacher'),pg_temp.id('person'),'가상 국어교사',array[pg_temp.id('subject')],pg_temp.id('subject'),'정규','재직',18,0),
(pg_temp.id('other_staff'),pg_temp.id('school'),pg_temp.id('year'),pg_temp.id('other'),pg_temp.id('other_person'),'가상 동료교사',array[pg_temp.id('subject')],pg_temp.id('subject'),'정규','재직',18,0);
insert into public.achievement_standards(id,workspace_id,curriculum_version,school_type,subject,grade_band,code,content) values(pg_temp.id('std'),pg_temp.id('school'),'2022 개정','중학교','국어','1~3학년','TEST-P5','가상 성취기준: 근거를 들어 표현한다.');
create function pg_temp.settings(who text default 'staff',sem int default 1,vis text default 'workspace') returns jsonb language sql as $$select jsonb_build_object('workspace_id',pg_temp.id('school'),'academic_year_id',pg_temp.id('year'),'grade',2,'semester',sem,'subject_id',pg_temp.id('subject'),'subject_name','국어','teacher_id',pg_temp.id(who),'teacher_name',case when who='staff' then '가상 국어교사' else '가상 동료교사' end,'visibility',vis,'manual_hours',68,'class_ids','[]'::jsonb,'plan_scope','grade')$$;
set local role authenticated;
select set_config('request.jwt.claim.sub',pg_temp.id('teacher')::text,true);
insert into ta values('course',public.save_teaching_course(pg_temp.id('school'),null,0,pg_temp.settings(),null));
select pg_temp.ok((select count(*)=2 from public.teaching_course_classes where course_id=pg_temp.id('course')),'teacher self-service; all two classes attached');
select pg_temp.ok((select plan_scope='grade' and owner_id=pg_temp.id('teacher') from public.teaching_courses where id=pg_temp.id('course')),'grade common ownership');
do $$begin
 begin
  perform public.save_teaching_course(pg_temp.id('school'),null,0,pg_temp.settings('other_staff',2),null);
  raise exception 'FAIL impersonation allowed';
 exception when insufficient_privilege then null; when raise_exception then if sqlerrm not like '%본인%' and sqlerrm not like '%권한%' then raise; end if; end;
end$$;
create temp table ta_doc as select jsonb_set(document,'{evaluations,0,items}',jsonb_build_array(jsonb_build_object('id',pg_temp.id('item'),'type','수행평가','name','근거를 활용한 발표','element','근거 분석','standard_ids',jsonb_build_array(pg_temp.id('std')),'method','발표','period','3월','start','2027-03-15','end','2027-03-19','count',1,'ratio',100,'points',100,'rubric','[]'::jsonb,'notes',''))) value from public.teaching_plans where course_id=pg_temp.id('course');
select pg_temp.ok(public.save_teaching_plan(pg_temp.id('course'),1,(select value from ta_doc),false)=2,'assessment first saves without lesson units');
update ta_doc set value=jsonb_set(value,'{units}',jsonb_build_array(jsonb_build_object('id',pg_temp.id('unit'),'period','3월 3주','start','2027-03-15','end','2027-03-19','title','근거 있는 말하기','content','교사가 작성한 원문','standard_ids',jsonb_build_array(pg_temp.id('std')),'lessons',4,'method','토의','alignment','','note','보존할 비고','assessment_links',jsonb_build_array(jsonb_build_object('assessment_id',pg_temp.id('item'),'phase','실시','stage_id',null)))));
select pg_temp.ok(public.save_teaching_plan(pg_temp.id('course'),2,(select value from ta_doc),false)=3,'lesson connects assessment and standard');
select pg_temp.ok((select count(*)>=1 from public.teaching_standard_links where course_id=pg_temp.id('course')),'standard links persisted');
select set_config('request.jwt.claim.sub',pg_temp.id('other')::text,true);
do $$begin
 begin
  perform public.save_teaching_course(pg_temp.id('school'),null,0,pg_temp.settings('other_staff',1),null);
  raise exception 'FAIL duplicate common plan allowed';
 exception when raise_exception then if sqlerrm not like '이미 등록된 학년 공통 계획%' then raise; end if; end;
 begin
  perform public.save_teaching_course(pg_temp.id('school'),null,0,pg_temp.settings('other_staff',0),null);
  raise exception 'FAIL overlapping annual plan allowed';
 exception when raise_exception then if sqlerrm not like '이미 등록된 학년 공통 계획%' then raise; end if; end;
end$$;
insert into ta values('course2',public.save_teaching_course(pg_temp.id('school'),null,0,pg_temp.settings('other_staff',2),null));
select pg_temp.ok((select count(*)=2 from public.teaching_course_classes where course_id=pg_temp.id('course2')),'distinct semester common plan allowed');
select set_config('request.jwt.claim.sub',pg_temp.id('admin')::text,true);
select public.save_calendar_changes(pg_temp.id('school'),pg_temp.id('year'),'[{"kind":"day","date":"2027-03-15","before":null,"value":{"type":"discretionary","name":"재량휴업","enabled":true,"weekday":1}}]','{"vacations":[],"days":{},"holidays":{},"recurring":[],"allocations":[],"business":[],"timetable":[],"departments":["교무실"],"weather":{"nx":60,"ny":127,"landCode":"11B00000","tempCode":"11B10101"}}');
select set_config('request.jwt.claim.sub',pg_temp.id('teacher')::text,true);
select pg_temp.ok((select document->'units'=(select value->'units' from ta_doc) from public.teaching_plans where course_id=pg_temp.id('course')),'calendar change preserves authored unit');
select pg_temp.ok(public.refresh_teaching_reference(pg_temp.id('course'),3)=4,'reference refresh after calendar change');
select pg_temp.ok((select document->'units'=(select value->'units' from ta_doc) and document->'evaluations'=(select value->'evaluations' from ta_doc) from public.teaching_plans where course_id=pg_temp.id('course')),'explicit refresh preserves lesson and assessment');
select set_config('request.jwt.claim.sub',pg_temp.id('admin')::text,true);
create function pg_temp.resize(n int,v int) returns uuid language sql as $$select public.save_academic_year(pg_temp.id('school'),2027,v,'[{"start_date":"2027-03-02","end_date":"2027-07-20"},{"start_date":"2027-08-23","end_date":"2028-02-29"}]',array[2,n,2])$$;
select pg_temp.resize(3,1);
insert into ta select 'new_class',id from public.classes where academic_year_id=pg_temp.id('year') and grade=2 and class_number=3;
insert into ta select 'event',gen_random_uuid();
insert into public.events(id,workspace_id,academic_year_id,title,start_date,end_date,event_type,target_grades,target_class_ids) values(pg_temp.id('event'),pg_temp.id('school'),pg_temp.id('year'),'학급별 진로 행사','2027-05-06','2027-05-06','school',array[2]::smallint[],array[pg_temp.id('new_class')]);
do $guard$ begin
 begin
  perform pg_temp.resize(2,2);
  set constraints all immediate;
  raise exception 'FAIL class referenced by live event deleted';
 exception when foreign_key_violation then if sqlerrm not like '학급 %' then raise; end if; end;
 perform pg_temp.ok(exists(select 1 from public.classes where id=pg_temp.id('new_class')),'class retained');
 perform pg_temp.ok((select version=2 from public.academic_years where id=pg_temp.id('year')),'version unchanged');
end $guard$;
-- The allocation has a class reference independent of the event target array.
update public.events set target_class_ids='{}' where id=pg_temp.id('event');
select public.save_calendar_changes(pg_temp.id('school'),pg_temp.id('year'),jsonb_build_array(jsonb_build_object('kind','event','id',pg_temp.id('event'),'version',(select version from public.events where id=pg_temp.id('event')),'beforeAllocations','[]'::jsonb,'allocations',jsonb_build_array(jsonb_build_object('id','class-alloc','eventId',pg_temp.id('event'),'classId',pg_temp.id('new_class'),'date','2027-05-06','title','학급별 진로 행사','department','교무실','start',1,'end',1,'areas','{"2":"진로"}'::jsonb)),'value',jsonb_build_object('title','학급별 진로 행사','start_date','2027-05-06','end_date','2027-05-06','event_type','school','target_grades',jsonb_build_array(2),'target_class_ids','[]'::jsonb,'department','교무실','description','','activity_area','없음'))),'{"vacations":[],"days":{},"holidays":{},"recurring":[],"allocations":[],"business":[],"timetable":[],"departments":["교무실"],"weather":{"nx":60,"ny":127,"landCode":"11B00000","tempCode":"11B10101"}}');
select pg_temp.ok((select exists(select 1 from jsonb_array_elements(document->'allocations') a where a->>'classId'=pg_temp.id('new_class')::text) from public.annual_academic_plans where academic_year_id=pg_temp.id('year')),'allocation fixture persisted');
do $alloc$ begin
 begin
  perform pg_temp.resize(2,2);
  raise exception 'FAIL class referenced by allocation deleted';
 exception when foreign_key_violation then if sqlerrm not like '학급 %' then raise; end if; end;
 perform pg_temp.ok(exists(select 1 from public.classes where id=pg_temp.id('new_class')),'allocated class retained');
end $alloc$;
rollback;
select 'PASS class event and allocation protection' result;