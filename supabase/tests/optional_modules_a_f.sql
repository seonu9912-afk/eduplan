-- Isolated optional-module fixtures; all rolled back.
begin;
create temp table opt(k text primary key,v uuid);
grant all on opt to authenticated;
create function pg_temp.id(k text) returns uuid language sql as $$select v from opt where opt.k=$1$$;
create function pg_temp.ok(v boolean,label text) returns void language plpgsql as $$begin if v is distinct from true then raise exception 'FAIL: %',label; end if; end$$;
insert into opt values('admin',gen_random_uuid()),('teacher',gen_random_uuid());
insert into auth.users(id,aud,role,email,email_confirmed_at,raw_user_meta_data) select v,'authenticated','authenticated',v||'@example.invalid',now(),'{}' from opt;
set local role authenticated;
select set_config('request.jwt.claim.sub',pg_temp.id('admin')::text,true);
do $$declare k text; s uuid; y uuid; d text; begin
 foreach k in array array['A','B','C','D','E','F'] loop
  s:=public.create_school('선택형 검증 '||k||' '||left(gen_random_uuid()::text,8),'부산','중학교');
  y:=public.save_academic_year(s,2027,0,'[{"start_date":"2027-03-02","end_date":"2027-07-20"},{"start_date":"2027-08-23","end_date":"2028-02-29"}]',array[2,2,2]);
  insert into opt values(k,s),(k||'y',y);
  foreach d in array (case k when 'A' then array['curriculum','calendar','plans','timetable','assessment','staffing'] when 'B' then array['calendar','plans'] when 'C' then array['assessment'] when 'D' then array['curriculum','staffing'] when 'E' then array['timetable'] else array[]::text[] end) loop
   perform public.save_planning_permission(s,pg_temp.id('admin'),d,true,0);
  end loop;
 end loop;
end$$;
-- B and F: shared work works without timetable/curriculum and even without calendar.
do $$declare k text; s uuid; y uuid; begin
 foreach k in array array['A','B','F'] loop
  s:=pg_temp.id(k);y:=pg_temp.id(k||'y');
  perform public.write_shared_work(s,y,gen_random_uuid(),'{"op":"create","items":[{"id":"meeting","date":"2027-03-03","department":"교무지원부","kind":"업무","text":"업무회의","resources":[]}]}');
  perform pg_temp.ok(jsonb_array_length(public.shared_work_year(s,y)->'entries')=1,k||' shared work');
 end loop;
