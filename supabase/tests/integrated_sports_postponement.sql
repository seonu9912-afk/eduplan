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
insert into ta values('school',public.create_school('가상 해솔중학교 '||left(gen_random_uuid()::text,8),'부산','중학교'));
insert into ta values('year',public.save_academic_year(pg_temp.id('school'),2027,0,'[{"start_date":"2027-03-02","end_date":"2027-07-20"},{"start_date":"2027-08-23","end_date":"2028-02-29"}]',array[6,6,6]));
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
-- 35 appointments (including the two registered account holders); 18 classes.
reset role;
with people as (insert into public.school_teachers(id,workspace_id) select gen_random_uuid(),pg_temp.id('school') from generate_series(1,33) returning id)
insert into public.staff_appointments(workspace_id,academic_year_id,teacher_id,display_name,subject_ids,primary_subject_id,employment,status,target_hours,reduction_hours)
select pg_temp.id('school'),pg_temp.id('year'),id,'가상 교원 '||row_number() over(),array[pg_temp.id('subject')],pg_temp.id('subject'),'정규','재직',18,0 from people;
set local role authenticated;
select pg_temp.ok((select count(*)=35 from public.staff_appointments where academic_year_id=pg_temp.id('year')),'35 teachers');
select pg_temp.ok((select count(*)=18 from public.classes where academic_year_id=pg_temp.id('year')),'18 classes');
select public.save_planning_permission(pg_temp.id('school'),pg_temp.id('admin'),'staffing',true,0);
select public.save_planning_permission(pg_temp.id('school'),pg_temp.id(k),d,true,0) from unnest(array['teacher','other']) k cross join unnest(array['calendar','timetable','assessment','curriculum','plans','staffing']) d;
insert into ta values('sports',gen_random_uuid()),('club',gen_random_uuid());
create function pg_temp.actor(k text) returns text language sql as $$select set_config('request.jwt.claim.sub',pg_temp.id(k)::text,true)$$;
create function pg_temp.base() returns jsonb language sql as $$select jsonb_build_object('vacations','[]'::jsonb,'days','{}'::jsonb,'holidays','{}'::jsonb,'business','[]'::jsonb,'allocations','[]'::jsonb,'departments',jsonb_build_array('교무실'),'weather','{"nx":60,"ny":127,"landCode":"11B00000","tempCode":"11B10101"}'::jsonb,'timetable',(select jsonb_agg(jsonb_build_object('grade',g,'weekday',w,'start',1,'end',case when w=1 then 7 else 6 end)) from generate_series(1,3) g cross join generate_series(1,5) w),'recurring',(select jsonb_agg(jsonb_build_object('id','club-'||g,'name','동아리','grade',g,'semester',2,'weekday',1,'start',5,'end',7,'area','동아리','exclude','[]'::jsonb)) from generate_series(1,3) g))$$;
create function pg_temp.ev(k text,d text,title text,area text,p1 int,p2 int,v int default 0,prior jsonb default '[]') returns jsonb language sql as $$select jsonb_build_object('kind','event','id',pg_temp.id(k),'version',v,'beforeAllocations',prior,'allocations',jsonb_build_array(jsonb_build_object('id',k||'-slots','eventId',pg_temp.id(k),'date',d,'title',title,'department','교무실','start',p1,'end',p2,'areas',jsonb_build_object('1',area,'2',area,'3',area))),'value',jsonb_build_object('title',title,'start_date',d,'end_date',d,'event_type','school','target_grades',jsonb_build_array(1,2,3),'target_class_ids','[]'::jsonb,'department','교무실','description','','activity_area','없음'))$$;
create function pg_temp.cal(items jsonb) returns jsonb language sql as $$select public.save_calendar_changes(pg_temp.id('school'),pg_temp.id('year'),items,pg_temp.base())$$;
select pg_temp.actor('teacher');
select pg_temp.ok((pg_temp.cal(jsonb_build_array(pg_temp.ev('sports','2027-10-15','체육대회','자율',1,6)))->>'ok')::boolean,'initial sports day');
insert into ta values('pubcal',(public.publish_school_plan(pg_temp.id('school'),pg_temp.id('year'),'calendar',1,'2027-08-23','2학기 최초 공개')));
select pg_temp.actor('admin');
with p as (insert into public.curriculum_plans(workspace_id,cohort_year) values(pg_temp.id('school'),2026) returning id) insert into ta select 'curriculum',id from p;
select public.curriculum_design_acquire(pg_temp.id('curriculum'),false);
select public.curriculum_design_save(pg_temp.id('curriculum'),1,0,jsonb_build_object('format','eduplan-curriculum-v2','cohortYear',2026,'weeks','{"2027":{"count":16,"status":"confirmed"}}'::jsonb,'cells',jsonb_build_array(jsonb_build_object('subjectId',pg_temp.id('subject'),'grade',2,'semester',2,'weekly',4,'manual',0,'adjustments','[]'::jsonb)),'choiceSets','[]'::jsonb));
select public.publish_curriculum_from(pg_temp.id('curriculum'),2,1,'2027-08-23','2학기 최초 편성');
select pg_temp.actor('teacher');
insert into ta values('course',public.save_teaching_course(pg_temp.id('school'),null,0,pg_temp.settings('staff',2),null));
select pg_temp.ok((select count(*)=6 from public.teaching_course_classes where course_id=pg_temp.id('course')),'grade-common six classes');
create temp table plan_before as select jsonb_set(document,'{evaluations,0,items}',jsonb_build_array(jsonb_build_object('id',pg_temp.id('item'),'type','수행평가','name','국어 발표','element','근거 분석','standard_ids',jsonb_build_array(pg_temp.id('std')),'method','발표','period','10월','start','2027-10-18','end','2027-10-18','count',1,'ratio',100,'points',100,'rubric','[]'::jsonb,'notes',''))) doc from public.teaching_plans where course_id=pg_temp.id('course');
grant all on plan_before to authenticated;
select pg_temp.ok(public.save_teaching_plan(pg_temp.id('course'),1,(select doc from plan_before),false)=2,'assessment scheduled Monday');
-- One actual registered lesson per class, with distinct assigned staff. This is not a complete timetable.
do $tt$
declare s uuid:=pg_temp.id('school'); y uuid:=pg_temp.id('year'); doc jsonb; cls jsonb; teachers jsonb; weekly jsonb; r jsonb;
begin
 select jsonb_agg(jsonb_build_object('id',id,'grade',grade,'label',grade||'-'||class_number) order by grade,class_number) into cls from public.classes where academic_year_id=y;
 select jsonb_agg(jsonb_build_object('id',id,'label',display_name)) into teachers from public.staff_appointments where academic_year_id=y;
 select jsonb_agg(jsonb_build_object('id','lesson-'||c.n,'scope','class','scopeId',c.id,'weekday',1,'period',1,'subjectId',pg_temp.id('subject'),'teacherId',a.id,'room','')) into weekly from (select id,row_number() over(order by grade,class_number) n from public.classes where academic_year_id=y)c join (select id,row_number() over(order by id) n from public.staff_appointments where academic_year_id=y)a using(n);
 doc:=jsonb_build_object('year',2027,'status','draft','calendarVersion',1,'classes',cls,'subjects',jsonb_build_array(jsonb_build_object('id',pg_temp.id('subject'),'label','국어','kind','subject')),'teachers',teachers,'groups','[]'::jsonb,'rooms','[]'::jsonb,'weekly',weekly,'dayRules','[]'::jsonb,'overrides','[]'::jsonb,'timetableConfig','{"lessons":[],"unavailable":[],"periods":{"1":7},"bell":[{"type":"lesson","period":1,"label":"1교시","start":"09:00","end":"09:45"}]}'::jsonb);
 r:=public.save_timetable_document(s,y,0,doc);
 perform pg_temp.ok(r->>'ok'='true','base timetable stored');
 insert into ta values('pubtt',(public.publish_timetable_from(s,y,1,'2027-08-23')->>'id')::uuid);
