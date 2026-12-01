-- Synthetic partial curriculum, not an approved full national curriculum.
-- Isolated acceptance DB only. All rows roll back.
begin;
CREATE OR REPLACE FUNCTION private.school_curriculum_publications(target uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select coalesce(jsonb_agg(to_jsonb(rows) order by rows.cohort_year desc,rows.applied_on desc,
    rows.confirmed_at desc,rows.version desc,rows.id),'[]')
  from (
    select s.id,p.cohort_year,s.confirmed_at,s.version,s.hours,s.starts_on,s.change_note,s.subject_names,
      p.unit,s.document as design,
      coalesce(s.starts_on,(s.confirmed_at at time zone 'Asia/Seoul')::date) applied_on
    from public.curriculum_design_snapshots s
    join public.curriculum_plans p on p.id=s.plan_id and p.workspace_id=s.workspace_id
    where s.workspace_id=target and private.workspace_role(target) is not null
      and (s.starts_on is null or s.starts_on<=(now() at time zone 'Asia/Seoul')::date)
  ) rows
$function$
;
create temp table c_test(k text primary key,v uuid);
grant all on c_test to authenticated;
create function pg_temp.ck(k text) returns uuid language sql as $$select v from c_test where c_test.k=$1$$;
create function pg_temp.ok(v boolean,label text) returns void language plpgsql as $$begin if v is distinct from true then raise exception 'FAIL %',label; end if; end$$;
insert into c_test values('admin',gen_random_uuid()),('viewer',gen_random_uuid());
insert into auth.users(id,aud,role,email,email_confirmed_at,raw_user_meta_data)
select v,'authenticated','authenticated',v||'@example.invalid',now(),'{"display_name":"가상 교육과정 안정화"}' from c_test;
set local role authenticated;
select set_config('request.jwt.claim.sub',pg_temp.ck('admin')::text,true);
insert into c_test values('school',public.create_school('가상 교육과정 A '||left(gen_random_uuid()::text,8),'부산','중학교'));
select public.save_planning_permission(pg_temp.ck('school'),pg_temp.ck('admin'),'curriculum',true,0);
insert into c_test values('year',public.save_academic_year(pg_temp.ck('school'),2027,0,'[{"start_date":"2027-03-02","end_date":"2027-07-20"},{"start_date":"2027-08-23","end_date":"2028-02-29"}]',array[2,2,2]));
with g as (insert into public.subject_groups(workspace_id,name) select pg_temp.ck('school'),name from unnest(array['국어','창의적 체험활동','선택','자유학기활동','학교자율시간']) name returning id,name)
insert into c_test select name,id from g;
with s as (insert into public.subjects(workspace_id,group_id,name)
select pg_temp.ck('school'),pg_temp.ck(grp),name from (values ('국어','국어'),('창의적 체험활동','동아리'),('선택','목공'),('선택','재봉'),('자유학기활동','주제선택'),('학교자율시간','지역탐구')) t(grp,name) returning id,name)
insert into c_test select 's:'||name,id from s;
with p as (insert into public.curriculum_plans(workspace_id,cohort_year) select pg_temp.ck('school'),y from generate_series(2025,2027) y returning id,cohort_year)
insert into c_test select 'p:'||cohort_year,id from p;
do $scenario$
declare cohort int; pid uuid; doc jsonb; cells jsonb; result jsonb; offset_hours int; saved_count int;
begin
  for cohort in 2025..2027 loop
    pid:=pg_temp.ck('p:'||cohort); offset_hours:=2027-cohort;
    select jsonb_agg(jsonb_build_object('subjectId',pg_temp.ck('s:'||subject),'grade',g,'semester',s,'weekly',w,'manual',m,'adjustments',case when adj=0 then '[]'::jsonb else jsonb_build_array(jsonb_build_object('id','free-transfer','kind','자유학기 이관','hours',adj)) end))
    into cells from (
      select '국어' subject,g,s,case when g=1 and s=1 then 5 else 4 end w,case when s=1 then offset_hours else 0 end m,case when g=1 and s=2 then -16 else 0 end adj from generate_series(1,3) g cross join generate_series(1,2) s
      union all select '동아리',g,s,0,case when s=1 then 34 else 22 end,0 from generate_series(1,3) g cross join generate_series(1,2) s
      union all values ('목공',1,2,0,32,0),('재봉',1,2,0,32,0),('주제선택',1,2,0,16,0),('지역탐구',2,1,0,16,0)
    ) rows;
    doc:=jsonb_build_object('format','eduplan-curriculum-v2','cohortYear',cohort,'weeks',jsonb_build_object((cohort)::text,jsonb_build_object('count',16,'status','confirmed'),(cohort+1)::text,jsonb_build_object('count',16,'status','confirmed'),(cohort+2)::text,jsonb_build_object('count',16,'status','confirmed')),
      'termWeeks',jsonb_build_object(cohort||':1',jsonb_build_object('count',17,'status','confirmed'),(cohort+1)||':1',jsonb_build_object('count',17,'status','confirmed'),(cohort+2)||':1',jsonb_build_object('count',17,'status','confirmed')),
      'cells',cells,'choiceSets',jsonb_build_array(jsonb_build_object('id',gen_random_uuid(),'name','목공 또는 재봉','grade',1,'semester',2,'subjectIds',jsonb_build_array(pg_temp.ck('s:목공'),pg_temp.ck('s:재봉')),'requiredCount',1)));
    perform pg_temp.ok((public.curriculum_design_acquire(pid,false)->>'acquired')::boolean,'edit lease acquired');
    result:=public.curriculum_design_save(pid,1,0,doc);
    perform pg_temp.ok((result->>'documentVersion')::int=1,'saved document version');
    perform pg_temp.ok((select sum(hours) from public.curriculum_hours where plan_id=pid)=661+3*offset_hours,'independent raw cohort total');
    perform pg_temp.ok((select hours from public.curriculum_hours where plan_id=pid and subject_id=pg_temp.ck('s:국어') and grade=1 and semester=2)=48,'free semester 64-16=48');
    perform pg_temp.ok((select hours from public.curriculum_hours where plan_id=pid and subject_id=pg_temp.ck('s:동아리') and grade=1 and semester=1)=34,'fixed creative hours');
    perform pg_temp.ok((select document from public.curriculum_design_documents where plan_id=pid)=doc,'full document preserved');
    begin
      perform public.curriculum_design_save(pid,2,1,jsonb_set(doc,'{choiceSets}',(doc->'choiceSets')||jsonb_build_array((doc->'choiceSets'->0)||jsonb_build_object('id',gen_random_uuid()))));
      raise exception 'FAIL duplicate choice unexpectedly accepted';
    exception when raise_exception then if sqlerrm not like '선택과목군에 같은 학기 과목이 중복%' then raise; end if; end;
    perform pg_temp.ok((select sum(hours) from public.curriculum_hours where plan_id=pid)=661+3*offset_hours,'rejected choice preserves data');
    perform public.curriculum_design_confirm_version(pid,2,1);
    perform pg_temp.ok((select count(*) from public.curriculum_design_snapshots where plan_id=pid)=1,'confirmed snapshot');
  end loop;
  perform pg_temp.ok((select sum(h.hours) from public.curriculum_hours h join public.curriculum_plans p on p.id=h.plan_id where p.workspace_id=pg_temp.ck('school') and p.cohort_year=2027-h.grade+1)=664,'2027 annual raw hours use three distinct cohorts');
end $scenario$;
-- Revise only the current cohort during term and verify both historical snapshots.
do $revision$
declare p uuid:=pg_temp.ck('p:2027'); old_doc jsonb; new_doc jsonb; prior jsonb; old_id uuid; new_id uuid; i int;
begin
 select document into old_doc from public.curriculum_design_documents where plan_id=p;
 select id,to_jsonb(s) into old_id,prior from public.curriculum_design_snapshots s where plan_id=p;
 perform pg_temp.ok((public.curriculum_design_acquire(p,false)->>'acquired')::boolean,'reacquire edit lease');
 select ordinality::int-1 into i from jsonb_array_elements(old_doc->'cells') with ordinality a(c,ordinality) where c->>'subjectId'=pg_temp.ck('s:국어')::text and c->>'grade'='1' and c->>'semester'='2';
 new_doc:=jsonb_set(old_doc,array['cells',i::text,'manual'],'2');
 perform pg_temp.ok((public.curriculum_design_save(p,2,1,new_doc)->>'documentVersion')::int=2,'midyear change saved');
 perform pg_temp.ok((select hours=50 from public.curriculum_hours where plan_id=p and subject_id=pg_temp.ck('s:국어') and grade=1 and semester=2),'48 to 50 hours');
 perform pg_temp.ok((select to_jsonb(s)=prior from public.curriculum_design_snapshots s where id=old_id),'old confirmation immutable after draft edit');
 begin
   perform public.publish_curriculum_from(p,2,1,'2027-08-23','오래된 검토본');
   raise exception 'FAIL stale publication accepted';
 exception when raise_exception then if sqlerrm not like '검토한 편성표가 변경%' then raise; end if; end;
 new_id:=(public.publish_curriculum_from(p,3,2,'2027-08-23','2학기 변경')->>'id')::uuid;
 perform pg_temp.ok((select starts_on='2027-08-23'::date and document=new_doc from public.curriculum_design_snapshots where id=new_id),'new effective snapshot');
 perform pg_temp.ok((select to_jsonb(s)=prior from public.curriculum_design_snapshots s where id=old_id),'old snapshot immutable after new publication');
 perform pg_temp.ok((select sum(hours)=664 from public.curriculum_hours where plan_id=pg_temp.ck('p:2026')),'other cohort unchanged');
 perform pg_temp.ok((select sum(hours)=667 from public.curriculum_hours where plan_id=pg_temp.ck('p:2025')),'oldest cohort unchanged');
end $revision$;
reset role;
insert into public.workspace_members(workspace_id,user_id,role) values(pg_temp.ck('school'),pg_temp.ck('viewer'),'viewer');
set local role authenticated;
select set_config('request.jwt.claim.sub',pg_temp.ck('viewer')::text,true);
do $$begin
  begin perform public.curriculum_design_acquire(pg_temp.ck('p:2027'),false); raise exception 'FAIL viewer acquired lease'; exception when insufficient_privilege then null; end;
end$$;
-- The ordinary school member needs the immutable public design, not the working draft.
select pg_temp.ok((select count(*)=3 from jsonb_array_elements(public.school_curriculum_publications(pg_temp.ck('school')))),'viewer receives only active confirmations');
select pg_temp.ok((select bool_and(p->'design'->>'format'='eduplan-curriculum-v2' and p->>'unit'='hours' and jsonb_array_length(p->'design'->'choiceSets')=1) from jsonb_array_elements(public.school_curriculum_publications(pg_temp.ck('school'))) p),'public design and unit preserved');
select pg_temp.ok((select bool_and((p->'design'->'cells') is not null and jsonb_array_length(p->'design'->'cells')>0) from jsonb_array_elements(public.school_curriculum_publications(pg_temp.ck('school'))) p),'public cell data preserved');
reset role;
rollback;
select 'PASS: three cohort curricula, term weeks, free transfer, fixed creative, choice validation, snapshot, annual composition and access; rolled back' as result;
