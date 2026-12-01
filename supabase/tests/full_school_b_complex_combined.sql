-- Full-year B: realistic-scale, synthetic 18-class timetable. Acceptance only.
begin;
create temp table tb(k text primary key,v uuid);
grant all on tb to authenticated;
create function pg_temp.id(k text) returns uuid language sql as $$select v from tb where tb.k=$1$$;
create function pg_temp.ok(v boolean,label text) returns void language plpgsql as $$begin if v is distinct from true then raise exception 'FAIL: %',label; end if; end$$;
create function pg_temp.actor(n int) returns text language sql as $$select set_config('request.jwt.claim.sub',pg_temp.id('u'||n)::text,true)$$;
create temp table spec(k text primary key,name text,grp text,kind text,g1 int,g2 int,g3 int);
insert into spec values
('kor','국어','국어','subject',5,4,4),
('soc','사회','사회(역사 포함)/도덕','subject',3,1,2),
('hist','역사','사회(역사 포함)/도덕','subject',0,3,2),
('eth','도덕','사회(역사 포함)/도덕','subject',2,1,1),
('math','수학','수학','subject',4,4,3),
('sci','과학','과학/기술·가정/정보','subject',3,4,4),
('tech','기술·가정','과학/기술·가정/정보','subject',2,2,3),
('info','정보','과학/기술·가정/정보','subject',1,1,0),
('pe','체육','체육','subject',3,3,2),
('music','음악','예술(음악/미술)','subject',2,1,1),
('art','미술','예술(음악/미술)','subject',1,1,2),
('eng','영어','영어','subject',3,3,4),
('choice','한문','선택','subject',1,2,2),
('self','자율·자치','창의적 체험활동','creative_self',1,1,1),
('club','동아리','창의적 체험활동','creative_club',1,1,1),
('career','진로활동','창의적 체험활동','creative_career',1,1,1);
create temp table staff_spec(n int primary key,k text references spec(k),special boolean);
insert into staff_spec values (1,'kor',false),(2,'kor',false),(3,'kor',false),(4,'kor',false),(5,'soc',false),(6,'soc',false),(7,'hist',false),(8,'hist',false),(9,'eth',false),(10,'eth',false),(11,'math',false),(12,'math',false),(13,'math',false),(14,'math',false),(15,'sci',true),(16,'sci',true),(17,'sci',true),(18,'tech',true),(19,'tech',true),(20,'info',true),(21,'pe',false),(22,'pe',false),(23,'pe',false),(24,'music',true),(25,'music',true),(26,'art',true),(27,'art',true),(28,'eng',false),(29,'eng',false),(30,'eng',false),(31,'choice',false),(32,'choice',false),(33,'self',false),(34,'club',false),(35,'career',false);
-- Deterministic bipartite matching fixture: 33 periods, 18 classes, 35 teachers.
create temp table slots(c int,p int,t int,primary key(c,p),unique(p,t));
insert into slots values
(13,1,2),
(1,1,3),
(2,1,5),
(15,1,8),
(14,1,10),
(16,1,12),
(5,1,13),
(3,1,15),
(4,1,17),
(18,1,18),
(17,1,19),
(6,1,21),
(8,1,23),
(7,1,26),
(10,1,29),
(9,1,30),
(11,1,34),
(12,1,35),
(9,2,1),
(10,2,2),
(11,2,5),
(12,2,7),
(1,2,9),
(13,2,11),
(2,2,12),
(14,2,15),
(15,2,16),
(3,2,17),
(16,2,19),
(4,2,21),
(6,2,23),
(17,2,26),
(5,2,28),
(8,2,30),
(18,2,34),
(7,2,35),
(18,3,1),
(7,3,2),
(8,3,4),
(9,3,7),
(10,3,8),
(1,3,10),
(11,3,13),
(12,3,15),
(13,3,17),
(14,3,19),
(2,3,20),
(3,3,21),
(4,3,24),
(15,3,27),
(6,3,30),
(17,3,31),
(16,3,34),
(5,3,35),
(5,4,1),
(15,4,2),
(4,4,4),
(6,4,6),
(18,4,8),
(7,4,11),
(8,4,12),
(9,4,14),
(10,4,16),
(11,4,18),
(12,4,21),
(1,4,23),
(14,4,26),
(2,4,27),
(3,4,29),
(13,4,30),
(16,4,32),
(17,4,35),
(3,5,1),
(15,5,3),
(16,5,5),
(17,5,7),
(4,5,9),
(5,5,10),
(7,5,13),
(6,5,14),
(18,5,17),
(8,5,18),
(9,5,20),
(10,5,22),
(11,5,26),
(12,5,28),
(1,5,30),
(2,5,32),
(14,5,33),
(13,5,35),
(12,6,1),
(1,6,4),
(13,6,5),
(14,6,8),
(2,6,9),
(15,6,11),
(4,6,12),
(16,6,14),
(3,6,16),
(6,6,18),
(7,6,21),
(18,6,22),
(17,6,23),
(5,6,26),
(9,6,28),
(8,6,31),
(10,6,33),
(11,6,35),
(17,7,1),
(9,7,2),
(12,7,6),
(11,7,7),
(13,7,9),
(14,7,12),
(3,7,14),
(2,7,15),
(1,7,17),
(4,7,18),
(5,7,21),
(15,7,22),
(6,7,24),
(18,7,27),
(8,7,29),
(7,7,30),
(16,7,33),
(10,7,35),
(17,8,2),
(7,8,3),
(8,8,6),
(9,8,7),
(10,8,8),
(16,8,10),
(11,8,14),
(1,8,15),
(12,8,16),
(13,8,18),
(2,8,21),
(3,8,22),
(4,8,25),
(15,8,28),
(5,8,29),
(18,8,31),
(6,8,32),
(14,8,35),
(16,9,1),
(5,9,2),
(6,9,4),
(18,9,6),
(7,9,8),
(17,9,11),
(8,9,13),
(9,9,15),
(10,9,17),
(11,9,19),
(12,9,20),
(1,9,22),
(13,9,24),
(3,9,28),
(14,9,29),
(15,9,30),
(2,9,33),
(4,9,35),
(3,10,2),
(4,10,3),
(15,10,4),
(14,10,6),
(5,10,9),
(18,10,12),
(16,10,13),
(6,10,15),
(7,10,16),
(8,10,17),
(9,10,19),
(17,10,21),
(10,10,25),
(11,10,28),
(12,10,29),
(1,10,31),
(13,10,33),
(2,10,35),
(1,11,1),
(12,11,2),
(2,11,6),
(14,11,7),
(4,11,10),
(13,11,12),
(15,11,13),
(5,11,15),
(17,11,16),
(6,11,17),
(18,11,19),
(16,11,21),
(8,11,25),
(7,11,28),
(10,11,30),
(9,11,31),
(11,11,33),
(3,11,35),
(5,12,1),
(10,12,3),
(6,12,5),
(11,12,7),
(12,12,10),
(1,12,11),
(14,12,14),
(13,12,15),
(2,12,17),
(16,12,18),
(4,12,19),
(15,12,23),
(17,12,24),
(18,12,26),
(7,12,29),
(3,12,30),
(8,12,33),
(9,12,35),
(4,13,1),
(18,13,2),
(7,13,5),
(10,13,7),
(9,13,8),
(8,13,11),
(12,13,14),
(11,13,15),
(13,13,16),
(1,13,19),
(14,13,21),
(3,13,23),
(16,13,26),
(17,13,28),
(2,13,29),
(5,13,31),
(6,13,33),
(15,13,35),
(4,14,2),
(6,14,3),
(3,14,4),
(5,14,6),
(18,14,10),
(17,14,12),
(7,14,14),
(9,14,16),
(11,14,17),
(8,14,19),
(10,14,20),
(12,14,23),
(2,14,25),
(1,14,26),
(13,14,28),
(14,14,30),
(15,14,33),
(16,14,35),
(14,15,1),
(3,15,3),
(15,15,5),
(16,15,6),
(2,15,10),
(6,15,12),
(17,15,13),
(18,15,15),
(8,15,16),
(5,15,18),
(7,15,19),
(4,15,22),
(9,15,23),
(12,15,27),
(11,15,29),
(10,15,31),
(13,15,32),
(1,15,35),
(1,16,2),
(12,16,3),
(14,16,5),
(2,16,6),
(13,16,8),
(3,16,11),
(4,16,13),
(15,16,15),
(16,16,16),
(6,16,19),
(5,16,20),
(7,16,22),
(18,16,23),
(17,16,27),
(9,16,29),
(11,16,31),
(10,16,32),
(8,16,35),
(10,17,1),
(9,17,3),
(11,17,4),
(8,17,7),
(12,17,8),
(2,17,11),
(1,17,13),
(14,17,16),
(15,17,17),
(16,17,19),
(13,17,21),
(4,17,23),
(6,17,25),
(3,17,26),
(5,17,30),
(7,17,32),
(17,17,33),
(18,17,35),
(15,18,1),
(8,18,3),
(9,18,4),
(7,18,7),
(10,18,10),
(11,18,11),
(18,18,14),
(1,18,16),
(12,18,17),
(13,18,18),
(14,18,19),
(2,18,22),
(16,18,25),
(4,18,27),
(17,18,29),
(3,18,31),
(5,18,33),
(6,18,35),
(2,19,1),
(16,19,3),
(5,19,4),
(18,19,7),
(6,19,9),
(9,19,11),
(8,19,14),
(10,19,15),
(17,19,16),
(7,19,18),
(11,19,21),
(12,19,22),
(1,19,25),
(13,19,26),
(14,19,28),
(15,19,32),
(4,19,33),
(3,19,34),
(14,20,2),
(3,20,3),
(4,20,4),
(15,20,6),
(17,20,9),
(6,20,11),
(5,20,14),
(7,20,15),
(8,20,16),
(9,20,18),
(18,20,19),
(10,20,23),
(11,20,24),
(16,20,27),
(12,20,30),
(13,20,31),
(1,20,33),
(2,20,34),
(11,21,1),
(13,21,4),
(1,21,5),
(10,21,6),
(15,21,9),
(3,21,12),
(2,21,13),
(4,21,15),
(5,21,17),
(17,21,18),
(7,21,20),
(16,21,22),
(14,21,25),
(6,21,27),
(8,21,28),
(18,21,30),
(9,21,33),
(12,21,34),
(8,22,1),
(10,22,4),
(9,22,5),
(6,22,6),
(11,22,9),
(12,22,11),
(13,22,13),
(2,22,16),
(14,22,17),
(3,22,18),
(1,22,21),
(5,22,23),
(18,22,25),
(4,22,28),
(16,22,29),
(17,22,30),
(7,22,33),
(15,22,34),
(6,23,1),
(5,23,3),
(3,23,5),
(15,23,7),
(8,23,8),
(10,23,11),
(9,23,12),
(11,23,16),
(12,23,17),
(2,23,18),
(1,23,20),
(13,23,22),
(14,23,23),
(16,23,28),
(17,23,29),
(4,23,30),
(18,23,33),
(7,23,34),
(1,24,1),
(18,24,3),
(16,24,4),
(7,24,7),
(8,24,10),
(5,24,11),
(6,24,13),
(10,24,15),
(17,24,17),
(2,24,19),
(9,24,21),
(11,24,22),
(12,24,25),
(13,24,27),
(14,24,29),
(15,24,30),
(3,24,33),
(4,24,34),
(13,25,1),
(2,25,4),
(4,25,5),
(16,25,7),
(3,25,9),
(5,25,12),
(15,25,14),
(8,25,15),
(7,25,17),
(17,25,18),
(6,25,20),
(10,25,21),
(9,25,24),
(18,25,28),
(1,25,29),
(11,25,30),
(12,25,33),
(14,25,34),
(11,26,2),
(12,26,4),
(1,26,5),
(13,26,6),
(3,26,10),
(14,26,11),
(2,26,14),
(17,26,15),
(16,26,17),
(15,26,18),
(4,26,20),
(6,26,22),
(5,26,24),
(10,26,28),
(18,26,29),
(7,26,31),
(8,26,32),
(9,26,34),
(8,27,2),
(7,27,4),
(18,27,5),
(11,27,8),
(9,27,9),
(12,27,12),
(10,27,13),
(13,27,15),
(15,27,17),
(1,27,18),
(3,27,20),
(5,27,22),
(2,27,24),
(16,27,28),
(6,27,29),
(14,27,31),
(4,27,32),
(17,27,34),
(7,28,1),
(17,28,3),
(5,28,5),
(4,28,6),
(8,28,8),
(18,28,11),
(10,28,14),
(11,28,16),
(9,28,17),
(12,28,18),
(13,28,19),
(2,28,23),
(3,28,24),
(1,28,28),
(15,28,29),
(16,28,31),
(14,28,32),
(6,28,34),
(6,29,2),
(17,29,4),
(5,29,5),
(3,29,6),
(7,29,9),
(4,29,11),
(9,29,13),
(16,29,15),
(18,29,16),
(10,29,19),
(8,29,20),
(11,29,23),
(1,29,24),
(14,29,27),
(2,29,28),
(15,29,31),
(12,29,32),
(13,29,34),
(2,30,2),
(14,30,3),
(3,30,5),
(1,30,6),
(16,30,8),
(11,30,12),
(4,30,14),
(6,30,16),
(18,30,17),
(15,30,18),
(5,30,19),
(9,30,22),
(7,30,24),
(8,30,27),
(13,30,28),
(12,30,31),
(17,30,32),
(10,30,34),
(6,31,2),
(11,31,3),
(17,31,5),
(13,31,7),
(12,31,8),
(1,31,12),
(3,31,13),
(16,31,15),
(14,31,16),
(10,31,18),
(15,31,19),
(7,31,23),
(5,31,25),
(9,31,26),
(4,31,29),
(2,31,30),
(18,31,32),
(8,31,34),
(16,32,2),
(2,32,3),
(14,32,4),
(17,32,6),
(6,32,10),
(10,32,12),
(1,32,14),
(7,32,15),
(4,32,16),
(12,32,19),
(11,32,20),
(8,32,22),
(3,32,25),
(15,32,26),
(13,32,29),
(18,32,30),
(9,32,32),
(5,32,34),
(2,33,2),
(13,33,3),
(18,33,4),
(4,33,6),
(17,33,8),
(7,33,12),
(12,33,13),
(5,33,16),
(9,33,17),
(14,33,18),
(3,33,19),
(8,33,21),
(15,33,24),
(10,33,27),
(6,33,28),
(16,33,30),
(11,33,32),
(1,33,34);
grant select on spec,staff_spec,slots to authenticated;
insert into tb select 'u'||n,gen_random_uuid() from generate_series(1,35)n;
insert into auth.users(id,aud,role,email,email_confirmed_at,raw_user_meta_data) select v,'authenticated','authenticated',v||'@example.invalid',now(),'{}' from tb;
set local role authenticated;
select pg_temp.actor(35);
insert into tb values('school',public.create_school('가상 B중학교 '||left(gen_random_uuid()::text,8),'부산','중학교'));
insert into tb values('year',public.save_academic_year(pg_temp.id('school'),2027,0,'[{"start_date":"2027-03-02","end_date":"2027-07-20"},{"start_date":"2027-08-23","end_date":"2028-02-29"}]',array[6,6,6]));
select public.save_planning_permission(pg_temp.id('school'),pg_temp.id('u35'),d,true,0) from unnest(array['curriculum','calendar','timetable','assessment','staffing','plans']) d;
reset role;
insert into public.workspace_members(workspace_id,user_id,role) select pg_temp.id('school'),v,'viewer' from tb where k like 'u%' and k<>'u35';
insert into public.subject_groups(workspace_id,name) select distinct pg_temp.id('school'),grp from spec;
insert into public.subjects(workspace_id,group_id,name) select pg_temp.id('school'),g.id,s.name from spec s join public.subject_groups g on g.workspace_id=pg_temp.id('school') and g.name=s.grp;
insert into tb select 's:'||s.k,p.id from spec s join public.subjects p on p.workspace_id=pg_temp.id('school') and p.name=s.name;
insert into tb select 'person'||n,gen_random_uuid() from staff_spec;
insert into public.school_teachers(id,workspace_id) select v,pg_temp.id('school') from tb where k like 'person%';
insert into public.staff_appointments(workspace_id,academic_year_id,user_id,teacher_id,display_name,subject_ids,primary_subject_id,department,employment,status,target_hours,reduction_hours)
select pg_temp.id('school'),pg_temp.id('year'),pg_temp.id('u'||n),pg_temp.id('person'||n),s.name||'교사 '||n,array[pg_temp.id('s:'||s.k)],pg_temp.id('s:'||s.k),'교무지원부','정규','재직',22,0 from staff_spec t join spec s using(k);
insert into tb select 't'||n,a.id from staff_spec t join public.staff_appointments a on a.teacher_id=pg_temp.id('person'||t.n) and a.academic_year_id=pg_temp.id('year');
insert into public.school_rooms(workspace_id,name) select pg_temp.id('school'),s.name||' 특별실 '||t.n from staff_spec t join spec s using(k) where t.special;
insert into tb select 'r'||t.n,r.id from staff_spec t join spec s using(k) join public.school_rooms r on r.workspace_id=pg_temp.id('school') and r.name=s.name||' 특별실 '||t.n where t.special;
insert into tb select 'c'||row_number() over(order by grade,class_number),id from public.classes where academic_year_id=pg_temp.id('year');
set local role authenticated;
select pg_temp.actor(35);
select public.save_planning_permission(pg_temp.id('school'),pg_temp.id('u'||m.n),m.d,true,0) from (values(1,'curriculum'),(2,'curriculum'),(3,'calendar'),(4,'calendar'),(5,'timetable'),(6,'timetable'),(7,'assessment'),(8,'assessment'),(9,'plans'),(10,'plans'),(11,'staffing'),(12,'staffing'))m(n,d);
select pg_temp.ok((select count(*)=18 from public.classes where academic_year_id=pg_temp.id('year')),'18 classes');
select pg_temp.ok(jsonb_array_length(public.staff_directory(pg_temp.id('school'),pg_temp.id('year')))=35,'35 registered staff');
-- Distinct entering cohorts; all three grade/semester rows, identical grade patterns per cohort.
create temp table cohort_docs as select yr,jsonb_build_object('format','eduplan-curriculum-v2','cohortYear',yr,'weeks',jsonb_build_object(yr::text,jsonb_build_object('count',17,'status','confirmed'),(yr+1)::text,jsonb_build_object('count',17,'status','confirmed'),(yr+2)::text,jsonb_build_object('count',17,'status','confirmed')),'choiceSets','[]'::jsonb,'cells',(select jsonb_agg(jsonb_build_object('subjectId',pg_temp.id('s:'||s.k),'grade',g,'semester',sem,'weekly',case g when 1 then s.g1 when 2 then s.g2 else s.g3 end,'manual',0,'adjustments','[]'::jsonb) order by s.k,g,sem) from spec s cross join generate_series(1,3)g cross join generate_series(1,2)sem)) doc from generate_series(2025,2027)yr;
grant select on cohort_docs to authenticated;
do $curr$
declare r record; pid uuid;
begin
 for r in select * from cohort_docs order by yr loop
  insert into public.curriculum_plans(workspace_id,cohort_year) values(pg_temp.id('school'),r.yr) returning id into pid;
  insert into tb values('cohort'||r.yr,pid);
  perform public.curriculum_design_acquire(pid,false);
  perform public.curriculum_design_save(pid,1,0,r.doc);
  perform public.publish_curriculum_from(pid,2,1,'2027-03-01','가상 전교과 편성');
  perform pg_temp.ok((select sum(hours)=3366 from public.curriculum_hours where plan_id=pid),'three-year total 3366');
  perform public.curriculum_design_release(pid);
 end loop;
