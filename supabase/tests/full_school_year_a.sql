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
select set_config('request.jwt.claim.sub',pg_temp.id('admin')::text,true);
select public.save_planning_permission(pg_temp.id('school'),pg_temp.id('admin'),'timetable',true,0);
select public.save_planning_permission(pg_temp.id('school'),pg_temp.id('admin'),'plans',true,0);
with p as (insert into public.curriculum_plans(workspace_id,cohort_year) values(pg_temp.id('school'),2026) returning id) insert into ta select 'curriculum',id from p;
create temp table integrated_curriculum as select jsonb_build_object('format','eduplan-curriculum-v2','cohortYear',2026,'weeks','{"2026":{"count":17,"status":"confirmed"},"2027":{"count":17,"status":"confirmed"},"2028":{"count":17,"status":"confirmed"}}'::jsonb,'cells',jsonb_build_array(jsonb_build_object('subjectId',pg_temp.id('subject'),'grade',2,'semester',1,'weekly',4,'manual',0,'adjustments','[]'::jsonb)),'choiceSets','[]'::jsonb) doc;
update integrated_curriculum set doc=jsonb_set(doc,'{cells}',(doc->'cells')||jsonb_build_array(jsonb_set(doc#>'{cells,0}','{semester}','2')));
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

-- June: publish the first-semester course. Retain every earlier publication.
select pg_temp.ok(public.publish_teaching_from(pg_temp.id('course'),5,(select jsonb_set(jsonb_set(document,'{lesson_status}','"확정"'),'{evaluations,0,status}','"확정"') from public.teaching_plans where course_id=pg_temp.id('course')),'2027-06-01','1학기 확정')=6,'first semester publication');
select set_config('request.jwt.claim.sub',pg_temp.id('admin')::text,true);
select public.save_planning_permission(pg_temp.id('school'),pg_temp.id('other'),'calendar',true,0);
select public.save_planning_permission(pg_temp.id('school'),pg_temp.id('other'),'timetable',true,0);
select public.save_planning_permission(pg_temp.id('school'),pg_temp.id('other'),'assessment',true,0);
select public.save_planning_permission(pg_temp.id('school'),pg_temp.id('teacher'),'calendar',true,0);
select public.save_planning_permission(pg_temp.id('school'),pg_temp.id('teacher'),'plans',true,0);
select public.save_planning_permission(pg_temp.id('school'),pg_temp.id('admin'),'staffing',true,0);
create temp table year_start_teaching as select to_jsonb(v) doc from public.teaching_plan_versions v where course_id=pg_temp.id('course') and version=6;
grant select on year_start_teaching to authenticated;
create temp table year_start_tt as select id,document from public.timetable_publications where academic_year_id=pg_temp.id('year');
grant select on year_start_tt to authenticated;
-- July: leave, temporary teacher, effective timetable and teaching handover.
reset role;
insert into ta values('sub_account',gen_random_uuid()),('sub_person',gen_random_uuid());
insert into auth.users(id,aud,role,email,email_confirmed_at,raw_user_meta_data) values(pg_temp.id('sub_account'),'authenticated','authenticated',pg_temp.id('sub_account')||'@example.invalid',now(),'{}');
insert into public.workspace_members(workspace_id,user_id,role) values(pg_temp.id('school'),pg_temp.id('sub_account'),'viewer');
insert into public.school_teachers(id,workspace_id) values(pg_temp.id('sub_person'),pg_temp.id('school'));
set local role authenticated;
select public.save_staff_appointment(pg_temp.id('school'),pg_temp.id('year'),pg_temp.id('staff'),1,(select to_jsonb(a)||'{"status":"휴직"}'::jsonb from public.staff_appointments a where id=pg_temp.id('staff')));
insert into ta select 'sub_staff',(public.save_staff_appointment(pg_temp.id('school'),pg_temp.id('year'),null,0,(select to_jsonb(a) from public.staff_appointments a where id=pg_temp.id('staff'))||jsonb_build_object('teacher_id',pg_temp.id('sub_person'),'user_id',pg_temp.id('sub_account'),'display_name','가상 기간제교사','employment','기간제','status','재직','is_department_head',false))->>'id')::uuid;
select public.save_planning_permission(pg_temp.id('school'),pg_temp.id('teacher'),'calendar',false,1);
select public.save_teaching_course(pg_temp.id('school'),pg_temp.id('course'),6,pg_temp.settings('sub_staff'),null);
select set_config('request.jwt.claim.sub',pg_temp.id('sub_account')::text,true);
select pg_temp.ok(public.save_teaching_plan(pg_temp.id('course'),7,(select jsonb_set(document,'{units,0,note}','"7월 인계 기록"') from public.teaching_plans where course_id=pg_temp.id('course')),false)=8,'substitute preserves and edits existing plan');
select pg_temp.ok(public.publish_teaching_from(pg_temp.id('course'),8,(select jsonb_set(jsonb_set(document,'{lesson_status}','"확정"'),'{evaluations,0,status}','"확정"') from public.teaching_plans where course_id=pg_temp.id('course')),'2027-07-05','기간제 인계 공개')=9,'substitute publication');
select set_config('request.jwt.claim.sub',pg_temp.id('other')::text,true);
do $tt$
declare s uuid:=pg_temp.id('school'); y uuid:=pg_temp.id('year'); doc jsonb; result jsonb;
begin
 doc:=public.read_timetable_document(s,y)->'document';
 doc:=jsonb_set(doc,'{teachers}',(doc->'teachers')||jsonb_build_array(jsonb_build_object('id',pg_temp.id('sub_staff'),'label','가상 기간제교사')));
 doc:=jsonb_set(doc,'{weekly,0,teacherId}',to_jsonb(pg_temp.id('sub_staff')::text));
 result:=public.save_timetable_document(s,y,2,doc);
 perform pg_temp.ok(result->>'ok'='true','July recurring substitute timetable saved');
 insert into ta values('july_tt',(public.publish_timetable_from(s,y,3,'2027-07-05')->>'id')::uuid);
end $tt$;
-- August: return; no grant is restored automatically. Second semester has its own plan.
select set_config('request.jwt.claim.sub',pg_temp.id('admin')::text,true);
select public.save_staff_appointment(pg_temp.id('school'),pg_temp.id('year'),pg_temp.id('staff'),2,(select to_jsonb(a)||'{"status":"재직"}'::jsonb from public.staff_appointments a where id=pg_temp.id('staff')));
select public.save_staff_appointment(pg_temp.id('school'),pg_temp.id('year'),pg_temp.id('sub_staff'),1,(select to_jsonb(a)||'{"status":"전출"}'::jsonb from public.staff_appointments a where id=pg_temp.id('sub_staff')));
select public.save_teaching_course(pg_temp.id('school'),pg_temp.id('course'),9,pg_temp.settings(),null);
select public.save_teaching_course(pg_temp.id('school'),pg_temp.id('course2'),1,pg_temp.settings('staff',2),null);
select public.manage_member(pg_temp.id('school'),pg_temp.id('sub_account'),null);
select set_config('request.jwt.claim.sub',pg_temp.id('teacher')::text,true);
select pg_temp.ok(not private.can_plan(pg_temp.id('school'),'calendar'),'return does not restore revoked calendar duty');
select pg_temp.ok((select document#>>'{units,0,note}'='7월 인계 기록' from public.teaching_plans where course_id=pg_temp.id('course')),'July note retained');
select pg_temp.ok((select to_jsonb(v)=(select doc from year_start_teaching) from public.teaching_plan_versions v where course_id=pg_temp.id('course') and version=6),'June confirmed revision immutable');
select pg_temp.ok((select expected_hours=68 from public.teaching_courses where id=pg_temp.id('course2')),'second semester hours linked');
insert into ta values('item2',gen_random_uuid()),('unit2',gen_random_uuid()),('sports',gen_random_uuid());
create temp table fall_doc as select jsonb_set(jsonb_set(document,'{evaluations,0,items}',jsonb_build_array(jsonb_build_object('id',pg_temp.id('item2'),'type','수행평가','name','2학기 토론','element','근거 분석','standard_ids',jsonb_build_array(pg_temp.id('std')),'method','발표','period','10월','start','2027-10-18','end','2027-10-18','count',1,'ratio',100,'points',100,'rubric','[]'::jsonb,'notes',''))),'{units}',jsonb_build_array(jsonb_build_object('id',pg_temp.id('unit2'),'period','10월','start','2027-10-18','end','2027-10-22','title','토론과 설득','content','2학기 원문','standard_ids',jsonb_build_array(pg_temp.id('std')),'lessons',4,'method','토의','alignment','','note','','assessment_links',jsonb_build_array(jsonb_build_object('assessment_id',pg_temp.id('item2'),'phase','실시','stage_id',null))))) doc from public.teaching_plans where course_id=pg_temp.id('course2');
select pg_temp.ok(public.save_teaching_plan(pg_temp.id('course2'),2,(select doc from fall_doc),false)=3,'second semester authored separately');
select set_config('request.jwt.claim.sub',pg_temp.id('other')::text,true);
do $tt$
declare s uuid:=pg_temp.id('school'); y uuid:=pg_temp.id('year'); doc jsonb; result jsonb;
begin
 doc:=public.read_timetable_document(s,y)->'document';
 doc:=jsonb_set(doc,'{weekly,0,teacherId}',to_jsonb(pg_temp.id('staff')::text));
 result:=public.save_timetable_document(s,y,3,doc);
 perform pg_temp.ok(result->>'ok'='true','August return timetable stored');
 insert into ta values('fall_tt',(public.publish_timetable_from(s,y,4,'2027-08-23')->>'id')::uuid);
 perform pg_temp.ok((select count(*)=4 from public.timetable_publications where academic_year_id=y),'four date-effective timetable snapshots');
 perform pg_temp.ok(not exists(select 1 from year_start_tt b join public.timetable_publications a on a.id=b.id where a.document is distinct from b.document),'March/May timetable snapshots immutable');
 perform pg_temp.ok(public.effective_timetables(s,y)->2#>>'{document,weekly,0,teacherId}'=pg_temp.id('sub_staff')::text and public.effective_timetables(s,y)->3#>>'{document,weekly,0,teacherId}'=pg_temp.id('staff')::text,'July and August teacher assignments distinct');
end $tt$;
create function pg_temp.ev(k text,d text,title text,area text,p1 int,p2 int,v int default 0,prior jsonb default '[]') returns jsonb language sql as $$select jsonb_build_object('kind','event','id',pg_temp.id(k),'version',v,'beforeAllocations',prior,'allocations',jsonb_build_array(jsonb_build_object('id',k||'-slots','eventId',pg_temp.id(k),'date',d,'title',title,'department','교무실','start',p1,'end',p2,'areas',jsonb_build_object('1',area,'2',area,'3',area))),'value',jsonb_build_object('title',title,'start_date',d,'end_date',d,'event_type','school','target_grades',jsonb_build_array(1,2,3),'target_class_ids','[]'::jsonb,'department','교무실','description','','activity_area','없음'))$$;

-- September/October: sports day is postponed by another calendar manager.
select pg_temp.ok((public.save_calendar_changes(pg_temp.id('school'),pg_temp.id('year'),jsonb_build_array(pg_temp.ev('sports','2027-10-15','체육대회','자율',1,2)),(select document from public.annual_academic_plans where academic_year_id=pg_temp.id('year')))->>'ok')::boolean,'sports event recorded');
insert into ta values('fall_cal',public.publish_school_plan(pg_temp.id('school'),pg_temp.id('year'),'calendar',3,'2027-08-23','2학기 학사일정'));
create temp table fall_cal_before as select payload from public.school_plan_publications where id=pg_temp.id('fall_cal');
grant select on fall_cal_before to authenticated;
select set_config('request.jwt.claim.sub',pg_temp.id('admin')::text,true);
select pg_temp.ok((public.save_calendar_changes(pg_temp.id('school'),pg_temp.id('year'),jsonb_build_array(pg_temp.ev('sports','2027-10-18','체육대회','자율',1,2,(select version from public.events where id=pg_temp.id('sports')),(select jsonb_agg(a) from public.annual_academic_plans p cross join lateral jsonb_array_elements(p.document->'allocations') a where p.academic_year_id=pg_temp.id('year') and a->>'eventId'=pg_temp.id('sports')::text))),(select document from public.annual_academic_plans where academic_year_id=pg_temp.id('year')))->>'ok')::boolean,'sports moved to Monday');
select public.publish_school_plan(pg_temp.id('school'),pg_temp.id('year'),'calendar',4,'2027-10-15','체육대회 연기');
select pg_temp.ok((select payload=(select payload from fall_cal_before) from public.school_plan_publications where id=pg_temp.id('fall_cal')),'August calendar snapshot unchanged');
select set_config('request.jwt.claim.sub',pg_temp.id('teacher')::text,true);
select pg_temp.ok((select document=(select doc from fall_doc) from public.teaching_plans where course_id=pg_temp.id('course2')),'event move did not silently move assessment');
select pg_temp.ok(public.save_teaching_plan(pg_temp.id('course2'),3,(select jsonb_set(jsonb_set(document,'{evaluations,0,items,0,start}','"2027-10-20"'),'{evaluations,0,items,0,end}','"2027-10-20"') from public.teaching_plans where course_id=pg_temp.id('course2')),false)=4,'teacher rescheduled assessment');
-- December: second-semester publication; February: end-of-year shared work.
select pg_temp.ok(public.publish_teaching_from(pg_temp.id('course2'),4,(select jsonb_set(jsonb_set(document,'{lesson_status}','"확정"'),'{evaluations,0,status}','"확정"') from public.teaching_plans where course_id=pg_temp.id('course2')),'2027-12-20','2학기 최종 공개')=5,'second semester final publication');
select set_config('request.jwt.claim.sub',pg_temp.id('admin')::text,true);
select public.write_shared_work(pg_temp.id('school'),pg_temp.id('year'),gen_random_uuid(),'{"op":"create","items":[{"id":"closing","date":"2028-02-21","department":"교무지원부","kind":"업무","text":"학년말 교육과정 평가회","resources":[]}]}');
select pg_temp.ok(jsonb_array_length(public.shared_work_year(pg_temp.id('school'),pg_temp.id('year'))->'entries')=2,'May and February work preserved');
create temp table closed_year as select (select jsonb_agg(to_jsonb(p) order by p.course_id) from public.teaching_plans p where academic_year_id=pg_temp.id('year')) teaching,(select jsonb_agg(to_jsonb(p) order by p.id) from public.school_plan_publications p where academic_year_id=pg_temp.id('year')) calendar,(select jsonb_agg(to_jsonb(p) order by p.id) from public.timetable_publications p where academic_year_id=pg_temp.id('year')) timetable,(select document from public.annual_academic_plans where academic_year_id=pg_temp.id('year')) annual,public.shared_work_year(pg_temp.id('school'),pg_temp.id('year'))->'entries' work;
-- Next academic year: preserve the old school and record new class identities.
insert into ta values('year2',public.save_academic_year(pg_temp.id('school'),2028,0,'[{"start_date":"2028-03-02","end_date":"2028-07-20"},{"start_date":"2028-08-21","end_date":"2029-02-28"}]',array[3,2,2]));
select pg_temp.ok((select count(*)=6 from public.classes where academic_year_id=pg_temp.id('year')) and (select count(*)=7 from public.classes where academic_year_id=pg_temp.id('year2')),'old and new class counts independent');
select public.save_staff_appointment(pg_temp.id('school'),pg_temp.id('year2'),null,0,(select to_jsonb(a)||'{"status":"배치 예정","homeroom_class_id":null,"is_department_head":false,"duties":"","reduction_hours":0}'::jsonb from public.staff_appointments a where id=pg_temp.id('staff')));
select pg_temp.ok((select count(*)=1 from public.staff_appointments where academic_year_id=pg_temp.id('year2') and teacher_id=pg_temp.id('person')),'continuing teacher identity preserved in new appointment');
select public.save_calendar_changes(pg_temp.id('school'),pg_temp.id('year2'),'[{"kind":"day","date":"2028-03-02","before":null,"value":{"type":"instructional","name":"개학","enabled":true,"weekday":4}}]','{"vacations":[],"days":{},"holidays":{},"recurring":[],"allocations":[],"business":[],"timetable":[],"departments":["교무실"],"weather":{"nx":60,"ny":127,"landCode":"11B00000","tempCode":"11B10101"}}');
-- Start the new year's source documents, not just the year shell.
create temp table old_curriculum_snapshots as select id,document from public.curriculum_design_snapshots where plan_id=pg_temp.id('curriculum');
select public.curriculum_design_acquire(pg_temp.id('curriculum'),false);
select public.curriculum_design_save(pg_temp.id('curriculum'),3,2,jsonb_set((select doc from integrated_curriculum),'{cells}',jsonb_build_array(jsonb_set((select doc#>'{cells,0}' from integrated_curriculum),'{manual}','2'),(select doc#>'{cells,1}' from integrated_curriculum),jsonb_set(jsonb_set((select doc#>'{cells,0}' from integrated_curriculum),'{grade}','3'),'{manual}','-2'))));
select public.publish_curriculum_from(pg_temp.id('curriculum'),4,3,'2028-03-01','2028학년도 3학년 편성');
select pg_temp.ok(not exists(select 1 from old_curriculum_snapshots b join public.curriculum_design_snapshots a on a.id=b.id where a.document is distinct from b.document),'previous cohort publications remain immutable');
select public.publish_school_plan(pg_temp.id('school'),pg_temp.id('year2'),'calendar',1,'2028-03-01','2028학년도 최초 공개');
insert into ta select 'new_staff',id from public.staff_appointments where academic_year_id=pg_temp.id('year2') and teacher_id=pg_temp.id('person');
select public.save_staff_appointment(pg_temp.id('school'),pg_temp.id('year2'),pg_temp.id('new_staff'),1,(select to_jsonb(a)||'{"status":"재직"}'::jsonb from public.staff_appointments a where id=pg_temp.id('new_staff')));
select set_config('request.jwt.claim.sub',pg_temp.id('teacher')::text,true);
insert into ta values('new_course',public.save_teaching_course(pg_temp.id('school'),null,0,pg_temp.settings('new_staff',1)||jsonb_build_object('academic_year_id',pg_temp.id('year2'),'grade',3),null));
select pg_temp.ok((select expected_hours=66 from public.teaching_courses where id=pg_temp.id('new_course')),'next year grade 3 curriculum reference is 66');
select pg_temp.ok((select count(*)=2 from public.teaching_course_classes where course_id=pg_temp.id('new_course')),'new grade common plan attaches new classes');
select set_config('request.jwt.claim.sub',pg_temp.id('admin')::text,true);
do $new_tt$
declare s uuid:=pg_temp.id('school'); y uuid:=pg_temp.id('year2'); doc jsonb; cls uuid; r jsonb;
begin
 select id into cls from public.classes where academic_year_id=y and grade=3 and class_number=1;
 doc:=jsonb_build_object('year',2028,'status','draft','calendarVersion',1,'classes',jsonb_build_array(jsonb_build_object('id',cls,'grade',3,'label','3-1')),'subjects',jsonb_build_array(jsonb_build_object('id',pg_temp.id('subject'),'label','국어','kind','subject')),'teachers',jsonb_build_array(jsonb_build_object('id',pg_temp.id('new_staff'),'label','가상 국어교사')),'groups','[]'::jsonb,'rooms','[]'::jsonb,'weekly',jsonb_build_array(jsonb_build_object('id','next-lesson','scope','class','scopeId',cls,'weekday',1,'period',1,'subjectId',pg_temp.id('subject'),'teacherId',pg_temp.id('new_staff'),'room','')),'dayRules','[]'::jsonb,'overrides','[]'::jsonb,'timetableConfig','{"lessons":[],"unavailable":[],"periods":{"1":1},"bell":[{"type":"lesson","period":1,"label":"1교시","start":"09:00","end":"09:45"}]}'::jsonb);
 r:=public.save_timetable_document(s,y,0,doc);
 perform pg_temp.ok(r->>'ok'='true','new year timetable saved');
 perform pg_temp.ok((public.publish_timetable_from(s,y,1,'2028-03-02')->>'id') is not null,'new year timetable published');
 perform pg_temp.ok(jsonb_array_length(public.effective_timetables(s,y))=1,'next-year timetable has only its own release');
end $new_tt$;
select pg_temp.ok((select document=(select annual from closed_year) from public.annual_academic_plans where academic_year_id=pg_temp.id('year')),'old annual calendar unchanged');
select pg_temp.ok((select jsonb_agg(to_jsonb(p) order by p.course_id)=(select teaching from closed_year) from public.teaching_plans p where academic_year_id=pg_temp.id('year')),'old teaching plans unchanged');
select pg_temp.ok((select jsonb_agg(to_jsonb(p) order by p.id)=(select calendar from closed_year) from public.school_plan_publications p where academic_year_id=pg_temp.id('year')),'old calendar publications unchanged');
select pg_temp.ok((select jsonb_agg(to_jsonb(p) order by p.id)=(select timetable from closed_year) from public.timetable_publications p where academic_year_id=pg_temp.id('year')),'old timetable publications unchanged');
select pg_temp.ok(public.shared_work_year(pg_temp.id('school'),pg_temp.id('year'))->'entries'=(select work from closed_year),'old shared work unchanged');
select pg_temp.ok(jsonb_array_length(public.shared_work_year(pg_temp.id('school'),pg_temp.id('year2'))->'entries')=0,'new shared work does not duplicate old entries');
reset role;
rollback;
select 'PASS full school year March to February and next year' result;