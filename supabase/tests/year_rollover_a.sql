-- Phase 6: reuse synthetic teaching setup and extend through year rollover. Acceptance only.
begin;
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
-- Rollover: reuse the same school, never the old grade/class IDs.
select set_config('request.jwt.claim.sub',pg_temp.id('admin')::text,true);
insert into ta values('year2',public.save_academic_year(pg_temp.id('school'),2028,0,'[{"start_date":"2028-03-02","end_date":"2028-07-20"},{"start_date":"2028-08-21","end_date":"2029-02-28"}]',array[3,2,2]));
select pg_temp.ok((select count(*)=6 from public.classes where academic_year_id=pg_temp.id('year')) and (select count(*)=7 from public.classes where academic_year_id=pg_temp.id('year2')),'old six classes and new seven');
select pg_temp.ok(not exists(select 1 from public.classes a join public.classes b on a.id=b.id where a.academic_year_id=pg_temp.id('year') and b.academic_year_id=pg_temp.id('year2')),'no old class identity reused');
select pg_temp.ok((select count(*)=2 from public.academic_years where workspace_id=pg_temp.id('school')),'two years under one school');
select pg_temp.ok(not exists(select 1 from public.staff_appointments where academic_year_id=pg_temp.id('year2')),'no automatic staff duplication');
create temp table rollover_old as select document,version from public.annual_academic_plans where academic_year_id=pg_temp.id('year');
create temp table rollover_staff as select to_jsonb(a) doc from public.staff_appointments a where id=pg_temp.id('other_staff');
do $test$
declare old_class uuid; payload jsonb; new_staff jsonb; old_year uuid:=pg_temp.id('year'); new_year uuid:=pg_temp.id('year2'); school uuid:=pg_temp.id('school');
begin
 select id into old_class from public.classes where academic_year_id=old_year and grade=2 and class_number=1;
 payload:=(select doc from rollover_staff)||jsonb_build_object('homeroom_class_id',old_class,'is_department_head',false);
 begin
  perform public.save_staff_appointment(school,new_year,null,0,payload);
  raise exception 'FAIL old class accepted';
 exception when raise_exception then if sqlerrm not like '담임 학급은 같은 학년도%' then raise; end if; end;
 payload:=payload||jsonb_build_object('homeroom_class_id',null,'user_id',null,'status','배치 예정');
 new_staff:=public.save_staff_appointment(school,new_year,null,0,payload);
 perform pg_temp.ok(new_staff->>'teacher_id'=pg_temp.id('other_person')::text and new_staff->>'id'<>pg_temp.id('other_staff')::text,'stable identity new appointment');
 begin
  perform public.save_staff_appointment(school,new_year,null,0,payload);
  raise exception 'FAIL duplicate unlinked staff';
 exception when unique_violation then null; end;
 perform pg_temp.ok((select count(*)=1 from public.staff_appointments where academic_year_id=new_year),'no duplicate even without account');
 perform pg_temp.ok((select to_jsonb(a)=(select doc from rollover_staff) from public.staff_appointments a where id=pg_temp.id('other_staff')),'old staff appointment unchanged');
 perform pg_temp.ok(not exists(select 1 from public.staff_appointments where academic_year_id=new_year and teacher_id=pg_temp.id('person')),'departing teacher not copied');
end $test$;
-- Scope each annual plan to its own year and preserve earlier plan.
select public.save_calendar_changes(pg_temp.id('school'),pg_temp.id('year2'),'[{"kind":"day","date":"2028-03-02","before":null,"value":{"type":"instructional","name":"개학","enabled":true,"weekday":4}}]','{"vacations":[],"days":{},"holidays":{},"recurring":[],"allocations":[],"business":[],"timetable":[],"departments":["교무실"],"weather":{"nx":60,"ny":127,"landCode":"11B00000","tempCode":"11B10101"}}');
select pg_temp.ok((select a.document=o.document and a.version=o.version from public.annual_academic_plans a cross join rollover_old o where a.academic_year_id=pg_temp.id('year')),'old academic calendar immutable after new year save');
-- Four entering cohorts span the transition; distinct marker hours prove the grade/entry-year mapping.
do $test$
declare cohort int; plan uuid;
begin
 for cohort in 2025..2028 loop
  insert into public.curriculum_plans(workspace_id,cohort_year) values(pg_temp.id('school'),cohort) returning id into plan;
  perform public.save_curriculum(plan,1,(select jsonb_agg(jsonb_build_object('subject_id',pg_temp.id('subject'),'grade',g,'semester',1,'hours',(cohort-2020)*10+g)) from generate_series(1,3) g));
 end loop;
 perform pg_temp.ok((select sum(h.hours) from public.curriculum_hours h join public.curriculum_plans p on p.id=h.plan_id where p.workspace_id=pg_temp.id('school') and p.cohort_year=2027-h.grade+1 and h.semester=1)=186,'2027 cohort totals');
 perform pg_temp.ok((select sum(h.hours) from public.curriculum_hours h join public.curriculum_plans p on p.id=h.plan_id where p.workspace_id=pg_temp.id('school') and p.cohort_year=2028-h.grade+1 and h.semester=1)=216,'2028 cohort totals');
end $test$;
select public.save_planning_permission(pg_temp.id('school'),pg_temp.id('teacher'),'calendar',true,0);
select public.manage_member(pg_temp.id('school'),pg_temp.id('other'),'admin');
select public.manage_member(pg_temp.id('school'),pg_temp.id('teacher'),null);
-- Removing the current owner must never implicitly transfer the school.
do $test$
begin
  perform public.manage_member(pg_temp.id('school'),pg_temp.id('admin'),null);
  raise exception 'FAIL: implicit ownership transfer';
exception when insufficient_privilege then null;
end $test$;
select pg_temp.ok((select owner_id from public.workspaces where id=pg_temp.id('school'))=pg_temp.id('admin'),'owner retained after refused removal');
select public.transfer_school_owner(pg_temp.id('school'),pg_temp.id('other'));
select set_config('request.jwt.claim.sub',pg_temp.id('other')::text,true);
select pg_temp.ok((select role from public.workspace_members where workspace_id=pg_temp.id('school') and user_id=pg_temp.id('admin'))='admin','previous owner retained as co-admin');
select public.manage_member(pg_temp.id('school'),pg_temp.id('admin'),null);
select pg_temp.ok((select owner_id from public.workspaces where id=pg_temp.id('school'))=pg_temp.id('other'),'administrator handover');
select pg_temp.ok(not private.can_plan(pg_temp.id('school'),'calendar'),'new admin has no implicit calendar authority');
select public.save_planning_permission(pg_temp.id('school'),pg_temp.id('other'),'calendar',true,0);
select pg_temp.ok(private.can_plan(pg_temp.id('school'),'calendar'),'explicit duty granted');
select set_config('request.jwt.claim.sub',pg_temp.id('teacher')::text,true);
select pg_temp.ok(not exists(select 1 from public.workspaces where id=pg_temp.id('school')) and not private.can_plan(pg_temp.id('school'),'calendar'),'departed member denied access');
reset role;
select pg_temp.ok(not exists(select 1 from public.planning_permissions where workspace_id=pg_temp.id('school') and user_id=pg_temp.id('teacher')),'departed permission removed');
select pg_temp.ok((select document->'units'=(select value->'units' from ta_doc) and document->'evaluations'=(select value->'evaluations' from ta_doc) from public.teaching_plans where course_id=pg_temp.id('course')),'departed teacher authored plan retained');
rollback;
select 'PASS phase 6 rollover lifecycle' as result;
