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
-- Create subject-wide teaching/evaluation plans for all non-creative subjects in both semesters.
create temp table authored(k text,grade int,sem int,cid uuid,actor int,primary key(k,grade,sem));
grant all on authored to authenticated;
do $author$
declare r record; n int; cid uuid; doc jsonb; hours int; item uuid; unit uuid; day date;
begin
 for r in select s.*,g,sem from spec s cross join generate_series(1,3)g cross join generate_series(1,2)sem where s.kind='subject' and case g when 1 then g1 when 2 then g2 else g3 end>0 order by sem,g,k loop
  select min(t.n) into n from staff_spec t where t.k=r.k;
  perform pg_temp.actor(n);
  hours:=17*case r.g when 1 then r.g1 when 2 then r.g2 else r.g3 end;
  cid:=public.save_teaching_course(pg_temp.id('school'),null,0,jsonb_build_object('workspace_id',pg_temp.id('school'),'academic_year_id',pg_temp.id('year'),'grade',r.g,'semester',r.sem,'subject_id',pg_temp.id('s:'||r.k),'subject_name',r.name,'teacher_id',pg_temp.id('t'||n),'teacher_name',r.name||'교사','visibility','workspace','manual_hours',null,'class_ids','[]'::jsonb,'plan_scope','grade'),null);
  insert into authored values(r.k,r.g,r.sem,cid,n);
  perform pg_temp.ok((select expected_hours=hours from public.teaching_courses where id=cid),'course hours from curriculum '||r.k||'/'||r.g||'/'||r.sem);
  perform pg_temp.ok((select count(*)=6 from public.teaching_course_classes where course_id=cid),'six class links');
  select document into doc from public.teaching_plans where course_id=cid;
  item:=gen_random_uuid();unit:=gen_random_uuid();day:=case r.sem when 1 then '2027-05-10'::date else '2027-10-18'::date end;
  doc:=jsonb_set(doc,'{evaluations,0,items}',jsonb_build_array(jsonb_build_object('id',item,'type','수행평가','name',r.name||' 탐구 활동','element','개념 이해','standard_ids','[]'::jsonb,'method','발표','period','가상 평가','start',day,'end',day,'count',1,'ratio',100,'points',100,'rubric','[]'::jsonb,'notes','')));
  doc:=jsonb_set(doc,'{units}',jsonb_build_array(jsonb_build_object('id',unit,'period','가상 단원','start',day,'end',day+4,'title',r.name||' 단원','content','가상 계획 원문','standard_ids','[]'::jsonb,'lessons',hours,'method','토의','alignment','','note','','assessment_links',jsonb_build_array(jsonb_build_object('assessment_id',item,'phase','실시','stage_id',null)))));
  perform pg_temp.ok(public.save_teaching_plan(cid,1,doc,false)=2,'authored evaluation and lesson draft');
 end loop;
