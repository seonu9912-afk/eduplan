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
-- Stress test: three ordinary members receive all six domain grants, no admin promotion.
reset role;
insert into ta values('third',gen_random_uuid());
insert into auth.users(id,aud,role,email,email_confirmed_at,raw_user_meta_data) values(pg_temp.id('third'),'authenticated','authenticated',pg_temp.id('third')||'@example.invalid',now(),'{}');
insert into public.workspace_members(workspace_id,user_id,role) values(pg_temp.id('school'),pg_temp.id('third'),'viewer');
set local role authenticated;
select set_config('request.jwt.claim.sub',pg_temp.id('admin')::text,true);
select public.save_planning_permission(pg_temp.id('school'),pg_temp.id(k),d,true,0) from unnest(array['teacher','other','third']) k cross join unnest(array['curriculum','calendar','plans','timetable','assessment','staffing']) d;
select public.curriculum_design_release(pg_temp.id('curriculum'));
create function pg_temp.actor(k text) returns text language sql as $$select set_config('request.jwt.claim.sub',pg_temp.id(k)::text,true)$$;
create function pg_temp.policy(t text) returns jsonb language sql as $$select jsonb_build_object('schema_version',1,'purpose','','direction','공통 방향','policy',t,'absence_policy','','ai_policy','')$$;
create function pg_temp.day(d text,t text) returns jsonb language sql as $$select public.save_calendar_changes(pg_temp.id('school'),pg_temp.id('year'),jsonb_build_array(jsonb_build_object('kind','day','date',d,'before',null,'value',jsonb_build_object('type','discretionary','name',t,'enabled',true,'weekday',1))),'{"vacations":[],"days":{},"holidays":{},"recurring":[],"allocations":[],"business":[],"timetable":[],"departments":["교무실"],"weather":{"nx":60,"ny":127,"landCode":"11B00000","tempCode":"11B10101"}}')$$;
do $three$
declare s uuid:=pg_temp.id('school'); y uuid:=pg_temp.id('year'); k text; d text; i int:=0; doc jsonb; r jsonb; p uuid;
begin
 foreach k in array array['teacher','other','third'] loop
  perform pg_temp.actor(k);
  perform pg_temp.ok(private.workspace_role(s)='viewer','ordinary member role');
  foreach d in array array['curriculum','calendar','plans','timetable','assessment','staffing'] loop
   perform pg_temp.ok(private.can_plan(s,d),'all six grants visible for '||k||' '||d);
  end loop;
  i:=i+1;
  perform pg_temp.ok((pg_temp.day('2027-10-'||(10+i)::text,'공동 담당자 '||k)->>'ok')::boolean,'independent calendar save '||k);
  perform public.write_shared_work(s,y,gen_random_uuid(),jsonb_build_object('op','create','items',jsonb_build_array(jsonb_build_object('id','team-'||k,'date','2027-10-11','department','교무지원부','kind','업무','text','업무 등록 '||k,'resources','[]'::jsonb))));
  perform pg_temp.ok(public.save_school_assessment_policy(s,y,i-1,pg_temp.policy('평가 방침 '||k))=i,'shared assessment policy revision '||k);
 end loop;
 perform pg_temp.ok(jsonb_array_length(public.shared_work_year(s,y)->'entries')=4,'all three work entries plus original retained');
 perform pg_temp.ok(public.read_school_assessment_policy(s,y,null)->>'version'='3','assessment current version');
 begin
  perform public.save_school_assessment_policy(s,y,1,pg_temp.policy('오래된 수정안'));
  raise exception 'FAIL stale policy accepted';
 exception when serialization_failure then null; end;
 doc:=public.read_timetable_document(s,y)->'document';
 doc:=jsonb_set(doc,'{calendarVersion}',to_jsonb((select version from public.annual_academic_plans where academic_year_id=y)));
 perform pg_temp.actor('teacher');
 r:=public.save_timetable_document(s,y,2,doc);
 perform pg_temp.ok(r->>'ok'='true','first timetable editor');
 perform pg_temp.actor('other');
 r:=public.save_timetable_document(s,y,2,doc);
 perform pg_temp.ok(r->>'ok'='false','stale timetable editor blocked');
 perform pg_temp.actor('third');
 r:=public.save_timetable_document(s,y,3,doc);
 perform pg_temp.ok(r->>'ok'='true','third timetable editor with current version');
 perform pg_temp.actor('teacher');
 p:=(public.publish_timetable_from(s,y,4,'2027-10-14')->>'id')::uuid;
 perform pg_temp.ok(p is not null,'ordinary timetable manager publishes');
 perform pg_temp.actor('teacher');
 perform pg_temp.ok((public.curriculum_design_acquire(pg_temp.id('curriculum'),false)->>'acquired')::boolean,'first curriculum lease');
 perform pg_temp.actor('other');
 perform pg_temp.ok(not (public.curriculum_design_acquire(pg_temp.id('curriculum'),false)->>'acquired')::boolean,'second curriculum lease blocked while first active');
 perform pg_temp.actor('third');
 perform pg_temp.ok(not (public.curriculum_design_acquire(pg_temp.id('curriculum'),false)->>'acquired')::boolean,'third curriculum lease blocked while first active');
