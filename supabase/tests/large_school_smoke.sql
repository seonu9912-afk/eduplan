begin;
create temp table scale(k text primary key,v uuid);
grant all on scale to authenticated;
create function pg_temp.id(k text) returns uuid language sql as $$select v from scale where scale.k=$1$$;
create function pg_temp.ok(v boolean,label text) returns void language plpgsql as $$begin if v is distinct from true then raise exception 'FAIL: %',label; end if; end$$;
insert into scale values('admin',gen_random_uuid());
insert into auth.users(id,aud,role,email,email_confirmed_at,raw_user_meta_data) select v,'authenticated','authenticated',v||'@example.invalid',now(),'{}' from scale;
set local role authenticated;
select set_config('request.jwt.claim.sub',pg_temp.id('admin')::text,true);
insert into scale values('school',public.create_school('가상 대규모 학교 '||left(gen_random_uuid()::text,8),'부산','고등학교'));
insert into scale values('year',public.save_academic_year(pg_temp.id('school'),2027,0,'[{"start_date":"2027-03-02","end_date":"2027-07-20"},{"start_date":"2027-08-23","end_date":"2028-02-29"}]',array[12,12,12]));
select public.save_planning_permission(pg_temp.id('school'),pg_temp.id('admin'),'curriculum',true,0);
select public.save_planning_permission(pg_temp.id('school'),pg_temp.id('admin'),'timetable',true,0);
reset role;
insert into scale values('group',gen_random_uuid());
insert into public.subject_groups(id,workspace_id,name) values(pg_temp.id('group'),pg_temp.id('school'),'가상 교과군');
insert into public.subjects(workspace_id,group_id,name) select pg_temp.id('school'),pg_temp.id('group'),'가상과목 '||i from generate_series(1,18)i;
insert into public.school_teachers(id,workspace_id) select gen_random_uuid(),pg_temp.id('school') from generate_series(1,80);
insert into public.staff_appointments(workspace_id,academic_year_id,teacher_id,display_name,subject_ids,primary_subject_id,employment,status,target_hours,reduction_hours)
select pg_temp.id('school'),pg_temp.id('year'),t.id,'가상교사 '||row_number() over(order by t.id),array[s.id],s.id,'정규','재직',18,0
from public.school_teachers t cross join lateral(select id from public.subjects where workspace_id=pg_temp.id('school') order by id limit 1)s where t.workspace_id=pg_temp.id('school');
set local role authenticated;
select pg_temp.ok((select count(*)=36 from public.classes where academic_year_id=pg_temp.id('year')),'36 classes');
select pg_temp.ok(jsonb_array_length(public.staff_directory(pg_temp.id('school'),pg_temp.id('year')))=80,'80 teachers');
do $$declare doc jsonb; saved jsonb; pub jsonb; begin
 select jsonb_build_object('year',2027,'status','draft','calendarVersion',0,
 'classes',(select jsonb_agg(jsonb_build_object('id',id,'grade',grade,'label',grade||'-'||class_number)) from public.classes where academic_year_id=pg_temp.id('year')),
 'subjects',(select jsonb_agg(jsonb_build_object('id',id,'label',name,'kind','subject')) from public.subjects where workspace_id=pg_temp.id('school')),
 'teachers',(select jsonb_agg(jsonb_build_object('id',id,'label',display_name)) from public.staff_appointments where academic_year_id=pg_temp.id('year')),
 'groups','[]'::jsonb,'rooms','[]'::jsonb,
 'weekly',(with cls as (select id,row_number() over(order by grade,class_number)::int n from public.classes where academic_year_id=pg_temp.id('year')),teachers as (select id,primary_subject_id,row_number() over(order by id)::int n from public.staff_appointments where academic_year_id=pg_temp.id('year')) select jsonb_agg(jsonb_build_object('id',c.n||'-'||d||'-'||p,'scope','class','scopeId',c.id,'weekday',d,'period',p,'subjectId',t.primary_subject_id,'teacherId',t.id,'room','')) from cls c cross join generate_series(1,5)d cross join generate_series(1,7)p join teachers t on t.n=((c.n-1+(d-1)*7+p-1)%80)+1),
 'dayRules','[]'::jsonb,'overrides','[]'::jsonb,'timetableConfig',jsonb_build_object('lessons','[]'::jsonb,'unavailable','[]'::jsonb,'periods','{"1":7,"2":7,"3":7,"4":7,"5":7}'::jsonb,'bell',(select jsonb_agg(jsonb_build_object('type','lesson','period',p,'label',p||'교시','start',to_char(time '09:00'+(p-1)*interval '50 minutes','HH24:MI'),'end',to_char(time '09:45'+(p-1)*interval '50 minutes','HH24:MI'))) from generate_series(1,7)p))) into doc;
 saved:=public.save_timetable_document(pg_temp.id('school'),pg_temp.id('year'),0,doc);
 perform pg_temp.ok(saved->>'ok'='true','large weekly timetable saved');
 perform pg_temp.ok(jsonb_array_length(public.read_timetable_document(pg_temp.id('school'),pg_temp.id('year'))->'document'->'weekly')=1260,'1260 weekly rows read');
 pub:=public.publish_timetable_from(pg_temp.id('school'),pg_temp.id('year'),1,'2027-03-02');
 perform pg_temp.ok(pub->>'id' is not null,'large weekly timetable published');
end$$;
reset role;
rollback;
select 'PASS 36 classes, 80 teachers, 1260 weekly entries' result;