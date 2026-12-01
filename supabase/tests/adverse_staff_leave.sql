-- Phase 5: synthetic teaching plans. Acceptance only; rollback all fixtures.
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
-- Midyear leave, substitute and return.
select set_config('request.jwt.claim.sub',pg_temp.id('admin')::text,true);
create temp table staff_before as select to_jsonb(s) doc from public.staff_appointments s where id=pg_temp.id('staff');
create temp table teaching_before as select document from public.teaching_plans where course_id=pg_temp.id('course');
grant select on teaching_before to authenticated;
select public.save_planning_permission(pg_temp.id('school'),pg_temp.id('teacher'),'calendar',true,0);
select public.save_staff_appointment(pg_temp.id('school'),pg_temp.id('year'),pg_temp.id('staff'),1,(select doc from staff_before)||'{"department":"교무실","is_department_head":true,"status":"재직"}'::jsonb);
select set_config('request.jwt.claim.sub',pg_temp.id('teacher')::text,true);
select pg_temp.ok(private.is_work_department_head(pg_temp.id('school'),pg_temp.id('year'),'교무실'),'active head authority');
select set_config('request.jwt.claim.sub',pg_temp.id('admin')::text,true);
do $leave$ declare payload jsonb; outrow jsonb; begin
 select to_jsonb(s)||'{"status":"휴직"}'::jsonb into payload from public.staff_appointments s where id=pg_temp.id('staff');
 outrow:=public.save_staff_appointment(pg_temp.id('school'),pg_temp.id('year'),pg_temp.id('staff'),2,payload);
 perform pg_temp.ok((outrow->>'version')::int=3 and outrow->>'teacher_id'=pg_temp.id('person')::text,'leave preserves identity');
 begin
  perform public.save_staff_appointment(pg_temp.id('school'),pg_temp.id('year'),pg_temp.id('staff'),2,payload);
  raise exception 'FAIL stale roster saved';
 exception when raise_exception then if sqlerrm not like '교원 명부가 변경%' then raise; end if; end;
end $leave$;
select set_config('request.jwt.claim.sub',pg_temp.id('teacher')::text,true);
select pg_temp.ok(not private.is_work_department_head(pg_temp.id('school'),pg_temp.id('year'),'교무실'),'leave suspends department head authority');
select pg_temp.ok(private.can_plan(pg_temp.id('school'),'calendar'),'explicit calendar grant separate from employment status');
select set_config('request.jwt.claim.sub',pg_temp.id('admin')::text,true);
select public.save_planning_permission(pg_temp.id('school'),pg_temp.id('teacher'),'calendar',false,1);
reset role;
insert into ta values('sub_account',gen_random_uuid()),('sub_person',gen_random_uuid());
insert into auth.users(id,aud,role,email,email_confirmed_at,raw_user_meta_data) values(pg_temp.id('sub_account'),'authenticated','authenticated',pg_temp.id('sub_account')||'@example.invalid',now(),'{}');
insert into public.workspace_members(workspace_id,user_id,role) values(pg_temp.id('school'),pg_temp.id('sub_account'),'viewer');
insert into public.school_teachers(id,workspace_id) values(pg_temp.id('sub_person'),pg_temp.id('school'));
set local role authenticated;
insert into ta select 'sub_staff',(public.save_staff_appointment(pg_temp.id('school'),pg_temp.id('year'),null,0,(select doc from staff_before)||jsonb_build_object('teacher_id',pg_temp.id('sub_person'),'user_id',pg_temp.id('sub_account'),'display_name','가상 기간제교사','employment','기간제','status','재직','is_department_head',false))->>'id')::uuid;
select pg_temp.ok((select count(*)=3 from public.staff_appointments where academic_year_id=pg_temp.id('year')),'independent substitute appointment');
select public.save_teaching_course(pg_temp.id('school'),pg_temp.id('course'),4,pg_temp.settings('sub_staff')||'{"teacher_name":"가상 기간제교사"}'::jsonb,null);
select set_config('request.jwt.claim.sub',pg_temp.id('sub_account')::text,true);
select pg_temp.ok((select document=(select document from teaching_before) from public.teaching_plans where course_id=pg_temp.id('course')),'authored plan unchanged by handover');
select pg_temp.ok(public.save_teaching_plan(pg_temp.id('course'),5,(select jsonb_set(document,'{units,0,note}','"기간제교사 추가 비고"') from public.teaching_plans where course_id=pg_temp.id('course')),false)=6,'replacement edits plan');
select set_config('request.jwt.claim.sub',pg_temp.id('admin')::text,true);
do $return$ declare payload jsonb; begin
 select to_jsonb(s)||'{"status":"재직"}'::jsonb into payload from public.staff_appointments s where id=pg_temp.id('staff');
 perform public.save_staff_appointment(pg_temp.id('school'),pg_temp.id('year'),pg_temp.id('staff'),3,payload);
 select to_jsonb(s)||'{"status":"전출"}'::jsonb into payload from public.staff_appointments s where id=pg_temp.id('sub_staff');
 perform public.save_staff_appointment(pg_temp.id('school'),pg_temp.id('year'),pg_temp.id('sub_staff'),1,payload);
end $return$;
select public.save_teaching_course(pg_temp.id('school'),pg_temp.id('course'),6,pg_temp.settings(),null);
select set_config('request.jwt.claim.sub',pg_temp.id('sub_account')::text,true);
do $denied$ begin
 begin
  perform public.save_teaching_plan(pg_temp.id('course'),7,(select document from teaching_before),false);
  raise exception 'FAIL former replacement still permitted';
 exception when insufficient_privilege then null; end;
end $denied$;
select set_config('request.jwt.claim.sub',pg_temp.id('teacher')::text,true);
select pg_temp.ok(public.save_teaching_plan(pg_temp.id('course'),7,(select document from public.teaching_plans where course_id=pg_temp.id('course')),false)=8,'returning teacher can save');
select pg_temp.ok(not private.can_plan(pg_temp.id('school'),'calendar'),'revoked duty does not automatically return');
select pg_temp.ok((select document#>>'{units,0,note}'='기간제교사 추가 비고' from public.teaching_plans where course_id=pg_temp.id('course')),'replacement edits preserved');
reset role;
select pg_temp.ok((select count(*)=3 from public.staff_appointment_history where appointment_id=pg_temp.id('staff')),'leave and return history retained');
rollback;
select 'PASS staff leave, substitute and return' as result;