end $author$;
select pg_temp.actor(35);
select pg_temp.ok((select count(*)=74 from authored),'74 subject/grade/semester plans');
-- Separate managers save school policy and work.
create function pg_temp.policy(t text) returns jsonb language sql as $$select jsonb_build_object('schema_version',1,'purpose','','direction','공통 방향','policy',t,'absence_policy','','ai_policy','')$$;
select pg_temp.actor(7);
select pg_temp.ok(public.save_school_assessment_policy(pg_temp.id('school'),pg_temp.id('year'),0,pg_temp.policy('1차 방침'))=1,'first assessment manager');
select pg_temp.actor(8);
select pg_temp.ok(public.save_school_assessment_policy(pg_temp.id('school'),pg_temp.id('year'),1,pg_temp.policy('2차 방침'))=2,'second assessment manager');
select pg_temp.actor(9);
select public.write_shared_work(pg_temp.id('school'),pg_temp.id('year'),gen_random_uuid(),'{"op":"create","items":[{"id":"spring","date":"2027-03-03","department":"교무지원부","kind":"업무","text":"교육계획 협의회","resources":[]}]}');
select pg_temp.actor(10);
select public.write_shared_work(pg_temp.id('school'),pg_temp.id('year'),gen_random_uuid(),'{"op":"create","items":[{"id":"closing","date":"2028-02-21","department":"교무지원부","kind":"업무","text":"학년말 평가회","resources":[]}]}');
select pg_temp.ok(jsonb_array_length(public.shared_work_year(pg_temp.id('school'),pg_temp.id('year'))->'entries')=2,'independent work entries');
select pg_temp.actor(11);
insert into public.staffing_scenarios(workspace_id,academic_year_id,name,document,created_by) values(pg_temp.id('school'),pg_temp.id('year'),'교원 수급 가상안 A','{"scenario":{"name":"가상안 A"},"reports":[],"sourceVersions":{}}',pg_temp.id('u11'));
select pg_temp.actor(12);
insert into public.staffing_scenarios(workspace_id,academic_year_id,name,document,created_by) values(pg_temp.id('school'),pg_temp.id('year'),'교원 수급 가상안 B','{"scenario":{"name":"가상안 B"},"reports":[],"sourceVersions":{}}',pg_temp.id('u12'));
select pg_temp.actor(35);
select pg_temp.ok((select count(*)=2 from public.staffing_scenarios where academic_year_id=pg_temp.id('year')),'two staffing scenarios stored');

-- April: a bad timetable draft must never replace the published one.
select pg_temp.actor(5);
do $collision$
declare s uuid:=pg_temp.id('school'); y uuid:=pg_temp.id('year'); doc jsonb; bad jsonb; firstrow jsonb; secondrow jsonb; idx int; r jsonb;
begin
 doc:=public.read_timetable_document(s,y)->'document';
 firstrow:=doc#>'{weekly,0}';
 select value,(ord-1)::int into secondrow,idx from jsonb_array_elements(doc->'weekly') with ordinality a(value,ord) where value->>'scopeId'<>firstrow->>'scopeId' and value->>'weekday'=firstrow->>'weekday' and value->>'period'=firstrow->>'period' limit 1;
 begin
  bad:=jsonb_set(doc,array['weekly',idx::text,'teacherId'],firstrow->'teacherId');
  r:=public.save_timetable_document(s,y,1,bad);
  perform pg_temp.ok((r->>'ok')::boolean,'bad draft persisted for review');
  perform public.publish_timetable_from(s,y,2,'2027-04-01');
  raise exception 'FAIL teacher collision published';
 exception when raise_exception then if sqlerrm not like '%중복 배정%' then raise; end if; end;
 perform pg_temp.ok(public.read_timetable_document(s,y)->>'version'='1','failed publication subtransaction leaves original draft');
 perform pg_temp.ok((select count(*)=1 from public.timetable_publications where academic_year_id=y),'no invalid publication');
end $collision$;
-- A teacher with a free period covers a Korean lesson for one date.
do $cover$
declare s uuid:=pg_temp.id('school'); y uuid:=pg_temp.id('year'); doc jsonb; targetrow jsonb; substitute text; over jsonb; stamp text;
begin
 doc:=public.read_timetable_document(s,y)->'document';
 select w into targetrow from jsonb_array_elements(doc->'weekly') w where w->>'subjectId'=pg_temp.id('s:kor')::text and w->>'weekday'='1' and exists(select 1 from staff_spec t where t.k='kor' and pg_temp.id('t'||t.n)::text<>w->>'teacherId' and not exists(select 1 from jsonb_array_elements(doc->'weekly') q where q->>'teacherId'=pg_temp.id('t'||t.n)::text and q->>'weekday'='1' and q->>'period'=w->>'period')) limit 1;
 select pg_temp.id('t'||t.n)::text into substitute from staff_spec t where t.k='kor' and pg_temp.id('t'||t.n)::text<>targetrow->>'teacherId' and not exists(select 1 from jsonb_array_elements(doc->'weekly') q where q->>'teacherId'=pg_temp.id('t'||t.n)::text and q->>'weekday'='1' and q->>'period'=targetrow->>'period') limit 1;
 perform pg_temp.ok(targetrow is not null and substitute is not null,'free qualified cover teacher found');
 over:=targetrow||jsonb_build_object('id','cover-april','date','2027-04-05','action','replace','teacherId',substitute,'note','보결');
 stamp:=public.planning_source_stamp(s,y);
 perform public.save_timetable_operation_days(s,y,pg_temp.id('tt1'),stamp,jsonb_build_array(jsonb_build_object('date','2027-04-05','overrides',jsonb_build_array(over))));
 perform pg_temp.ok(exists(select 1 from jsonb_array_elements(public.effective_timetables(s,y)->0->'document'->'overrides') o where o->>'id'='cover-april' and o->>'teacherId'=substitute),'cover stored');
 perform public.save_timetable_operation_days(s,y,pg_temp.id('tt1'),public.planning_source_stamp(s,y),'[{"date":"2027-04-05","overrides":[]}]');
 perform pg_temp.ok(jsonb_array_length(public.effective_timetables(s,y)->0->'document'->'overrides')=0,'cover restored');