end $three$;
-- Canonical shared work does not interpret the generic plans grant as peer-edit authority.
select pg_temp.actor('third');
do $work$
declare s uuid:=pg_temp.id('school'); y uuid:=pg_temp.id('year');
begin
 begin
  perform public.write_shared_work(s,y,gen_random_uuid(),'{"op":"edit","id":"team-teacher","version":1,"items":[{"id":"team-teacher","date":"2027-10-11","department":"교무지원부","kind":"업무","text":"다른 담당자가 수정","resources":[]}]}');
  raise exception 'FAIL peer edit permitted by plans grant alone';
 exception when insufficient_privilege then null; end;
 perform public.write_shared_work(s,y,gen_random_uuid(),'{"op":"edit","id":"team-third","version":1,"items":[{"id":"team-third","date":"2027-10-11","department":"교무지원부","kind":"업무","text":"본인 업무 수정","resources":[]}]}');
 perform pg_temp.ok(jsonb_array_length(public.shared_work_year(s,y)->'entries')=4,'peer denial and own edit preserve list');
end $work$;
-- Roster and staffing are distinct. Each manager can create a separate staffing scenario.
do $staffing$
declare k text; s uuid:=pg_temp.id('school'); y uuid:=pg_temp.id('year'); payload jsonb; i int:=0;
begin
 foreach k in array array['teacher','other','third'] loop
  perform pg_temp.actor(k);
  insert into public.staffing_scenarios(workspace_id,academic_year_id,name,created_by,document)
  values(s,y,'교원수급 검토안 '||k,auth.uid(),'{"scenario":{"name":"가상 편성안","classCounts":{},"weekly":{},"staffCounts":{},"targetHours":{}},"reports":[],"sourceVersions":{}}');
  select to_jsonb(a)||'{"reduction_hours":2}'::jsonb into payload from public.staff_appointments a where id=pg_temp.id('staff');
  begin
   perform public.save_staff_appointment(s,y,pg_temp.id('staff'),1,payload);
   raise exception 'FAIL ordinary staffing manager changes canonical roster';
  exception when raise_exception then if sqlerrm not like '교원 명부 변경 권한%' then raise; end if; end;
 end loop;
 perform pg_temp.ok((select count(*)=3 from public.staffing_scenarios where academic_year_id=y),'three separate staffing scenarios stored');
 perform pg_temp.ok((select reduction_hours=0 and version=1 from public.staff_appointments where id=pg_temp.id('staff')),'roster unchanged');
end $staffing$;
-- Existing staged curriculum permission fix: one editor at a time, but any of three can save in turn.
do $curriculum$
declare k text; p uuid:=pg_temp.id('curriculum'); i int:=0; result jsonb; doc jsonb;
begin
 foreach k in array array['teacher','other','third'] loop
  perform pg_temp.actor(k);
  perform pg_temp.ok((public.curriculum_design_acquire(p,false)->>'acquired')::boolean,'curriculum lease '||k);
  select document into doc from public.curriculum_design_documents where plan_id=p;
  result:=public.curriculum_design_save(p,3+i,2+i,jsonb_set(doc,'{cells,0,manual}',to_jsonb(3+i)));
  perform pg_temp.ok((result->>'documentVersion')::int=3+i,'curriculum save '||k);
  perform public.curriculum_design_release(p);
  i:=i+1;
 end loop;
 perform pg_temp.ok((select hours=73 from public.curriculum_hours where plan_id=p and grade=2 and semester=1 and subject_id=pg_temp.id('subject')),'all three successive curriculum changes saved');
end $curriculum$;
select pg_temp.actor('admin');
select public.save_planning_permission(pg_temp.id('school'),pg_temp.id('other'),d,false,1) from unnest(array['curriculum','calendar','plans','timetable','assessment','staffing']) d;
select pg_temp.actor('other');
select pg_temp.ok(not private.can_plan(pg_temp.id('school'),'calendar') and not private.can_plan(pg_temp.id('school'),'assessment'),'one member grants revoked');
do $revoked$ begin
 begin
  perform pg_temp.day('2027-10-19','회수 후 수정');
  raise exception 'FAIL revoked calendar editor';
 exception when insufficient_privilege then null; end;
 begin
  perform public.save_school_assessment_policy(pg_temp.id('school'),pg_temp.id('year'),3,pg_temp.policy('회수 후 수정'));
  raise exception 'FAIL revoked assessment editor';
 exception when insufficient_privilege then null; end;
end $revoked$;
select pg_temp.actor('third');
select pg_temp.ok(private.can_plan(pg_temp.id('school'),'calendar') and private.can_plan(pg_temp.id('school'),'assessment'),'remaining member grants preserved');
select pg_temp.ok((pg_temp.day('2027-10-20','남은 담당자 수정')->>'ok')::boolean,'remaining calendar manager writes');
select pg_temp.ok(public.save_school_assessment_policy(pg_temp.id('school'),pg_temp.id('year'),3,pg_temp.policy('남은 담당자 방침'))=4,'remaining assessment manager writes');
reset role;
rollback;
select 'PASS three managers with staged curriculum fix and staffing boundary' result;