end $tt$;
create temp table old_state as select public.planning_source_stamp(pg_temp.id('school'),pg_temp.id('year')) stamp,(select payload from public.school_plan_publications where id=pg_temp.id('pubcal')) calendar,(select document from public.timetable_publications where id=pg_temp.id('pubtt')) timetable,(select document from public.teaching_plans where course_id=pg_temp.id('course')) teaching,(select pg_temp.ev('sports','2027-10-18','체육대회','자율',1,6,e.version,(select jsonb_agg(a) from public.annual_academic_plans p cross join lateral jsonb_array_elements(p.document->'allocations') a where a->>'eventId'=e.id::text)) from public.events e where id=pg_temp.id('sports')) move;
grant select on old_state to authenticated;
select pg_temp.actor('other');
select pg_temp.ok((pg_temp.cal(jsonb_build_array((select move from old_state)))->>'ok')::boolean,'sports moved by second manager');
select pg_temp.actor('teacher');
select pg_temp.ok(not (pg_temp.cal(jsonb_build_array((select move from old_state)))->>'ok')::boolean,'first manager stale event rejected');
select pg_temp.ok((select not exists(select 1 from jsonb_array_elements(document->'allocations') a where a->>'date'='2027-10-15') from public.annual_academic_plans where academic_year_id=pg_temp.id('year')),'no Friday leftover allocation');
do $stale$ begin
 begin
  perform public.save_timetable_operation_days(pg_temp.id('school'),pg_temp.id('year'),pg_temp.id('pubtt'),(select stamp from old_state),'[{"date":"2027-10-18","overrides":[]}]');
  raise exception 'FAIL stale timetable accepted';
 exception when raise_exception then if sqlerrm not like '학교 운영 자료가 변경%' then raise; end if; end;
 begin
  perform public.publish_school_plan(pg_temp.id('school'),pg_temp.id('year'),'calendar',1,'2027-10-15','이전 검토본');
  raise exception 'FAIL stale publication';
 exception when serialization_failure then null; end;