end $cover$;
-- May: distinct calendar editor updates source; timetable manager with old stamp cannot save.
select pg_temp.actor(5);
create temp table b_initial as select (select document from public.timetable_publications where id=pg_temp.id('tt1')) timetable,(select payload from public.school_plan_publications where id=pg_temp.id('cal1')) calendar,public.planning_source_stamp(pg_temp.id('school'),pg_temp.id('year')) stamp;
grant select on b_initial to authenticated;
select pg_temp.actor(4);
select pg_temp.ok((pg_temp.day('2027-05-03','재량휴업')->>'ok')::boolean,'second calendar manager saves');
select public.publish_school_plan(pg_temp.id('school'),pg_temp.id('year'),'calendar',2,'2027-05-01','5월 변경');
select pg_temp.actor(6);
do $stale$
declare s uuid:=pg_temp.id('school'); y uuid:=pg_temp.id('year'); doc jsonb; r jsonb;
begin
 begin
  perform public.save_timetable_operation_days(s,y,pg_temp.id('tt1'),(select stamp from b_initial),'[{"date":"2027-05-10","overrides":[]}]');
  raise exception 'FAIL stale stamp accepted';
 exception when raise_exception then if sqlerrm not like '학교 운영 자료가 변경%' then raise; end if; end;
 doc:=public.read_timetable_document(s,y)->'document';
 doc:=jsonb_set(doc,'{calendarVersion}','2');
 r:=public.save_timetable_document(s,y,1,doc);
 perform pg_temp.ok((r->>'ok')::boolean,'updated calendar reference saved');
 perform pg_temp.ok(not (public.save_timetable_document(s,y,1,doc)->>'ok')::boolean,'stale timetable document rejected');
 insert into tb values('tt2',(public.publish_timetable_from(s,y,2,'2027-05-04')->>'id')::uuid);
end $stale$;
-- June: publish the first-semester plans with their original authors.
do $publish$
declare r record; payload jsonb;
begin
 for r in select * from authored where sem=1 order by grade,k loop
  perform pg_temp.actor(r.actor);
  select jsonb_set(jsonb_set(document,'{lesson_status}','"확정"'),'{evaluations,0,status}','"확정"') into payload from public.teaching_plans where course_id=r.cid;
  perform pg_temp.ok(public.publish_teaching_from(r.cid,2,payload,'2027-06-01','1학기 확인')=3,'first semester publication');
 end loop;