end$$;
select public.save_calendar_changes(pg_temp.id('B'),pg_temp.id('By'),'[{"kind":"day","date":"2027-03-15","before":null,"value":{"type":"discretionary","name":"재량휴업","enabled":true,"weekday":1}}]','{"vacations":[],"days":{},"holidays":{},"recurring":[],"allocations":[],"business":[],"timetable":[],"departments":["교무실"],"weather":{"nx":60,"ny":127,"landCode":"11B00000","tempCode":"11B10101"}}');
select pg_temp.ok((select count(*)=1 from public.annual_academic_plans where academic_year_id=pg_temp.id('By')),'B calendar saved');
select pg_temp.ok(jsonb_array_length(public.shared_work_year(pg_temp.id('B'),pg_temp.id('By'))->'entries')=1,'B calendar does not overwrite work');
select public.save_calendar_changes(pg_temp.id('A'),pg_temp.id('Ay'),'[{"kind":"day","date":"2027-03-15","before":null,"value":{"type":"discretionary","name":"재량휴업","enabled":true,"weekday":1}}]','{"vacations":[],"days":{},"holidays":{},"recurring":[],"allocations":[],"business":[],"timetable":[],"departments":["교무실"],"weather":{"nx":60,"ny":127,"landCode":"11B00000","tempCode":"11B10101"}}');
-- C: independent manual plan with no curriculum, annual calendar or timetable.
insert into opt values('Ccourse',public.save_teaching_course(pg_temp.id('C'),null,0,jsonb_build_object('workspace_id',pg_temp.id('C'),'academic_year_id',pg_temp.id('Cy'),'grade',2,'semester',1,'subject_id',null,'subject_name','국어','teacher_name','가상 교사','link_reason','독립 수업 검증','visibility','private','manual_hours',68,'class_ids','[]'::jsonb),null));
select pg_temp.ok(public.save_teaching_plan(pg_temp.id('Ccourse'),1,(select jsonb_set(document,'{units}',jsonb_build_array(jsonb_build_object('id',gen_random_uuid(),'period','3월 2주','start','2027-03-08','end','2027-03-12','title','독립 수업','content','직접 작성','standard_ids','[]'::jsonb,'lessons',4,'method','토의','alignment','','note',''))) from public.teaching_plans where course_id=pg_temp.id('Ccourse')),false)=2,'C manual lesson saved');
-- Assessment-only school can save an assessment draft independently, too.
select pg_temp.ok(public.save_teaching_plan(pg_temp.id('Ccourse'),2,(select jsonb_set(document,'{evaluations,0,items}',jsonb_build_array(jsonb_build_object('id',gen_random_uuid(),'type','수행평가','name','독립 수행평가','element','근거 분석','standard_ids','[]'::jsonb,'method','발표','period','3월','start','','end','','count',1,'ratio',100,'points',100,'rubric','[]'::jsonb,'notes',''))) from public.teaching_plans where course_id=pg_temp.id('Ccourse')),false)=3,'C assessment draft saved');
-- D: curriculum without either calendar or timetable.
insert into opt values('Dplan',public.create_curriculum_draft(pg_temp.id('D'),2027,'[{"name":"국어","values":[68,64,68,64,68,64]}]','hours','독립 교육과정 검증'));
select pg_temp.ok((select sum(hours)=396 from public.curriculum_hours where plan_id=pg_temp.id('Dplan')),'D curriculum saved');
insert into opt values('Aplan',public.create_curriculum_draft(pg_temp.id('A'),2027,'[{"name":"국어","values":[68,64,68,64,68,64]}]','hours','전체 기능 검증'));
insert into public.staffing_scenarios(workspace_id,academic_year_id,name,created_by,document)
select pg_temp.id(k),pg_temp.id(k||'y'),'가상 교원수급',pg_temp.id('admin'),'{"scenario":{"name":"가상 편성안","classCounts":{},"weekly":{},"staffCounts":{},"targetHours":{}},"reports":[],"sourceVersions":{}}'::jsonb from unnest(array['A','D']) k;
select pg_temp.ok((select count(*)=1 from public.staffing_scenarios where academic_year_id=pg_temp.id('Dy')),'D staffing scenario storage without calendar or timetable');
insert into opt values('Acourse',public.save_teaching_course(pg_temp.id('A'),null,0,jsonb_build_object('workspace_id',pg_temp.id('A'),'academic_year_id',pg_temp.id('Ay'),'grade',2,'semester',1,'subject_id',null,'subject_name','국어','teacher_name','가상 교사','link_reason','전체 기능 검증','visibility','private','manual_hours',68,'class_ids','[]'::jsonb),null));
-- E: common subject registry needs curriculum permission for initial setup, not a curriculum plan.
select public.save_planning_permission(pg_temp.id('E'),pg_temp.id('admin'),'curriculum',true,0);
reset role;
insert into opt values('Eg',gen_random_uuid()),('Es',gen_random_uuid()),('Ep',gen_random_uuid()),('Et',gen_random_uuid());
insert into public.subject_groups(id,workspace_id,name) values(pg_temp.id('Eg'),pg_temp.id('E'),'국어');
insert into public.subjects(id,workspace_id,group_id,name) values(pg_temp.id('Es'),pg_temp.id('E'),pg_temp.id('Eg'),'국어');
insert into public.school_teachers(id,workspace_id) values(pg_temp.id('Ep'),pg_temp.id('E'));
insert into public.staff_appointments(id,workspace_id,academic_year_id,teacher_id,display_name,subject_ids,primary_subject_id,employment,status,target_hours,reduction_hours) values(pg_temp.id('Et'),pg_temp.id('E'),pg_temp.id('Ey'),pg_temp.id('Ep'),'가상 교사',array[pg_temp.id('Es')],pg_temp.id('Es'),'정규','재직',18,0);
set local role authenticated;
select public.save_planning_permission(pg_temp.id('E'),pg_temp.id('admin'),'curriculum',false,1);
select pg_temp.ok(not private.can_plan(pg_temp.id('E'),'curriculum'),'E curriculum grant withdrawn before timetable operations');
do $$declare cls uuid; doc jsonb; saved jsonb; pub jsonb; begin
 select id into cls from public.classes where academic_year_id=pg_temp.id('Ey') and grade=1 and class_number=1;
 doc:=jsonb_build_object('year',2027,'status','draft','calendarVersion',0,'classes',jsonb_build_array(jsonb_build_object('id',cls,'grade',1,'label','1-1')),'subjects',jsonb_build_array(jsonb_build_object('id',pg_temp.id('Es'),'label','국어','kind','subject')),'teachers',jsonb_build_array(jsonb_build_object('id',pg_temp.id('Et'),'label','가상 교사')),'groups','[]'::jsonb,'rooms','[]'::jsonb,'weekly',jsonb_build_array(jsonb_build_object('id','lesson1','scope','class','scopeId',cls,'weekday',1,'period',1,'subjectId',pg_temp.id('Es'),'teacherId',pg_temp.id('Et'),'room','')),'dayRules','[]'::jsonb,'overrides','[]'::jsonb,'timetableConfig','{"lessons":[],"unavailable":[],"periods":{"1":1},"bell":[{"type":"lesson","period":1,"label":"1교시","start":"09:00","end":"09:45"}]}'::jsonb);
 saved:=public.save_timetable_document(pg_temp.id('E'),pg_temp.id('Ey'),0,doc);
 perform pg_temp.ok(saved->>'ok'='true','E timetable saved');
 pub:=public.publish_timetable_from(pg_temp.id('E'),pg_temp.id('Ey'),1,'2027-03-02');
 perform pg_temp.ok(pub->>'id' is not null,'E basic timetable published');
 perform pg_temp.ok(jsonb_array_length(public.effective_timetables(pg_temp.id('E'),pg_temp.id('Ey')))=1,'E effective timetable read');
