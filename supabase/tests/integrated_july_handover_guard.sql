-- Phase 5: synthetic teaching plans. Acceptance only; rollback all fixtures.
begin;
-- Candidate only; preserve explicit domain permissions and serialize lease release.
CREATE OR REPLACE FUNCTION private.save_curriculum_legacy(target_plan uuid, expected_version integer, entries jsonb)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare target uuid; current_version integer;
begin
  select workspace_id into target from public.curriculum_plans where id=target_plan;
  perform 1 from public.workspaces where id=target for share;
  if auth.uid() is null or not private.can_plan(target,'curriculum') then raise exception '편집 권한이 없습니다.' using errcode='42501'; end if;
  select version into current_version from public.curriculum_plans where id=target_plan for update;
  if current_version is distinct from expected_version then raise exception '다른 사용자가 편성표를 저장했습니다. 새로고침 후 다시 입력해 주세요.'; end if;
  if jsonb_typeof(entries) is distinct from 'array' then raise exception '편성표 입력 형식을 확인해 주세요.'; end if;
  if jsonb_array_length(entries)>3600 then raise exception '편성표 입력 형식을 확인해 주세요.'; end if;
  if exists(select 1 from jsonb_array_elements(entries) e where
    not (e ?& array['subject_id','grade','semester','hours'])
    or (e->>'hours') is null or (e->>'hours') !~ '^[0-9]+$'
    or not exists(select 1 from public.subjects s where s.id=(e->>'subject_id')::uuid and s.workspace_id=target)) then raise exception '과목 또는 시수 입력을 확인해 주세요.'; end if;
  delete from public.curriculum_hours where plan_id=target_plan;
  insert into public.curriculum_hours(workspace_id,plan_id,subject_id,grade,semester,hours)
  select target,target_plan,(e->>'subject_id')::uuid,(e->>'grade')::smallint,(e->>'semester')::smallint,(e->>'hours')::integer from jsonb_array_elements(entries) e;
  update public.curriculum_plans set version=version+1,updated_at=now() where id=target_plan;
  insert into public.activity_log(workspace_id,actor_id,action,label) select target,auth.uid(),'save',cohort_year||'학년도 입학생 편성표 저장' from public.curriculum_plans where id=target_plan;
  return current_version+1;
