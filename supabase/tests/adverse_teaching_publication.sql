begin;
create temporary table teach_test(k text primary key,v uuid);grant all on teach_test to authenticated;
create function pg_temp.ok(v boolean,label text) returns void language plpgsql as $$begin if v is distinct from true then raise exception 'FAIL: %',label;end if;end$$;
create function pg_temp.denied(s text) returns void language plpgsql as $$begin begin execute s;exception when insufficient_privilege or check_violation or raise_exception then return;end;raise exception 'FAIL: unexpectedly allowed %',s;end$$;
insert into teach_test select k,gen_random_uuid() from unnest(array['admin','teacher','colleague','viewer','outsider','standard']) k;
insert into auth.users(id,aud,role,email,email_confirmed_at,raw_user_meta_data) select v,'authenticated','authenticated',v||'@example.test',now(),'{}' from teach_test where k in('admin','teacher','colleague','viewer','outsider');
set local role authenticated;
select set_config('request.jwt.claim.sub',(select v::text from teach_test where k='admin'),true);
insert into teach_test values('school',public.create_school('수업 모듈 검증','서울','중학교'));
insert into teach_test values('year',public.save_academic_year((select v from teach_test where k='school'),2026,0,'[{"start_date":"2026-03-01","end_date":"2026-07-20"},{"start_date":"2026-08-17","end_date":"2027-02-28"}]',array[0,2,0]));
reset role;
insert into public.workspace_members(workspace_id,user_id,role) select (select v from teach_test where k='school'),v,case when k='viewer' then 'viewer' else 'editor' end from teach_test where k in('teacher','colleague','viewer');
-- Course creation and common-source editing now require explicit planning permissions.
insert into public.planning_permissions(workspace_id,user_id,domain,can_edit,version,updated_by,updated_at)
select school.v, actor.v, domain, true, 1, admin.v, now() from teach_test school cross join teach_test actor cross join teach_test admin
cross join lateral unnest(case when actor.k='admin' then array['assessment','curriculum','calendar','staffing','timetable'] else array['assessment'] end) domain
where school.k='school' and admin.k='admin' and actor.k in ('admin','teacher') on conflict(workspace_id,user_id,domain) do update set can_edit=true;
set local role authenticated;
select set_config('request.jwt.claim.sub',(select v::text from teach_test where k='teacher'),true);
create temporary table teach_settings as select jsonb_build_object('workspace_id',(select v from teach_test where k='school'),'academic_year_id',(select v from teach_test where k='year'),'grade',2,'semester',1,'subject_id',null,'subject_name','국어','teacher_name','가상 교사','link_reason','격리 테스트용 특색 과목 및 교원 미연결','visibility','private','manual_hours',34,'class_ids',(select jsonb_agg(id) from public.classes where academic_year_id=(select v from teach_test where k='year'))) value;
insert into teach_test values('course',public.save_teaching_course((select v from teach_test where k='school'),null,0,(select value from teach_settings),null));
select pg_temp.ok((select count(*)=2 from public.teaching_course_classes where course_id=(select v from teach_test where k='course')),'multiple classes share one course');
insert into public.achievement_standards(id,workspace_id,curriculum_version,school_type,subject,grade_band,code,content) values((select v from teach_test where k='standard'),(select v from teach_test where k='school'),'2022 개정','중학교','국어','1~3학년','TEST-ONLY','공식 성취기준이 아닌 테스트 자료');
create temporary table teach_doc as select jsonb_set(document,'{units}',jsonb_build_array(jsonb_build_object('id',gen_random_uuid(),'period','3월','start','2026-03-02','end','2026-03-31','title','검증 단원','content','내용','standard_ids',jsonb_build_array((select v from teach_test where k='standard')),'lessons',34,'method','','alignment','','note',''))) value from public.teaching_plans where course_id=(select v from teach_test where k='course');
select pg_temp.ok(public.save_teaching_plan((select v from teach_test where k='course'),1,(select value from teach_doc),false)=2,'teacher saves incomplete draft');
select pg_temp.ok((select count(*)=1 from public.teaching_standard_links where course_id=(select v from teach_test where k='course')),'FK standard links stored');
select pg_temp.ok((select count(*)=2 from public.teaching_plan_versions where course_id=(select v from teach_test where k='course')),'creation and draft revisions');
select set_config('request.jwt.claim.sub',(select v::text from teach_test where k='admin'),true);
select pg_temp.ok((select count(*)=0 from public.teaching_courses where id=(select v from teach_test where k='course')),'admin cannot read private teacher course');
select pg_temp.denied(format('select public.save_teaching_plan(%L,2,%L,false)',(select v from teach_test where k='course'),(select value from teach_doc)));
select set_config('request.jwt.claim.sub',(select v::text from teach_test where k='colleague'),true);
select pg_temp.ok((select count(*)=0 from public.teaching_plan_versions where course_id=(select v from teach_test where k='course')),'colleague cannot read private history');
select set_config('request.jwt.claim.sub',(select v::text from teach_test where k='teacher'),true);
select public.save_teaching_course((select v from teach_test where k='school'),(select v from teach_test where k='course'),2,jsonb_set((select value from teach_settings),'{visibility}','"workspace"'),null);
select set_config('request.jwt.claim.sub',(select v::text from teach_test where k='colleague'),true);
select pg_temp.ok((select count(*)=0 from public.teaching_courses where id=(select v from teach_test where k='course')),'unassigned colleague cannot read a working draft');
select pg_temp.denied(format('select public.save_teaching_plan(%L,3,%L,false)',(select v from teach_test where k='course'),(select value from teach_doc)));
select set_config('request.jwt.claim.sub',(select v::text from teach_test where k='admin'),true);
select pg_temp.ok(public.save_teaching_plan((select v from teach_test where k='course'),3,jsonb_set((select value from teach_doc),'{lesson_status}','"확정"'),true)=4,'admin edits shared plan');
select pg_temp.denied(format('select public.save_teaching_plan(%L,3,%L,false)',(select v from teach_test where k='course'),(select value from teach_doc)));
select pg_temp.ok(public.save_teaching_plan((select v from teach_test where k='course'),4,jsonb_set(jsonb_set((select value from teach_doc),'{lesson_status}','"확정"'),'{units,0,title}','"수정 단원"'),false)=5,'confirmed edit stored as new revision');
select pg_temp.ok((select document->>'lesson_status'='작성 중' from public.teaching_plans where course_id=(select v from teach_test where k='course')),'confirmed content edit resets draft');
select pg_temp.ok(public.restore_teaching_plan((select v from teach_test where k='course'),5,4)=6,'restore creates revision');
select pg_temp.ok((select document->'units'->0->>'title'='검증 단원' from public.teaching_plans where course_id=(select v from teach_test where k='course')),'restored content retained');
select pg_temp.ok(public.refresh_teaching_reference((select v from teach_test where k='course'),6)=7,'reference refresh');
select pg_temp.ok((select document->'units'->0->>'title'='검증 단원' from public.teaching_plans where course_id=(select v from teach_test where k='course')),'reference refresh does not alter content');
-- Effective release ordering, draft isolation and restore.
do $pub$
declare cid uuid:=(select v from teach_test where k='course'); school uuid:=(select v from teach_test where k='school'); yr uuid:=(select v from teach_test where k='year'); doc jsonb; first_pub jsonb; previous jsonb; new_doc jsonb; current_doc jsonb; applied date:=(now() at time zone 'Asia/Seoul')::date;
begin
 select document into doc from public.teaching_plans where course_id=cid;
 doc:=jsonb_set(doc,'{lesson_status}','"확정"');
 -- This scenario requires the fixture academic year to contain today's date.
 if applied not between '2026-03-01'::date and '2027-02-28'::date then raise exception 'Fixture date outside 2026 academic year; update fixture dates'; end if;
 perform pg_temp.ok(public.publish_teaching_from(cid,7,doc,applied,'현행 공개')=8,'current dated release');
 select to_jsonb(v) into previous from public.teaching_plan_versions v where course_id=cid and version=8;
 select p into first_pub from jsonb_array_elements(public.school_teaching_publications(school,yr)) p where p->>'course_id'=cid::text;
 perform pg_temp.ok(first_pub->>'version'='8','same effective date newer version visible');
 new_doc:=jsonb_set(doc,'{units,0,title}','"새 단원"');
 perform pg_temp.ok(public.save_teaching_plan(cid,8,new_doc,false)=9,'draft revised after publish');
 perform pg_temp.ok((select p->'units'=first_pub->'units' from jsonb_array_elements(public.school_teaching_publications(school,yr)) p where p->>'course_id'=cid::text),'draft leaves publication');
 begin
  perform public.restore_teaching_plan(cid,8,8);
  raise exception 'FAIL stale restore';
 exception when raise_exception then if sqlerrm not like '계획이 변경되었거나%' then raise; end if; end;
 perform pg_temp.ok(public.restore_teaching_plan(cid,9,8)=10,'restore creates new draft version');
 perform pg_temp.ok((select document->>'lesson_status'='작성 중' and document#>>'{units,0,title}'=doc#>>'{units,0,title}' from public.teaching_plans where course_id=cid),'restored content not automatically confirmed');
 perform pg_temp.ok((select to_jsonb(v)=previous from public.teaching_plan_versions v where course_id=cid and version=8),'published revision immutable');
 current_doc:=jsonb_set(jsonb_set(doc,'{lesson_status}','"확정"'),'{units,0,title}','"과거 적용 단원"');
 perform pg_temp.ok(public.publish_teaching_from(cid,10,current_doc,'2026-03-01','소급 적용')=11,'backdated release stored');
 if applied>'2026-03-01'::date then
  perform pg_temp.ok((select p->>'version'='8' from jsonb_array_elements(public.school_teaching_publications(school,yr)) p where p->>'course_id'=cid::text),'later effective date wins over backdated newer version');
 end if;
 if applied<'2027-02-28'::date then
  current_doc:=jsonb_set(current_doc,'{units,0,title}','"다음 적용 단원"');
  perform pg_temp.ok(public.publish_teaching_from(cid,11,current_doc,'2027-02-28','미래 적용')=12,'future release saved');
  perform pg_temp.ok((select p->>'version'=case when applied>'2026-03-01'::date then '8' else '11' end from jsonb_array_elements(public.school_teaching_publications(school,yr)) p where p->>'course_id'=cid::text),'future release hidden before effective date');
 end if;
 perform pg_temp.ok((select to_jsonb(v)=previous from public.teaching_plan_versions v where course_id=cid and version=8),'earlier release retained');
end $pub$;
rollback;
select 'PASS teaching publication and restore lifecycle' as result;