end$$;
-- A uses the same minimum timetable prerequisites, with an existing curriculum and calendar.
reset role;
insert into opt values('As',gen_random_uuid()),('Ag',gen_random_uuid()),('Ap',gen_random_uuid()),('At',gen_random_uuid());
insert into public.subject_groups(id,workspace_id,name) values(pg_temp.id('Ag'),pg_temp.id('A'),'가상 시간표 교과군');
insert into public.subjects(id,workspace_id,group_id,name) values(pg_temp.id('As'),pg_temp.id('A'),pg_temp.id('Ag'),'가상 시간표 과목');
insert into public.school_teachers(id,workspace_id) values(pg_temp.id('Ap'),pg_temp.id('A'));
insert into public.staff_appointments(id,workspace_id,academic_year_id,teacher_id,display_name,subject_ids,primary_subject_id,employment,status,target_hours,reduction_hours) values(pg_temp.id('At'),pg_temp.id('A'),pg_temp.id('Ay'),pg_temp.id('Ap'),'가상 교사',array[pg_temp.id('As')],pg_temp.id('As'),'정규','재직',18,0);
set local role authenticated;
do $$declare cls uuid; doc jsonb; saved jsonb; begin
 select id into cls from public.classes where academic_year_id=pg_temp.id('Ay') and grade=1 and class_number=1;
 doc:=jsonb_build_object('year',2027,'status','draft','calendarVersion',(select version from public.annual_academic_plans where academic_year_id=pg_temp.id('Ay')),'classes',jsonb_build_array(jsonb_build_object('id',cls,'grade',1,'label','1-1')),'subjects',jsonb_build_array(jsonb_build_object('id',pg_temp.id('As'),'label','가상 시간표 과목','kind','subject')),'teachers',jsonb_build_array(jsonb_build_object('id',pg_temp.id('At'),'label','가상 교사')),'groups','[]'::jsonb,'rooms','[]'::jsonb,'weekly',jsonb_build_array(jsonb_build_object('id','lesson1','scope','class','scopeId',cls,'weekday',1,'period',1,'subjectId',pg_temp.id('As'),'teacherId',pg_temp.id('At'),'room','')),'dayRules','[]'::jsonb,'overrides','[]'::jsonb,'timetableConfig','{"lessons":[],"unavailable":[],"periods":{"1":1},"bell":[{"type":"lesson","period":1,"label":"1교시","start":"09:00","end":"09:45"}]}'::jsonb);
 saved:=public.save_timetable_document(pg_temp.id('A'),pg_temp.id('Ay'),0,doc);
 perform pg_temp.ok(saved->>'ok'='true','A timetable saved');
 perform pg_temp.ok(jsonb_array_length(public.shared_work_year(pg_temp.id('A'),pg_temp.id('Ay'))->'entries')=1,'A work retained after other module writes');
end$$;
reset role;
-- Confirm absence of unused source records using privileged fixture inspection, not RLS-hidden rows.
select pg_temp.ok(not exists(select 1 from public.annual_academic_plans where academic_year_id in(pg_temp.id('Cy'),pg_temp.id('Dy'),pg_temp.id('Ey'),pg_temp.id('Fy'))),'no hidden calendar dependency');
select pg_temp.ok(not exists(select 1 from public.curriculum_plans where workspace_id in(pg_temp.id('B'),pg_temp.id('C'),pg_temp.id('E'),pg_temp.id('F'))),'no hidden curriculum dependency');
select pg_temp.ok(not exists(select 1 from public.timetable_documents where academic_year_id in(pg_temp.id('By'),pg_temp.id('Cy'),pg_temp.id('Dy'),pg_temp.id('Fy'))),'no hidden timetable dependency');
rollback;
select 'PASS optional modules A-F; rolled back' as result;