end $publish$;
select pg_temp.actor(35);
create temp table spring_closed as select v.course_id,v.version,to_jsonb(v) doc from public.teaching_plan_versions v join authored a on a.cid=v.course_id where a.sem=1 and v.version=3;
grant select on spring_closed to authenticated;
select pg_temp.ok((select count(*)=37 from spring_closed),'37 first term releases');
-- July leave: original Korean teacher 1, distinct fixed-term replacement.
reset role;
insert into tb values('u36',gen_random_uuid()),('person36',gen_random_uuid());
insert into auth.users(id,aud,role,email,email_confirmed_at,raw_user_meta_data) values(pg_temp.id('u36'),'authenticated','authenticated',pg_temp.id('u36')||'@example.invalid',now(),'{}');
insert into public.workspace_members(workspace_id,user_id,role) values(pg_temp.id('school'),pg_temp.id('u36'),'viewer');
insert into public.school_teachers(id,workspace_id) values(pg_temp.id('person36'),pg_temp.id('school'));
set local role authenticated;
select pg_temp.actor(35);
select public.save_staff_appointment(pg_temp.id('school'),pg_temp.id('year'),pg_temp.id('t1'),1,(select to_jsonb(a)||'{"status":"휴직"}'::jsonb from public.staff_appointments a where id=pg_temp.id('t1')));
insert into tb select 't36',(public.save_staff_appointment(pg_temp.id('school'),pg_temp.id('year'),null,0,(select to_jsonb(a) from public.staff_appointments a where id=pg_temp.id('t1'))||jsonb_build_object('teacher_id',pg_temp.id('person36'),'user_id',pg_temp.id('u36'),'display_name','국어 기간제교사','employment','기간제','status','재직','is_department_head',false))->>'id')::uuid;
select public.save_planning_permission(pg_temp.id('school'),pg_temp.id('u1'),'curriculum',false,1);
create function pg_temp.course_settings(cid uuid,teacher uuid) returns jsonb language sql as $$select jsonb_build_object('workspace_id',c.workspace_id,'academic_year_id',c.academic_year_id,'grade',c.grade,'semester',c.semester,'subject_id',c.subject_id,'subject_name',c.subject_name,'teacher_id',teacher,'teacher_name','국어 담당교사','visibility',c.visibility,'manual_hours',c.manual_hours,'class_ids','[]'::jsonb,'plan_scope',c.plan_scope) from public.teaching_courses c where c.id=cid$$;
do $handover$
declare r record;
begin
 for r in select a.cid,c.version from authored a join public.teaching_courses c on c.id=a.cid where a.k='kor' loop
  perform public.save_teaching_course(pg_temp.id('school'),r.cid,r.version,pg_temp.course_settings(r.cid,pg_temp.id('t36')),null);
 end loop;
end $handover$;
select pg_temp.actor(36);
do $edit$
declare cid uuid:=(select a.cid from authored a where k='kor' and grade=1 and sem=1); v int; doc jsonb;
begin
 select version into v from public.teaching_courses where id=cid;
 select jsonb_set(document,'{units,0,note}','"기간제 인계 기록"') into doc from public.teaching_plans where course_id=cid;
 perform pg_temp.ok(public.save_teaching_plan(cid,v,doc,false)=v+1,'substitute edits inherited plan');
 perform pg_temp.ok(public.publish_teaching_from(cid,v+1,jsonb_set(jsonb_set(doc,'{lesson_status}','"확정"'),'{evaluations,0,status}','"확정"'),'2027-07-05','기간제 인계')=v+2,'substitute confirms plan');
end $edit$;
select pg_temp.actor(5);
do $replace$
declare s uuid:=pg_temp.id('school'); y uuid:=pg_temp.id('year'); doc jsonb; r jsonb; total int;
begin
 doc:=public.read_timetable_document(s,y)->'document';
 doc:=jsonb_set(doc,'{teachers}',(doc->'teachers')||jsonb_build_array(jsonb_build_object('id',pg_temp.id('t36'),'label','국어 기간제교사')));
 select count(*) into total from jsonb_array_elements(doc->'weekly') w where w->>'teacherId'=pg_temp.id('t1')::text;
 doc:=jsonb_set(doc,'{weekly}',(select jsonb_agg(case when w->>'teacherId'=pg_temp.id('t1')::text then jsonb_set(w,'{teacherId}',to_jsonb(pg_temp.id('t36')::text)) else w end) from jsonb_array_elements(doc->'weekly') w));
 r:=public.save_timetable_document(s,y,2,doc);
 perform pg_temp.ok((r->>'ok')::boolean,'substitute weekly timetable saved');
 insert into tb values('tt3',(public.publish_timetable_from(s,y,3,'2027-07-05')->>'id')::uuid);
 perform pg_temp.ok((select count(*)=total from jsonb_array_elements(public.effective_timetables(s,y)->2->'document'->'weekly') w where w->>'teacherId'=pg_temp.id('t36')::text),'all departed teacher lessons replaced');