end $curr$;
select pg_temp.ok((select count(*)=3 from public.curriculum_plans where workspace_id=pg_temp.id('school')),'three cohort plans');
select pg_temp.actor(3);
create function pg_temp.base() returns jsonb language sql as $$select jsonb_build_object('vacations','[]'::jsonb,'days','{}'::jsonb,'holidays','{}'::jsonb,'recurring','[]'::jsonb,'allocations','[]'::jsonb,'business','[]'::jsonb,'departments',jsonb_build_array('교무지원부'),'weather','{"nx":60,"ny":127,"landCode":"11B00000","tempCode":"11B10101"}'::jsonb,'timetable',(select jsonb_agg(jsonb_build_object('grade',g,'weekday',w,'start',1,'end',case when w<=3 then 7 else 6 end)) from generate_series(1,3)g cross join generate_series(1,5)w))$$;
create function pg_temp.day(d text,t text) returns jsonb language sql as $$select public.save_calendar_changes(pg_temp.id('school'),pg_temp.id('year'),jsonb_build_array(jsonb_build_object('kind','day','date',d,'before',null,'value',jsonb_build_object('type','discretionary','name',t,'enabled',true,'weekday',extract(isodow from d::date)::int))),pg_temp.base())$$;
select pg_temp.ok((pg_temp.day('2027-03-15','재량휴업')->>'ok')::boolean,'first calendar manager saves');
insert into tb values('cal1',public.publish_school_plan(pg_temp.id('school'),pg_temp.id('year'),'calendar',1,'2027-03-01','최초 학사일정'));
select pg_temp.actor(5);
-- Source uses actual registered IDs, with four to seven periods per day as specified.
create temp table tt_seed as select jsonb_build_object('year',2027,'status','draft','calendarVersion',1,
'classes',(select jsonb_agg(jsonb_build_object('id',id,'grade',grade,'label',grade||'-'||class_number) order by grade,class_number) from public.classes where academic_year_id=pg_temp.id('year')),
'subjects',(select jsonb_agg(jsonb_build_object('id',pg_temp.id('s:'||k),'label',name,'kind',kind) order by k) from spec),
'teachers',(select jsonb_agg(jsonb_build_object('id',pg_temp.id('t'||n),'label',s.name||'교사 '||n) order by n) from staff_spec t join spec s using(k)),
'rooms',(select jsonb_agg(v order by k) from tb where k like 'r%'),'groups','[]'::jsonb,
'weekly',(select jsonb_agg(jsonb_build_object('id','lesson-'||sl.c||'-'||sl.p,'scope','class','scopeId',pg_temp.id('c'||sl.c),'weekday',case when p<=21 then (p-1)/7+1 when p<=27 then 4 else 5 end,'period',case when p<=21 then (p-1)%7+1 when p<=27 then p-21 else p-27 end,'subjectId',pg_temp.id('s:'||t.k),'teacherId',pg_temp.id('t'||t.n),'room',coalesce(pg_temp.id('r'||t.n)::text,'')) order by sl.c,sl.p) from slots sl join staff_spec t on t.n=sl.t),
'dayRules','[]'::jsonb,'overrides','[]'::jsonb,'timetableConfig',jsonb_build_object('lessons','[]'::jsonb,'unavailable','[]'::jsonb,'periods','{"1":7,"2":7,"3":7,"4":6,"5":6}'::jsonb,'bell',(select jsonb_agg(jsonb_build_object('type','lesson','period',p,'label',p||'교시','start',to_char(time '09:00'+(p-1)*interval '50 minutes','HH24:MI'),'end',to_char(time '09:45'+(p-1)*interval '50 minutes','HH24:MI')) order by p) from generate_series(1,7)p))) doc;
grant select on tt_seed to authenticated;
select pg_temp.ok((public.save_timetable_document(pg_temp.id('school'),pg_temp.id('year'),0,(select doc from tt_seed))->>'ok')::boolean,'complete timetable saved');
insert into tb values('tt1',(public.publish_timetable_from(pg_temp.id('school'),pg_temp.id('year'),1,'2027-03-02')->>'id')::uuid);
-- Independent checks on actual round-trip output, not merely generator input.
create function pg_temp.verify_schedule(doc jsonb) returns void language plpgsql as $verify$
begin
 perform pg_temp.ok(jsonb_array_length(doc->'weekly')=594,'594 weekly lessons');
 perform pg_temp.ok(not exists(select 1 from jsonb_array_elements(doc->'weekly') w group by w->>'scopeId',w->>'weekday',w->>'period' having count(*)<>1),'no duplicate class slots');
 perform pg_temp.ok(not exists(select 1 from jsonb_array_elements(doc->'weekly') w group by w->>'teacherId',w->>'weekday',w->>'period' having count(*)>1),'no simultaneous teacher lessons');
 perform pg_temp.ok(not exists(select 1 from jsonb_array_elements(doc->'weekly') w where coalesce(w->>'room','')<>'' group by w->>'room',w->>'weekday',w->>'period' having count(*)>1),'no room conflicts');
 perform pg_temp.ok(not exists(select 1 from jsonb_array_elements(doc->'weekly') w left join public.staff_appointments a on a.id=(w->>'teacherId')::uuid and a.academic_year_id=pg_temp.id('year') where a.id is null or not (w->>'subjectId')::uuid=any(a.subject_ids)),'every teacher qualified for assigned subject');
 perform pg_temp.ok(not exists(select 1 from jsonb_array_elements(doc->'weekly') w group by w->>'teacherId' having count(*)>22),'staff weekly load at most 22');
 perform pg_temp.ok(not exists(select 1 from public.classes c cross join spec s left join lateral(select count(*) n from jsonb_array_elements(doc->'weekly') w where w->>'scopeId'=c.id::text and w->>'subjectId'=pg_temp.id('s:'||s.k)::text) actual on true where c.academic_year_id=pg_temp.id('year') and actual.n<>case c.grade when 1 then s.g1 when 2 then s.g2 else s.g3 end),'all class/subject target hours exactly match');