end $function$
;
CREATE OR REPLACE FUNCTION private.curriculum_design_release(target_plan uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare owner_id uuid; owner_role text; target uuid;
begin
 select workspace_id into target from public.curriculum_plans where id=target_plan;
 if target is null then raise exception '편성표를 찾지 못했습니다.'; end if;
 owner_role:=private.workspace_role(target);
 if auth.uid() is null or (owner_role is distinct from 'admin' and not private.can_plan(target,'curriculum')) then
   raise exception '편집 권한이 없습니다.' using errcode='42501';
 end if;
 perform pg_advisory_xact_lock(hashtextextended(target_plan::text,6));
 select editor_id into owner_id from public.curriculum_design_locks where plan_id=target_plan for update;
 if owner_id=auth.uid() or owner_role='admin' then
  delete from public.curriculum_design_locks where plan_id=target_plan;
 end if;
end $function$
;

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
select set_config('request.jwt.claim.sub',pg_temp.id('admin')::text,true);
select public.save_planning_permission(pg_temp.id('school'),pg_temp.id('admin'),'timetable',true,0);
select public.save_planning_permission(pg_temp.id('school'),pg_temp.id('admin'),'plans',true,0);
with p as (insert into public.curriculum_plans(workspace_id,cohort_year) values(pg_temp.id('school'),2026) returning id) insert into ta select 'curriculum',id from p;
create temp table integrated_curriculum as select jsonb_build_object('format','eduplan-curriculum-v2','cohortYear',2026,'weeks','{"2026":{"count":17,"status":"confirmed"},"2027":{"count":17,"status":"confirmed"},"2028":{"count":17,"status":"confirmed"}}'::jsonb,'cells',jsonb_build_array(jsonb_build_object('subjectId',pg_temp.id('subject'),'grade',2,'semester',1,'weekly',4,'manual',0,'adjustments','[]'::jsonb)),'choiceSets','[]'::jsonb) doc;
select public.curriculum_design_acquire(pg_temp.id('curriculum'),false);
select public.curriculum_design_save(pg_temp.id('curriculum'),1,0,(select doc from integrated_curriculum));
insert into ta values('curriculum1',(public.publish_curriculum_from(pg_temp.id('curriculum'),2,1,'2027-03-01','최초 편성')->>'id')::uuid);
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
select pg_temp.ok((select expected_hours=68 from public.teaching_courses where id=pg_temp.id('course')),'linked curriculum expected hours');
select set_config('request.jwt.claim.sub',pg_temp.id('admin')::text,true);
insert into ta values('calendar1',public.publish_school_plan(pg_temp.id('school'),pg_temp.id('year'),'calendar',1,'2027-03-01','최초 학사일정'));
select public.write_shared_work(pg_temp.id('school'),pg_temp.id('year'),gen_random_uuid(),'{"op":"create","items":[{"id":"meeting","date":"2027-05-03","department":"교무지원부","kind":"업무","text":"교육과정 협의회","resources":[]}]}');
do $integration$
declare s uuid:=pg_temp.id('school'); y uuid:=pg_temp.id('year'); cls uuid; doc jsonb; result jsonb; p1 uuid; p2 uuid; before_stamp text; original jsonb; published_calendar jsonb; old_curriculum jsonb;
begin
 select id into cls from public.classes where academic_year_id=y and grade=2 and class_number=1;
 doc:=jsonb_build_object('year',2027,'status','draft','calendarVersion',1,'classes',jsonb_build_array(jsonb_build_object('id',cls,'grade',2,'label','2-1')),'subjects',jsonb_build_array(jsonb_build_object('id',pg_temp.id('subject'),'label','국어','kind','subject')),'teachers',jsonb_build_array(jsonb_build_object('id',pg_temp.id('staff'),'label','가상 국어교사'),jsonb_build_object('id',pg_temp.id('other_staff'),'label','가상 동료교사')),'groups','[]'::jsonb,'rooms','[]'::jsonb,'weekly',jsonb_build_array(jsonb_build_object('id','lesson1','scope','class','scopeId',cls,'weekday',1,'period',1,'subjectId',pg_temp.id('subject'),'teacherId',pg_temp.id('staff'),'room','')),'dayRules','[]'::jsonb,'overrides','[]'::jsonb,'timetableConfig','{"lessons":[],"unavailable":[],"periods":{"1":2},"bell":[{"type":"lesson","period":1,"label":"1교시","start":"09:00","end":"09:45"},{"type":"lesson","period":2,"label":"2교시","start":"09:55","end":"10:40"}]}'::jsonb);
 result:=public.save_timetable_document(s,y,0,doc);
 perform pg_temp.ok(result->>'ok'='true','first timetable saved');
 p1:=(public.publish_timetable_from(s,y,1,'2027-03-02')->>'id')::uuid;
 select document into original from public.timetable_publications where id=p1;
 select payload into published_calendar from public.school_plan_publications where id=pg_temp.id('calendar1');
 select document into old_curriculum from public.curriculum_design_snapshots where id=pg_temp.id('curriculum1');
 before_stamp:=public.planning_source_stamp(s,y);
 perform public.curriculum_design_acquire(pg_temp.id('curriculum'),false);
 perform public.curriculum_design_save(pg_temp.id('curriculum'),2,1,jsonb_set((select ic.doc from integrated_curriculum ic),'{cells,0,manual}','2'));
 perform public.publish_curriculum_from(pg_temp.id('curriculum'),3,2,'2027-05-01','국어 시수 조정');
 perform public.save_calendar_changes(s,y,'[{"kind":"day","date":"2027-05-03","before":null,"value":{"type":"discretionary","name":"학교 행사 후 휴업","enabled":true,"weekday":1}}]','{"vacations":[],"days":{},"holidays":{},"recurring":[],"allocations":[],"business":[],"timetable":[],"departments":["교무실"],"weather":{"nx":60,"ny":127,"landCode":"11B00000","tempCode":"11B10101"}}');
 perform public.publish_school_plan(s,y,'calendar',2,'2027-05-01','5월 학사일정 변경');
 perform pg_temp.ok(before_stamp is distinct from public.planning_source_stamp(s,y),'stale operation stamp');
 begin
  perform public.save_timetable_operation_days(s,y,p1,before_stamp,jsonb_build_array(jsonb_build_object('date','2027-05-03','overrides','[]'::jsonb)));
  raise exception 'FAIL stale operation accepted';
 exception when raise_exception then if sqlerrm not like '학교 운영 자료가 변경%' then raise; end if; end;
 doc:=public.read_timetable_document(s,y)->'document';
 doc:=jsonb_set(jsonb_set(doc,'{calendarVersion}','2'),'{weekly,0,period}','2');
 result:=public.save_timetable_document(s,y,1,doc);
 perform pg_temp.ok(result->>'ok'='true','updated timetable saved');
 p2:=(public.publish_timetable_from(s,y,2,'2027-05-04')->>'id')::uuid;
 perform pg_temp.ok(p2<>p1,'second basic timetable publication');
 perform pg_temp.ok((select document=original from public.timetable_publications where id=p1),'historical timetable preserved');
 perform pg_temp.ok((select payload=published_calendar from public.school_plan_publications where id=pg_temp.id('calendar1')),'historical calendar preserved');
 perform pg_temp.ok((select document=old_curriculum from public.curriculum_design_snapshots where id=pg_temp.id('curriculum1')),'historical curriculum preserved');
 perform pg_temp.ok(jsonb_array_length(public.shared_work_year(s,y)->'entries')=1,'independent shared work preserved');
end $integration$;
select set_config('request.jwt.claim.sub',pg_temp.id('teacher')::text,true);
select pg_temp.ok((select expected_hours=68 from public.teaching_courses where id=pg_temp.id('course')),'authored baseline is not silently replaced');
select pg_temp.ok(public.refresh_teaching_reference(pg_temp.id('course'),4)=5,'explicit source refresh');
select pg_temp.ok((select expected_hours=70 from public.teaching_courses where id=pg_temp.id('course')),'reference changes from 68 to 70');
select pg_temp.ok((select document->'units'=(select value->'units' from ta_doc) and document->'evaluations'=(select value->'evaluations' from ta_doc) from public.teaching_plans where course_id=pg_temp.id('course')),'lesson and assessment content preserved');
-- July handover: old and successor retain school membership but duties move.
select set_config('request.jwt.claim.sub',pg_temp.id('admin')::text,true);
select public.save_planning_permission(pg_temp.id('school'),pg_temp.id('teacher'),d,true,0) from unnest(array['curriculum','calendar','timetable']) d;
select public.curriculum_design_release(pg_temp.id('curriculum'));
select set_config('request.jwt.claim.sub',pg_temp.id('teacher')::text,true);
select pg_temp.ok((public.curriculum_design_acquire(pg_temp.id('curriculum'),false)->>'acquired')::boolean,'outgoing teacher lease');
select public.curriculum_design_save(pg_temp.id('curriculum'),3,2,jsonb_set((select doc from integrated_curriculum),'{cells,0,manual}','4'));
create temp table handover_before as select document from public.curriculum_design_documents where plan_id=pg_temp.id('curriculum');
grant select on handover_before to authenticated;
select public.save_calendar_changes(pg_temp.id('school'),pg_temp.id('year'),'[{"kind":"day","date":"2027-10-18","before":null,"value":{"type":"discretionary","name":"2학기 재량휴업 검토안","enabled":true,"weekday":1}}]','{"vacations":[],"days":{},"holidays":{},"recurring":[],"allocations":[],"business":[],"timetable":[],"departments":["교무실"],"weather":{"nx":60,"ny":127,"landCode":"11B00000","tempCode":"11B10101"}}');
select set_config('request.jwt.claim.sub',pg_temp.id('admin')::text,true);
select public.save_planning_permission(pg_temp.id('school'),pg_temp.id('teacher'),d,false,1) from unnest(array['curriculum','calendar','timetable']) d;
select public.save_planning_permission(pg_temp.id('school'),pg_temp.id('other'),d,true,0) from unnest(array['curriculum','calendar','timetable']) d;
select set_config('request.jwt.claim.sub',pg_temp.id('other')::text,true);
select pg_temp.ok((select document=(select document from handover_before) from public.curriculum_design_documents where plan_id=pg_temp.id('curriculum')),'successor sees saved curriculum draft');
select pg_temp.ok((select document#>>'{days,2027-10-18,name}'='2학기 재량휴업 검토안' from public.annual_academic_plans where academic_year_id=pg_temp.id('year')),'successor sees saved calendar draft');
select pg_temp.ok(not (public.curriculum_design_acquire(pg_temp.id('curriculum'),false)->>'acquired')::boolean,'outgoing lease still blocks immediate editing');
select set_config('request.jwt.claim.sub',pg_temp.id('admin')::text,true);
select public.curriculum_design_release(pg_temp.id('curriculum'));
select set_config('request.jwt.claim.sub',pg_temp.id('other')::text,true);
select pg_temp.ok((public.curriculum_design_acquire(pg_temp.id('curriculum'),false)->>'acquired')::boolean,'successor acquires after admin release');
select public.curriculum_design_save(pg_temp.id('curriculum'),4,3,jsonb_set((select document from handover_before),'{cells,0,manual}','6'));
select public.publish_curriculum_from(pg_temp.id('curriculum'),5,4,'2027-08-23','후임자 수정 확정');
select public.curriculum_design_release(pg_temp.id('curriculum'));
select pg_temp.ok((public.curriculum_design_acquire(pg_temp.id('curriculum'),false)->>'acquired')::boolean,'domain-granted viewer can release and reacquire own lease');
select public.save_calendar_changes(pg_temp.id('school'),pg_temp.id('year'),'[{"kind":"day","date":"2027-10-18","before":{"type":"discretionary","name":"2학기 재량휴업 검토안","enabled":true,"weekday":1},"value":{"type":"discretionary","name":"후임자 확정 재량휴업","enabled":true,"weekday":1}}]','{"vacations":[],"days":{},"holidays":{},"recurring":[],"allocations":[],"business":[],"timetable":[],"departments":["교무실"],"weather":{"nx":60,"ny":127,"landCode":"11B00000","tempCode":"11B10101"}}');
select public.publish_school_plan(pg_temp.id('school'),pg_temp.id('year'),'calendar',4,'2027-08-23','후임자 학사일정');
-- September Monday cover: successor now owns timetable duty as well.
do $successor$
declare s uuid:=pg_temp.id('school'); y uuid:=pg_temp.id('year'); p uuid; cls uuid;
begin
 select (public.effective_timetables(s,y)->1->>'id')::uuid into p;
 select id into cls from public.classes where academic_year_id=y and grade=2 and class_number=1;
 perform public.save_timetable_operation_days(s,y,p,public.planning_source_stamp(s,y),jsonb_build_array(jsonb_build_object('date','2027-09-06','overrides',jsonb_build_array(jsonb_build_object('id','handover-cover','date','2027-09-06','period',2,'scope','class','scopeId',cls,'action','replace','subjectId',pg_temp.id('subject'),'teacherId',pg_temp.id('other_staff'),'room','','note','후임자 보결 배정')))));
 perform pg_temp.ok((select count(*)=1 from public.timetable_operation_days where academic_year_id=y),'successor timetable operation saved');
end $successor$;
select set_config('request.jwt.claim.sub',pg_temp.id('teacher')::text,true);
do $old$ begin
 begin
  perform public.curriculum_design_release(pg_temp.id('curriculum'));
  raise exception 'FAIL former editor can release lease';
 exception when insufficient_privilege then null; end;
 begin
  perform public.save_timetable_operation_days(pg_temp.id('school'),pg_temp.id('year'),(public.effective_timetables(pg_temp.id('school'),pg_temp.id('year'))->1->>'id')::uuid,public.planning_source_stamp(pg_temp.id('school'),pg_temp.id('year')),jsonb_build_array(jsonb_build_object('date','2027-09-06','overrides','[]'::jsonb)));
  raise exception 'FAIL former timetable editor can clear cover';
 exception when insufficient_privilege then null; when raise_exception then if sqlerrm not like '수업 운영 수정 권한%' then raise; end if; end;
 begin
  perform public.curriculum_design_save(pg_temp.id('curriculum'),4,3,(select document from handover_before));
  raise exception 'FAIL former editor can save';
 exception when insufficient_privilege then null; end;
 begin
  perform public.publish_curriculum_from(pg_temp.id('curriculum'),5,4,'2027-08-23','이전 담당자');
  raise exception 'FAIL former editor can publish';
 exception when insufficient_privilege then null; end;
 begin
  perform public.save_calendar_changes(pg_temp.id('school'),pg_temp.id('year'),'[{"kind":"day","date":"2027-10-19","before":null,"value":{"type":"discretionary","name":"권한 회수 후 저장","enabled":true,"weekday":2}}]','{"vacations":[],"days":{},"holidays":{},"recurring":[],"allocations":[],"business":[],"timetable":[],"departments":["교무실"],"weather":{"nx":60,"ny":127,"landCode":"11B00000","tempCode":"11B10101"}}');
  raise exception 'FAIL former calendar editor can save';
 exception when insufficient_privilege then null; end;
end $old$;
select pg_temp.ok(public.save_teaching_plan(pg_temp.id('course'),5,(select document from public.teaching_plans where course_id=pg_temp.id('course')),false)=6,'outgoing teacher retains ordinary course rights');
reset role;
select pg_temp.ok((select hours=74 from public.curriculum_hours where plan_id=pg_temp.id('curriculum') and subject_id=pg_temp.id('subject') and grade=2 and semester=1),'successor curriculum retained');
select pg_temp.ok((select document#>>'{days,2027-10-18,name}'='후임자 확정 재량휴업' and not(document->'days'?'2027-10-19') from public.annual_academic_plans where academic_year_id=pg_temp.id('year')),'successor calendar retained');
select pg_temp.ok((select count(*)=3 from public.curriculum_design_snapshots where plan_id=pg_temp.id('curriculum')),'all three curriculum snapshots retained');
select pg_temp.ok((select editor_id=pg_temp.id('other') from public.curriculum_design_locks where plan_id=pg_temp.id('curriculum')),'successor lease retained');
select pg_temp.ok((select count(*)=1 from public.timetable_operation_days where academic_year_id=pg_temp.id('year')),'successor timetable retained');
rollback;
select 'PASS July duty handover' result;