end $replace$;
select pg_temp.actor(35);
select pg_temp.verify_schedule((select document from public.timetable_publications where id=pg_temp.id('tt3')));
-- August: restore original teacher and separate semester schedule by swapping Mon/Tue.
select public.save_staff_appointment(pg_temp.id('school'),pg_temp.id('year'),pg_temp.id('t1'),2,(select to_jsonb(a)||'{"status":"재직"}'::jsonb from public.staff_appointments a where id=pg_temp.id('t1')));
select public.save_staff_appointment(pg_temp.id('school'),pg_temp.id('year'),pg_temp.id('t36'),1,(select to_jsonb(a)||'{"status":"전출"}'::jsonb from public.staff_appointments a where id=pg_temp.id('t36')));
do $handover$
declare r record;
begin
 for r in select a.cid,c.version from authored a join public.teaching_courses c on c.id=a.cid where a.k='kor' loop
  perform public.save_teaching_course(pg_temp.id('school'),r.cid,r.version,pg_temp.course_settings(r.cid,pg_temp.id('t1')),null);
 end loop;
end $handover$;
select public.manage_member(pg_temp.id('school'),pg_temp.id('u36'),null);
select pg_temp.actor(1);
select pg_temp.ok(not private.can_plan(pg_temp.id('school'),'curriculum'),'revoked duty not restored on return');
select pg_temp.ok((select document#>>'{units,0,note}'='기간제 인계 기록' from public.teaching_plans where course_id=(select cid from authored where k='kor' and grade=1 and sem=1)),'substitute content retained');
select pg_temp.actor(6);
do $fall$
declare s uuid:=pg_temp.id('school'); y uuid:=pg_temp.id('year'); doc jsonb;
begin
 doc:=public.read_timetable_document(s,y)->'document';
 doc:=jsonb_set(doc,'{weekly}',(select jsonb_agg(w||jsonb_build_object('teacherId',case when w->>'teacherId'=pg_temp.id('t36')::text then pg_temp.id('t1')::text else w->>'teacherId' end,'weekday',case w->>'weekday' when '1' then 2 when '2' then 1 else (w->>'weekday')::int end)) from jsonb_array_elements(doc->'weekly') w));
 perform pg_temp.ok((public.save_timetable_document(s,y,3,doc)->>'ok')::boolean,'second semester timetable saved');
 insert into tb values('tt4',(public.publish_timetable_from(s,y,4,'2027-08-23')->>'id')::uuid);
end $fall$;
select pg_temp.actor(35);
select pg_temp.verify_schedule((select document from public.timetable_publications where id=pg_temp.id('tt4')));
select pg_temp.ok((select document=(select timetable from b_initial) from public.timetable_publications where id=pg_temp.id('tt1')),'initial timetable unchanged');
select pg_temp.ok((select payload=(select calendar from b_initial) from public.school_plan_publications where id=pg_temp.id('cal1')),'initial calendar unchanged');
select pg_temp.ok(not exists(select 1 from spring_closed s join public.teaching_plan_versions v on v.course_id=s.course_id and v.version=s.version where to_jsonb(v) is distinct from s.doc),'all 37 first term releases unchanged');
-- October: school-wide sports event moved to Monday. Existing assessment dates stay authored.
insert into tb values('sports',gen_random_uuid());
create function pg_temp.ev(k text,d text,title text,area text,p1 int,p2 int,v int default 0,prior jsonb default '[]') returns jsonb language sql as $$select jsonb_build_object('kind','event','id',pg_temp.id(k),'version',v,'beforeAllocations',prior,'allocations',jsonb_build_array(jsonb_build_object('id',k||'-slots','eventId',pg_temp.id(k),'date',d,'title',title,'department','교무지원부','start',p1,'end',p2,'areas',jsonb_build_object('1',area,'2',area,'3',area))),'value',jsonb_build_object('title',title,'start_date',d,'end_date',d,'event_type','school','target_grades',jsonb_build_array(1,2,3),'target_class_ids','[]'::jsonb,'department','교무지원부','description','','activity_area','없음'))$$;

select pg_temp.actor(3);
select pg_temp.ok((public.save_calendar_changes(pg_temp.id('school'),pg_temp.id('year'),jsonb_build_array(pg_temp.ev('sports','2027-10-15','체육대회','자율',1,6)),pg_temp.base())->>'ok')::boolean,'initial sports allocation');
insert into tb values('cal3',public.publish_school_plan(pg_temp.id('school'),pg_temp.id('year'),'calendar',3,'2027-08-23','2학기 학사일정'));
select pg_temp.actor(4);
select pg_temp.ok((public.save_calendar_changes(pg_temp.id('school'),pg_temp.id('year'),jsonb_build_array(pg_temp.ev('sports','2027-10-18','체육대회','자율',1,6,(select version from public.events where id=pg_temp.id('sports')),(select jsonb_agg(a) from public.annual_academic_plans p cross join lateral jsonb_array_elements(p.document->'allocations') a where p.academic_year_id=pg_temp.id('year') and a->>'eventId'=pg_temp.id('sports')::text))),pg_temp.base())->>'ok')::boolean,'second manager moves sports event');
select public.publish_school_plan(pg_temp.id('school'),pg_temp.id('year'),'calendar',4,'2027-10-15','체육대회 연기');
select pg_temp.actor(35);
select pg_temp.ok((select count(*)=37 from public.teaching_plans p join authored a on a.cid=p.course_id where a.sem=2 and p.document#>>'{evaluations,0,items,0,start}'='2027-10-18'),'all second semester assessments stay authored');
do $second$
declare r record; payload jsonb; v int;
begin
 for r in select * from authored where sem=2 order by grade,k loop
  perform pg_temp.actor(r.actor);
  select version into v from public.teaching_courses where id=r.cid;
  select jsonb_set(jsonb_set(document,'{evaluations,0,items,0,start}','"2027-10-20"'),'{evaluations,0,items,0,end}','"2027-10-20"') into payload from public.teaching_plans where course_id=r.cid;
  perform pg_temp.ok(public.save_teaching_plan(r.cid,v,payload,false)=v+1,'explicit assessment rescheduling');
  perform pg_temp.ok(public.publish_teaching_from(r.cid,v+1,jsonb_set(jsonb_set(payload,'{lesson_status}','"확정"'),'{evaluations,0,status}','"확정"'),'2027-12-20','2학기 최종 공개')=v+2,'second term final publication');
 end loop;
end $second$;
select pg_temp.actor(35);
select pg_temp.ok((select count(*)=37 from public.teaching_plans p join authored a on a.cid=p.course_id where a.sem=2 and p.document#>>'{evaluations,0,items,0,start}'='2027-10-20'),'all 37 rescheduled plans preserved');
select pg_temp.ok((select count(*)=4 from public.timetable_publications where academic_year_id=pg_temp.id('year')),'four timetable publications');
create temp table b_closed as select
 (select jsonb_agg(to_jsonb(p) order by p.course_id) from public.teaching_plans p where academic_year_id=pg_temp.id('year')) teaching,
 (select jsonb_agg(to_jsonb(p) order by p.id) from public.school_plan_publications p where academic_year_id=pg_temp.id('year')) calendar,
 (select jsonb_agg(to_jsonb(p) order by p.id) from public.timetable_publications p where academic_year_id=pg_temp.id('year')) timetable,
 (select document from public.annual_academic_plans where academic_year_id=pg_temp.id('year')) annual,
 public.shared_work_year(pg_temp.id('school'),pg_temp.id('year'))->'entries' work;
-- February and following March: create next year and continuing staff, keeping old data intact.
insert into tb values('year2',public.save_academic_year(pg_temp.id('school'),2028,0,'[{"start_date":"2028-03-02","end_date":"2028-07-20"},{"start_date":"2028-08-21","end_date":"2029-02-28"}]',array[7,6,6]));
do $next$
declare a record; p jsonb; pid uuid;
begin
 for a in select * from public.staff_appointments where academic_year_id=pg_temp.id('year') and status='재직' loop
  perform public.save_staff_appointment(pg_temp.id('school'),pg_temp.id('year2'),null,0,to_jsonb(a)||'{"status":"배치 예정","homeroom_class_id":null,"is_department_head":false,"duties":"","reduction_hours":0}'::jsonb);
 end loop;
 insert into public.curriculum_plans(workspace_id,cohort_year) values(pg_temp.id('school'),2028) returning id into pid;
 insert into tb values('cohort2028',pid);
 select doc||jsonb_build_object('cohortYear',2028,'weeks','{"2028":{"count":17,"status":"confirmed"},"2029":{"count":17,"status":"confirmed"},"2030":{"count":17,"status":"confirmed"}}'::jsonb) into p from cohort_docs where yr=2027;
 perform public.curriculum_design_acquire(pid,false);
 perform public.curriculum_design_save(pid,1,0,p);
 perform public.publish_curriculum_from(pid,2,1,'2028-03-01','새 입학년도');
end $next$;
select pg_temp.ok((select count(*)=35 from public.staff_appointments where academic_year_id=pg_temp.id('year2')),'35 continuing staff in new year');
select pg_temp.ok((select count(*)=19 from public.classes where academic_year_id=pg_temp.id('year2')),'19 new-year classes');
select pg_temp.ok((select count(*)=18 from public.classes where academic_year_id=pg_temp.id('year')),'18 original classes remain');
select pg_temp.ok((select count(*)=4 from public.curriculum_plans where workspace_id=pg_temp.id('school')),'four entering cohorts retained');
select pg_temp.ok((select sum(hours)=3366 from public.curriculum_hours where plan_id=pg_temp.id('cohort2028')),'new cohort curriculum');
select public.save_calendar_changes(pg_temp.id('school'),pg_temp.id('year2'),'[{"kind":"day","date":"2028-03-02","before":null,"value":{"type":"instructional","name":"개학","enabled":true,"weekday":4}}]',pg_temp.base());
select public.publish_school_plan(pg_temp.id('school'),pg_temp.id('year2'),'calendar',1,'2028-03-01','새 학년도 공개');
select pg_temp.ok((select document=(select annual from b_closed) from public.annual_academic_plans where academic_year_id=pg_temp.id('year')),'old annual plan unchanged');
select pg_temp.ok((select jsonb_agg(to_jsonb(p) order by p.course_id)=(select teaching from b_closed) from public.teaching_plans p where academic_year_id=pg_temp.id('year')),'old teaching documents unchanged');
select pg_temp.ok((select jsonb_agg(to_jsonb(p) order by p.id)=(select calendar from b_closed) from public.school_plan_publications p where academic_year_id=pg_temp.id('year')),'old calendar publications unchanged');
select pg_temp.ok((select jsonb_agg(to_jsonb(p) order by p.id)=(select timetable from b_closed) from public.timetable_publications p where academic_year_id=pg_temp.id('year')),'old timetable publications unchanged');
select pg_temp.ok(public.shared_work_year(pg_temp.id('school'),pg_temp.id('year'))->'entries'=(select work from b_closed),'old work retained');
select pg_temp.ok(jsonb_array_length(public.shared_work_year(pg_temp.id('school'),pg_temp.id('year2'))->'entries')=0,'no implicit copying of old work');
reset role;
rollback;
select 'PASS full school B 18 classes, 35 staff, 594 weekly lessons and year transition' result;