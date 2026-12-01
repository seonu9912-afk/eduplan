-- Actual roster-linked recurring timetable; all fixtures rolled back.
begin;
create temp table opt(k text primary key,v uuid);
grant all on opt to authenticated;
create function pg_temp.id(k text) returns uuid language sql as $$select v from opt where opt.k=$1$$;
create function pg_temp.ok(v boolean,label text) returns void language plpgsql as $$begin if v is distinct from true then raise exception 'FAIL: %',label; end if; end$$;
insert into opt values('admin',gen_random_uuid());
insert into auth.users(id,aud,role,email,email_confirmed_at,raw_user_meta_data) select v,'authenticated','authenticated',v||'@example.invalid',now(),'{}' from opt;
set local role authenticated;
select set_config('request.jwt.claim.sub',pg_temp.id('admin')::text,true);
insert into opt values('E',public.create_school('가상 휴복직 시간표 '||left(gen_random_uuid()::text,8),'부산','중학교'));
insert into opt values('Ey',public.save_academic_year(pg_temp.id('E'),2027,0,'[{"start_date":"2027-03-02","end_date":"2027-07-20"},{"start_date":"2027-08-23","end_date":"2028-02-29"}]',array[2,2,2]));
select public.save_planning_permission(pg_temp.id('E'),pg_temp.id('admin'),'timetable',true,0);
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
-- Leave and replace at an explicit effective date.
do $leave$
declare s uuid:=pg_temp.id('E'); y uuid:=pg_temp.id('Ey'); old_doc jsonb; old_stamp text; old_id uuid; payload jsonb; result jsonb; sub uuid; doc jsonb; published jsonb; current_version int;
begin
 select id,document into old_id,old_doc from public.timetable_publications where academic_year_id=y;
 old_stamp:=public.planning_source_stamp(s,y);
 select to_jsonb(a)||'{"status":"휴직"}'::jsonb into payload from public.staff_appointments a where id=pg_temp.id('Et');
 perform public.save_staff_appointment(s,y,pg_temp.id('Et'),1,payload);
 perform pg_temp.ok(old_stamp is distinct from public.planning_source_stamp(s,y),'staff change invalidates existing planning stamp');
 perform pg_temp.ok((select document=old_doc from public.timetable_publications where id=old_id),'original snapshot preserved after leave');
 begin
  perform public.publish_timetable_from(s,y,1,'2027-05-03');
  raise exception 'FAIL inactive staff publication accepted';
 exception when raise_exception then if sqlerrm not like '비재직 교원%' then raise; end if; end;
 result:=public.save_staff_appointment(s,y,null,0,(payload-'teacher_id'-'id'-'version')||'{"display_name":"기간제 대체교사","employment":"기간제","status":"재직"}'::jsonb);
 sub:=(result->>'id')::uuid;
 insert into opt values('sub',sub);
 doc:=public.read_timetable_document(s,y)->'document';
 doc:=jsonb_set(doc,'{teachers}',(doc->'teachers')||jsonb_build_array(jsonb_build_object('id',sub,'label','기간제 대체교사')));
 doc:=jsonb_set(doc,'{weekly,0,teacherId}',to_jsonb(sub::text));
 result:=public.save_timetable_document(s,y,1,doc);
 perform pg_temp.ok(result->>'ok'='true','substitute timetable saved');
 published:=public.publish_timetable_from(s,y,2,'2027-05-03');
 perform pg_temp.ok(published->>'id' is not null,'substitute timetable published');
 perform pg_temp.ok((select document=old_doc from public.timetable_publications where id=old_id),'old snapshot still unchanged');
 perform pg_temp.ok(public.effective_timetables(s,y)->0#>>'{document,weekly,0,teacherId}'=pg_temp.id('Et')::text and public.effective_timetables(s,y)->1#>>'{document,weekly,0,teacherId}'=sub::text,'separate effective teacher assignments');
 -- Reinstatement explicitly restores the teacher in a third publication.
 select to_jsonb(a)||'{"status":"재직"}'::jsonb into payload from public.staff_appointments a where id=pg_temp.id('Et');
 perform public.save_staff_appointment(s,y,pg_temp.id('Et'),2,payload);
 select to_jsonb(a)||'{"status":"전출"}'::jsonb into payload from public.staff_appointments a where id=sub;
 perform public.save_staff_appointment(s,y,sub,1,payload);
 doc:=public.read_timetable_document(s,y)->'document';
 doc:=jsonb_set(doc,'{weekly,0,teacherId}',to_jsonb(pg_temp.id('Et')::text));
 result:=public.save_timetable_document(s,y,2,doc);
 perform pg_temp.ok(result->>'ok'='true','returning teacher timetable saved');
 published:=public.publish_timetable_from(s,y,3,'2027-09-01');
 perform pg_temp.ok(published->>'id' is not null,'returning teacher publication');
 perform pg_temp.ok(jsonb_array_length(public.effective_timetables(s,y))=3,'three effective versions retained');
 perform pg_temp.ok(public.effective_timetables(s,y)->1#>>'{document,weekly,0,teacherId}'=sub::text and public.effective_timetables(s,y)->2#>>'{document,weekly,0,teacherId}'=pg_temp.id('Et')::text,'replacement past and restored future remain distinct');
end $leave$;
rollback;
select 'PASS real roster-linked timetable leave and return' result;