end $verify$;
select pg_temp.actor(35);
select pg_temp.verify_schedule(public.read_timetable_document(pg_temp.id('school'),pg_temp.id('year'))->'document');
select pg_temp.verify_schedule((select document from public.timetable_publications where id=pg_temp.id('tt1')));

-- Patch is scoped to the transaction, restored by rollback.
reset role;
CREATE OR REPLACE FUNCTION private.save_bell_schedule(target uuid, label text, schedule_kind text, rows jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare new_id uuid; r jsonb; last_end time; seq integer:=0;
begin
 if auth.uid() is null or not private.can_plan(target,'timetable') then raise exception '시정표 관리 권한이 없습니다.'; end if;
 if jsonb_typeof(rows) is distinct from 'array' or jsonb_array_length(rows) not between 1 and 40 then raise exception '시정표 교시 목록을 확인하세요.'; end if;
 if not exists(select 1 from jsonb_array_elements(rows) as lesson_row(value) where lesson_row.value->>'type'='lesson') then raise exception '수업 교시가 필요합니다.'; end if;
 insert into public.bell_schedules(workspace_id,name,kind,created_by) values(target,btrim(label),schedule_kind,auth.uid()) returning id into new_id;
 for r in select value from jsonb_array_elements(rows) loop
  if coalesce(r->>'start','') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' or coalesce(r->>'end','') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
   or (r->>'start')::time<last_end then raise exception '시정표 시각이 잘못되었거나 겹칩니다.'; end if;
  if r->>'type'='lesson' and (r->>'period') is null then raise exception '수업 교시를 지정하세요.'; end if;
  insert into public.bell_periods values(new_id,seq,case when r->>'type'='lesson' then (r->>'period')::integer end,r->>'type',coalesce(r->>'label',''),(r->>'start')::time,(r->>'end')::time);
  seq:=seq+1;last_end:=(r->>'end')::time;
 end loop;
 return new_id;
end $function$;

set local role authenticated;
create temp table trip_cover(c int,absent int,cover int);
insert into trip_cover values (13,2,1),(1,3,4),(2,5,6),(15,8,7),(14,10,9);
grant select on trip_cover to authenticated;
select pg_temp.actor(9);
select public.write_shared_work(pg_temp.id('school'),pg_temp.id('year'),gen_random_uuid(),jsonb_build_object('op','batch','items',(select jsonb_agg(jsonb_build_object('id','trip-'||a.absent,'date','2027-04-05','department','교무지원부','kind','출장','text','외부 연수 '||a.absent,'time','09:00~09:35','participants',s.name||'교사 '||a.absent,'resources','[]'::jsonb)) from trip_cover a join staff_spec t on t.n=a.absent join spec s using(k))));
select pg_temp.ok((select count(*)=5 from jsonb_array_elements(public.shared_work_year(pg_temp.id('school'),pg_temp.id('year'))->'entries') e where e#>>'{item,kind}'='출장'),'five trip records');
select pg_temp.actor(5);
insert into tb values('bell',public.save_bell_schedule(pg_temp.id('school'),'시험 기간 단축 시정표','exam',(select jsonb_agg(jsonb_build_object('type','lesson','period',p,'label',p||'교시','start',to_char(time '09:00'+(p-1)*interval '45 minutes','HH24:MI'),'end',to_char(time '09:35'+(p-1)*interval '45 minutes','HH24:MI')) order by p) from generate_series(1,4)p)));
insert into tb values('bellapp',public.apply_bell_schedule(pg_temp.id('school'),pg_temp.id('year'),pg_temp.id('bell'),'2027-04-05','2027-04-07','시험 특별시정'));
select pg_temp.ok(jsonb_array_length(public.planning_resources(pg_temp.id('school'),pg_temp.id('year'))->'applications')=1,'special bell applied');
do $overlap$ begin
 begin
  perform public.apply_bell_schedule(pg_temp.id('school'),pg_temp.id('year'),pg_temp.id('bell'),'2027-04-07','2027-04-08','중복 특별시정');
  raise exception 'FAIL overlapping bell accepted';
 exception when raise_exception then if sqlerrm not like '같은 날짜에 적용된 특별 시정표%' then raise; end if; end;
end $overlap$;
create temp table c_initial as select document from public.timetable_publications where id=pg_temp.id('tt1');
grant select on c_initial to authenticated;
do $covers$
declare s uuid:=pg_temp.id('school'); y uuid:=pg_temp.id('year'); changes jsonb; doc jsonb; stamp text;
begin
 select document into doc from c_initial;
 select jsonb_agg(w||jsonb_build_object('id','trip-cover-'||t.absent,'date','2027-04-05','action','replace','teacherId',pg_temp.id('t'||t.cover),'note','출장 보결')) into changes from trip_cover t join lateral (select value w from jsonb_array_elements(doc->'weekly') where value->>'scopeId'=pg_temp.id('c'||t.c)::text and value->>'weekday'='1' and value->>'period'='1') a on true;
 perform pg_temp.ok(jsonb_array_length(changes)=5,'five valid cover overrides constructed');
 stamp:=public.planning_source_stamp(s,y);
 perform public.save_timetable_operation_days(s,y,pg_temp.id('tt1'),stamp,jsonb_build_array(jsonb_build_object('date','2027-04-05','overrides',changes)));
 perform pg_temp.ok(jsonb_array_length(public.effective_timetables(s,y)->0->'document'->'overrides')=5,'five covers atomic');
 perform pg_temp.ok(not exists(select 1 from jsonb_array_elements(public.effective_timetables(s,y)->0->'document'->'overrides') o join trip_cover t on o->>'teacherId'=pg_temp.id('t'||t.absent)::text),'none of five absent teachers assigned as covers');
 perform pg_temp.ok(not exists(select 1 from jsonb_array_elements(changes) o join lateral jsonb_array_elements(doc->'weekly') w on w->>'teacherId'=o->>'teacherId' and w->>'weekday'='1' and w->>'period'='1'),'cover teachers free in baseline');
 begin
  perform public.save_timetable_operation_days(s,y,pg_temp.id('tt1'),stamp,'[{"date":"2027-04-05","overrides":[]}]');
  raise exception 'FAIL stale multi-cover removal';
 exception when raise_exception then if sqlerrm not like '학교 운영 자료가 변경%' then raise; end if; end;
 perform pg_temp.ok((select document=(select document from c_initial) from public.timetable_publications where id=pg_temp.id('tt1')),'baseline immutable');
 perform public.save_timetable_operation_days(s,y,pg_temp.id('tt1'),public.planning_source_stamp(s,y),'[{"date":"2027-04-05","overrides":[]}]');
 perform pg_temp.ok(jsonb_array_length(public.effective_timetables(s,y)->0->'document'->'overrides')=0,'all five covers restored');
end $covers$;

-- Diagnostic, not a desired success: special bell has four periods, but the
-- direct operation RPC accepts a replacement for an existing fifth period.
select pg_temp.actor(5);
do $short_bell$
declare s uuid:=pg_temp.id('school'); y uuid:=pg_temp.id('year'); base jsonb; slot jsonb;
begin
 select document into base from c_initial;
 select w into slot from jsonb_array_elements(base->'weekly') w where w->>'weekday'='1' and w->>'period'='5' limit 1;
 perform pg_temp.ok(slot is not null,'fifth baseline period exists');
 perform public.save_timetable_operation_days(s,y,pg_temp.id('tt1'),public.planning_source_stamp(s,y),jsonb_build_array(jsonb_build_object('date','2027-04-05','overrides',jsonb_build_array(slot||'{"id":"short-bell-invalid","date":"2027-04-05","action":"replace"}'::jsonb))));
 perform pg_temp.ok(exists(select 1 from jsonb_array_elements(public.effective_timetables(s,y)->0->'document'->'overrides') o where o->>'id'='short-bell-invalid'),'direct RPC accepted fifth-period operation under four-period bell');
 perform public.save_timetable_operation_days(s,y,pg_temp.id('tt1'),public.planning_source_stamp(s,y),'[{"date":"2027-04-05","overrides":[]}]');
end $short_bell$;
select pg_temp.actor(6);
select public.remove_bell_application(pg_temp.id('school'),pg_temp.id('bellapp'));
select pg_temp.ok(jsonb_array_length(public.planning_resources(pg_temp.id('school'),pg_temp.id('year'))->'applications')=0,'special bell removed by second manager');
select pg_temp.ok((select count(*)=5 from jsonb_array_elements(public.shared_work_year(pg_temp.id('school'),pg_temp.id('year'))->'entries') e where e#>>'{item,kind}'='출장'),'trip records not erased by restoring timetable');
-- C2: 2027 grade 1 semester 2 free-semester transfer and an elective choice.
select pg_temp.actor(35);
insert into public.subject_groups(workspace_id,name) values(pg_temp.id('school'),'자유학기활동');
insert into public.subjects(workspace_id,group_id,name) select pg_temp.id('school'),id,'주제선택' from public.subject_groups where workspace_id=pg_temp.id('school') and name='자유학기활동';
insert into public.subjects(workspace_id,group_id,name) select pg_temp.id('school'),id,'생활외국어' from public.subject_groups where workspace_id=pg_temp.id('school') and name='선택';
insert into tb select case name when '주제선택' then 's:free' else 's:alt' end,id from public.subjects where workspace_id=pg_temp.id('school') and name in('주제선택','생활외국어');
create temp table c2_curriculum_before as select id,document from public.curriculum_design_snapshots where plan_id=pg_temp.id('cohort2027');
create temp table c2_tt_before as select document from public.timetable_publications where id=pg_temp.id('tt1');
grant select on c2_curriculum_before,c2_tt_before to authenticated;
do $cur$
declare pid uuid:=pg_temp.id('cohort2027'); doc jsonb; oldcells jsonb;
begin
 select cd.doc into doc from cohort_docs cd where yr=2027;
 select jsonb_agg(case when c->>'subjectId'=pg_temp.id('s:kor')::text and c->>'grade'='1' and c->>'semester'='2' then c||jsonb_build_object('weekly',4,'adjustments','[]'::jsonb) else c end) into oldcells from jsonb_array_elements(doc->'cells') c;
 doc:=jsonb_set(doc,'{cells}',oldcells||jsonb_build_array(jsonb_build_object('subjectId',pg_temp.id('s:free'),'grade',1,'semester',2,'weekly',1,'manual',0,'adjustments','[]'::jsonb),jsonb_build_object('subjectId',pg_temp.id('s:alt'),'grade',1,'semester',2,'weekly',1,'manual',0,'adjustments','[]'::jsonb)));
 doc:=jsonb_set(doc,'{choiceSets}',jsonb_build_array(jsonb_build_object('id',gen_random_uuid(),'name','한문 또는 생활외국어','grade',1,'semester',2,'subjectIds',jsonb_build_array(pg_temp.id('s:choice'),pg_temp.id('s:alt')),'requiredCount',1)));
 perform public.curriculum_design_acquire(pid,false);
 perform public.curriculum_design_save(pid,2,1,doc);
 perform pg_temp.ok((select hours=68 from public.curriculum_hours where plan_id=pid and subject_id=pg_temp.id('s:kor') and grade=1 and semester=2),'Korean transfer 85 to 68');
 perform pg_temp.ok((select hours=17 from public.curriculum_hours where plan_id=pid and subject_id=pg_temp.id('s:free') and grade=1 and semester=2),'17 free topic hours');
 perform pg_temp.ok((select sum(hours)=578 from public.curriculum_hours where plan_id=pid and grade=1 and semester=2),'578 offered hours including both choices');
 perform pg_temp.ok((select sum(hours)-17=561 from public.curriculum_hours where plan_id=pid and grade=1 and semester=2),'561 student hours after select-one deduction');
 perform pg_temp.ok((select sum(hours)-17=3366 from public.curriculum_hours where plan_id=pid),'3366 three-year student hours unchanged');
 perform pg_temp.ok((select document=doc from public.curriculum_design_documents where plan_id=pid),'choice definitions retained');
 perform public.publish_curriculum_from(pid,3,2,'2027-08-23','자유학기 및 선택 편성 변경');
 perform pg_temp.ok(not exists(select 1 from c2_curriculum_before b join public.curriculum_design_snapshots a on a.id=b.id where a.document is distinct from b.document),'old cohort publication unchanged');
 perform pg_temp.ok((select sum(hours)=3366 from public.curriculum_hours where plan_id=pg_temp.id('cohort2026')),'other cohort unaffected');
end $cur$;
-- Register additional teaching qualifications before using the new subjects.
do $staff$
declare a record; new_subject uuid;
begin
 for a in select * from public.staff_appointments where academic_year_id=pg_temp.id('year') and primary_subject_id in(pg_temp.id('s:kor'),pg_temp.id('s:choice')) loop
  new_subject:=case when a.primary_subject_id=pg_temp.id('s:kor') then pg_temp.id('s:free') else pg_temp.id('s:alt') end;
  perform public.save_staff_appointment(pg_temp.id('school'),pg_temp.id('year'),a.id,a.version,to_jsonb(a)||jsonb_build_object('subject_ids',to_jsonb(a.subject_ids||new_subject)));
 end loop;
end $staff$;
-- Each of six classes chooses one alternative as a full-class activity group.
-- This tests class-level choice, not within-class student membership.
select pg_temp.actor(5);
do $tt$
declare s uuid:=pg_temp.id('school'); y uuid:=pg_temp.id('year'); doc jsonb; cl int; rowid text; grp text; groups jsonb:='[]'; weekly jsonb; subject_id uuid;
begin
 doc:=public.read_timetable_document(s,y)->'document';
 doc:=jsonb_set(doc,'{subjects}',(doc->'subjects')||jsonb_build_array(jsonb_build_object('id',pg_temp.id('s:free'),'label','주제선택','kind','subject'),jsonb_build_object('id',pg_temp.id('s:alt'),'label','생활외국어','kind','subject')));
 weekly:=doc->'weekly';
 for cl in 1..6 loop
  select w->>'id' into rowid from jsonb_array_elements(weekly) w where w->>'scopeId'=pg_temp.id('c'||cl)::text and w->>'subjectId'=pg_temp.id('s:kor')::text order by (w->>'weekday')::int,(w->>'period')::int limit 1;
  perform pg_temp.ok(rowid is not null,'free-semester slot found');
  select jsonb_agg(case when w->>'id'=rowid then w||jsonb_build_object('subjectId',pg_temp.id('s:free')) else w end) into weekly from jsonb_array_elements(weekly) w;
  grp:='elective-'||cl;
  groups:=groups||jsonb_build_array(jsonb_build_object('id',grp,'label','선택 활동반 '||cl,'classIds',jsonb_build_array(pg_temp.id('c'||cl))));
  subject_id:=case when cl<=3 then pg_temp.id('s:choice') else pg_temp.id('s:alt') end;
  select jsonb_agg(case when w->>'scopeId'=pg_temp.id('c'||cl)::text and w->>'subjectId'=pg_temp.id('s:choice')::text then w||jsonb_build_object('scope','group','scopeId',grp,'subjectId',subject_id) else w end) into weekly from jsonb_array_elements(weekly) w;
 end loop;
 doc:=jsonb_set(jsonb_set(doc,'{weekly}',weekly),'{groups}',groups);
 perform pg_temp.ok((public.save_timetable_document(s,y,1,doc)->>'ok')::boolean,'free and elective timetable saved');
 insert into tb values('tt2',(public.publish_timetable_from(s,y,2,'2027-08-23')->>'id')::uuid);
end $tt$;
select pg_temp.actor(35);
do $verify$
declare doc jsonb; cl int; cls text; lessons jsonb;
begin
 select document into doc from public.timetable_publications where id=pg_temp.id('tt2');
 perform pg_temp.ok(jsonb_array_length(doc->'weekly')=594,'594 periods retained');
 perform pg_temp.ok(jsonb_array_length(doc->'groups')=6,'six class choice groups persisted');
 perform pg_temp.ok(not exists(select 1 from jsonb_array_elements(doc->'weekly') w group by w->>'teacherId',w->>'weekday',w->>'period' having count(*)>1),'no teacher conflict');
 perform pg_temp.ok(not exists(select 1 from jsonb_array_elements(doc->'weekly') w left join public.staff_appointments a on a.id=(w->>'teacherId')::uuid where a.id is null or not (w->>'subjectId')::uuid=any(a.subject_ids)),'qualifications match revised schedule');
 for cl in 1..6 loop
  cls:=pg_temp.id('c'||cl)::text;
  select jsonb_agg(w) into lessons from jsonb_array_elements(doc->'weekly') w where w->>'scopeId'=cls or w->>'scopeId'='elective-'||cl;
  perform pg_temp.ok(jsonb_array_length(lessons)=33,'33 student slots per class');
  perform pg_temp.ok((select count(*)=4 from jsonb_array_elements(lessons) w where w->>'subjectId'=pg_temp.id('s:kor')::text),'4 Korean periods');
  perform pg_temp.ok((select count(*)=1 from jsonb_array_elements(lessons) w where w->>'subjectId'=pg_temp.id('s:free')::text),'1 topic-choice period');
  perform pg_temp.ok((select count(*)=1 from jsonb_array_elements(lessons) w where w->>'subjectId' in(pg_temp.id('s:choice')::text,pg_temp.id('s:alt')::text)),'exactly one elective per class');
 end loop;
 perform pg_temp.ok((select document=(select document from c2_tt_before) from public.timetable_publications where id=pg_temp.id('tt1')),'first-semester publication unchanged');
end $verify$;
-- Diagnostic: parallel options containing the same class, with independent teachers.
-- This represents two disjoint subsets of students only conceptually; there is
-- no student membership field in this existing group model.
select pg_temp.actor(5);
do $split$
declare s uuid:=pg_temp.id('school'); y uuid:=pg_temp.id('year'); doc jsonb; source jsonb; free_teacher text; group_row jsonb; n int;
begin
 doc:=public.read_timetable_document(s,y)->'document';
 select w into source from jsonb_array_elements(doc->'weekly') w where w->>'scope'='group' and w->>'scopeId' like 'elective-%' and exists(select 1 from staff_spec t where t.k='choice' and pg_temp.id('t'||t.n)::text<>w->>'teacherId' and not exists(select 1 from jsonb_array_elements(doc->'weekly') x where x->>'teacherId'=pg_temp.id('t'||t.n)::text and x->>'weekday'=w->>'weekday' and x->>'period'=w->>'period')) limit 1;
 select pg_temp.id('t'||t.n)::text into free_teacher from staff_spec t where t.k='choice' and pg_temp.id('t'||t.n)::text<>source->>'teacherId' and not exists(select 1 from jsonb_array_elements(doc->'weekly') x where x->>'teacherId'=pg_temp.id('t'||t.n)::text and x->>'weekday'=source->>'weekday' and x->>'period'=source->>'period') limit 1;
 perform pg_temp.ok(source is not null and free_teacher is not null,'independent free elective teacher found');
 select g into group_row from jsonb_array_elements(doc->'groups') g where g->>'id'=source->>'scopeId';
 doc:=jsonb_set(doc,'{groups}',(doc->'groups')||jsonb_build_array(group_row||'{"id":"parallel-choice","label":"동일 학급의 다른 학생 선택반"}'::jsonb));
 doc:=jsonb_set(doc,'{weekly}',(doc->'weekly')||jsonb_build_array(source||jsonb_build_object('id','parallel-choice-lesson','scopeId','parallel-choice','teacherId',free_teacher,'subjectId',case when source->>'subjectId'=pg_temp.id('s:choice')::text then pg_temp.id('s:alt') else pg_temp.id('s:choice') end)));
 begin
  perform pg_temp.ok((public.save_timetable_document(s,y,2,doc)->>'ok')::boolean,'parallel option draft saved');
  perform public.publish_timetable_from(s,y,3,'2027-09-01');
  raise exception 'FAIL overlapping class groups unexpectedly published';
 exception when raise_exception then if sqlerrm not like '%중복 배정%' then raise; end if; end;
 perform pg_temp.ok((select count(*)=2 from public.timetable_publications where academic_year_id=y),'parallel group collision rejected, earlier releases retained');
end $split$;
reset role;
rollback;
select 'PASS combined B complex scenarios; short-bell invalid override reproduced' result;