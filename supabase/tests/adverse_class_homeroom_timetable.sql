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
-- Preserve class-linked timetable and homeroom records on reduction.
do $reduce$
declare s uuid:=pg_temp.id('E'); y uuid:=pg_temp.id('Ey'); cls uuid; payload jsonb; terms jsonb:='[{"start_date":"2027-03-02","end_date":"2027-07-20"},{"start_date":"2027-08-23","end_date":"2028-02-29"}]'; baseline jsonb;
begin
 select document into baseline from public.timetable_publications where academic_year_id=y;
 begin
  perform public.save_academic_year(s,2027,1,terms,array[0,2,2]);
  set constraints all immediate;
  raise exception 'FAIL timetable class removed';
 exception when foreign_key_violation then null; end;
 perform pg_temp.ok((select count(*)=6 from public.classes where academic_year_id=y),'timetable reduction rollback');
 select id into cls from public.classes where academic_year_id=y and grade=2 and class_number=2;
 select to_jsonb(a)||jsonb_build_object('homeroom_class_id',cls) into payload from public.staff_appointments a where id=pg_temp.id('Et');
 perform public.save_staff_appointment(s,y,pg_temp.id('Et'),1,payload);
 begin
  perform public.save_academic_year(s,2027,1,terms,array[2,1,2]);
  set constraints all immediate;
  raise exception 'FAIL homeroom class removed';
 exception when foreign_key_violation then null; end;
 perform pg_temp.ok((select homeroom_class_id=cls from public.staff_appointments where id=pg_temp.id('Et')),'homeroom preserved');
 perform pg_temp.ok((select version=1 from public.academic_years where id=y),'year version preserved');
 perform pg_temp.ok((select document=baseline from public.timetable_publications where academic_year_id=y),'publication unchanged');
 -- An unused grade 3 class can be removed and re-added without reusing the old identity.
 select id into cls from public.classes where academic_year_id=y and grade=3 and class_number=2;
 perform public.save_academic_year(s,2027,1,terms,array[2,2,1]);
 perform pg_temp.ok(not exists(select 1 from public.classes where id=cls),'unused class removed');
 perform public.save_academic_year(s,2027,2,terms,array[2,2,2]);
 perform pg_temp.ok((select id<>cls from public.classes where academic_year_id=y and grade=3 and class_number=2),'readded class gets distinct ID');
end $reduce$;
rollback;
select 'PASS linked timetable and homeroom reduction checks' result;