end $stale$;
select pg_temp.ok((pg_temp.cal(jsonb_build_array(pg_temp.ev('club','2027-10-20','동아리 보충','동아리',5,6)))->>'ok')::boolean,'club makeup event');
select pg_temp.actor('other');
select public.publish_school_plan(pg_temp.id('school'),pg_temp.id('year'),'calendar',3,'2027-10-15','체육대회 연기 및 동아리 보충');
select pg_temp.ok((select payload=(select calendar from old_state) from public.school_plan_publications where id=pg_temp.id('pubcal')),'original calendar immutable');
select pg_temp.ok((select document=(select timetable from old_state) from public.timetable_publications where id=pg_temp.id('pubtt')),'original timetable immutable');
select pg_temp.actor('teacher');
select pg_temp.ok((select document=(select teaching from old_state) from public.teaching_plans where course_id=pg_temp.id('course')),'assessment dates not automatically overwritten');
select pg_temp.ok(public.refresh_teaching_reference(pg_temp.id('course'),2)=3,'reference refresh');
select pg_temp.ok((select document#>>'{evaluations,0,items,0,start}'='2027-10-18' from public.teaching_plans where course_id=pg_temp.id('course')),'original assessment still Monday');
select pg_temp.ok(public.save_teaching_plan(pg_temp.id('course'),3,(select jsonb_set(jsonb_set(document,'{evaluations,0,items,0,start}','"2027-10-20"'),'{evaluations,0,items,0,end}','"2027-10-20"') from public.teaching_plans where course_id=pg_temp.id('course')),false)=4,'teacher explicitly reschedules assessment');
select pg_temp.actor('other');
do $eval$ begin
 begin
  perform public.save_teaching_plan(pg_temp.id('course'),3,(select teaching from old_state),false);
  raise exception 'FAIL stale assessment save';
 exception when raise_exception then if sqlerrm not like '계획이 변경되었거나 보관되었습니다.%' then raise; end if; end;
end $eval$;
-- Rain continues: both moved sports day and its dependent makeup are explicitly cancelled.
select pg_temp.actor('other');
do $cancel$
declare s uuid:=pg_temp.id('school'); y uuid:=pg_temp.id('year'); items jsonb; prior_pub jsonb; pid uuid;
begin
 select id,payload into pid,prior_pub from public.school_plan_publications where academic_year_id=y and domain='calendar' and source_version=3;
 select jsonb_agg(jsonb_build_object('kind','event','id',e.id,'version',e.version,'beforeAllocations',(select jsonb_agg(a) from public.annual_academic_plans p cross join lateral jsonb_array_elements(p.document->'allocations') a where a->>'eventId'=e.id::text),'allocations','[]'::jsonb,'value',null)) into items from public.events e where e.id in(pg_temp.id('sports'),pg_temp.id('club'));
 perform pg_temp.ok((pg_temp.cal(items)->>'ok')::boolean,'sports and compensating club cancelled together');
 perform pg_temp.ok((select jsonb_array_length(document->'allocations')=0 and jsonb_array_length(document->'recurring')=3 from public.annual_academic_plans where academic_year_id=y),'original recurring clubs remain, makeup gone');
 perform pg_temp.ok((select count(*)=0 from public.events where id in(pg_temp.id('sports'),pg_temp.id('club'))),'both events removed');
 perform public.publish_school_plan(s,y,'calendar',4,'2027-10-18','체육대회 취소');
 perform pg_temp.ok((select payload=prior_pub from public.school_plan_publications where id=pid),'postponement publication retained');
end $cancel$;
reset role;
select pg_temp.ok((select document#>>'{evaluations,0,items,0,start}'='2027-10-20' from public.teaching_plans where course_id=pg_temp.id('course')),'new assessment retained');
rollback;
select 'PASS sports postponement multi-manager integration' result;