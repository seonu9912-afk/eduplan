-- Run on acceptance only. All synthetic rows are discarded with the transaction.
begin;
create temp table field_test(key text primary key,id uuid);
grant all on field_test to authenticated;
insert into field_test select unnest(array['admin','manager','teacher','outsider','field-a','field-b','item']),gen_random_uuid();
insert into auth.users(id,aud,role,email,email_confirmed_at,raw_user_meta_data)
 select id,'authenticated','authenticated',id||'@example.invalid',now(),'{}' from field_test where key in ('admin','manager','teacher','outsider');
create function pg_temp.field_id(k text) returns uuid language sql as $$ select id from field_test where key=k $$;
create function pg_temp.actor(k text) returns text language sql as $$select set_config('request.jwt.claim.sub',pg_temp.field_id(k)::text,true)$$;
create function pg_temp.assert_ok(candidate boolean,label text) returns void language plpgsql as $$begin if candidate is distinct from true then raise exception 'FAIL: %',label;end if;end$$;
set local role authenticated;
select pg_temp.actor('admin');
insert into field_test values('school',public.create_school('평가 추가 항목 검증 '||left(gen_random_uuid()::text,8),'부산','중학교'));
insert into field_test values('year',public.save_academic_year(pg_temp.field_id('school'),2026,0,
 '[{"start_date":"2026-03-01","end_date":"2026-07-31"},{"start_date":"2026-08-01","end_date":"2027-02-28"}]',array[1,1,1]));
insert into field_test select 'class',id from public.classes where academic_year_id=pg_temp.field_id('year') and grade=1;
reset role;
insert into public.workspace_members(workspace_id,user_id,role)
 select pg_temp.field_id('school'),id,'viewer' from field_test where key in ('teacher','manager');
insert into public.planning_permissions(workspace_id,user_id,domain,can_edit,version,updated_by,updated_at)
 values(pg_temp.field_id('school'),pg_temp.field_id('manager'),'assessment',true,1,pg_temp.field_id('admin'),now()),
       (pg_temp.field_id('school'),pg_temp.field_id('admin'),'assessment',true,1,pg_temp.field_id('admin'),now());
create function pg_temp.plan(title text,source_id uuid default null) returns uuid language sql as $$
 select public.save_teaching_course(pg_temp.field_id('school'),null,0,
  jsonb_build_object('workspace_id',pg_temp.field_id('school'),'academic_year_id',pg_temp.field_id('year'),'grade',1,'semester',0,
   'class_ids',jsonb_build_array(pg_temp.field_id('class')),'subject_id',null,'subject_name',title,'teacher_name','가상 관리자','link_reason','합성 전용 과목','visibility','private','manual_hours',null,'plan_scope','separate','copy_scope','assessment'),source_id)
$$;
create function pg_temp.settings(fields jsonb) returns jsonb language sql as $$
 select jsonb_build_object('schema_version',1,'templates','[]'::jsonb,'distributions','[]'::jsonb,'weekPlans','[]'::jsonb,'assessmentFields',fields)
$$;
create function pg_temp.save_fields(expected integer,fields jsonb) returns integer language sql as $$
 select public.save_teaching_template_catalog(pg_temp.field_id('school'),pg_temp.field_id('year'),expected,pg_temp.settings(fields))
$$;
set local role authenticated;
select pg_temp.actor('admin');
do $test$
declare
 a jsonb:=jsonb_build_object('id',pg_temp.field_id('field-a'),'name','피드백 방법');
 b jsonb:=jsonb_build_object('id',pg_temp.field_id('field-b'),'name','평가 유의사항');
 first_format jsonb:=jsonb_build_array(a,b);
 revised_format jsonb:=jsonb_build_array(b,a||'{"name":"피드백 계획"}');
 legacy uuid:=pg_temp.plan('국어 기존 평가 검증');
 existing uuid;
 next_plan uuid;
 copied uuid;
 doc jsonb;
 item jsonb;
 version integer;
begin
 perform pg_temp.actor('teacher');
 begin perform pg_temp.save_fields(0,first_format);raise exception 'FAIL teacher changed catalog';exception when insufficient_privilege then null;end;
 perform pg_temp.actor('outsider');
 begin perform public.read_teaching_template_catalog(pg_temp.field_id('school'),pg_temp.field_id('year'));raise exception 'FAIL outsider read';exception when insufficient_privilege then null;end;
 perform pg_temp.actor('manager');
 begin perform pg_temp.save_fields(0,jsonb_build_array(a||'{"name":"반영 비율"}'));raise exception 'FAIL reserved field';exception when invalid_parameter_value then null;end;
 begin perform pg_temp.save_fields(0,jsonb_build_array(a,b||'{"name":"피 드 백 방법"}'));raise exception 'FAIL duplicate field';exception when invalid_parameter_value then null;end;
 perform pg_temp.assert_ok(pg_temp.save_fields(0,first_format)=1,'manager saves catalog');
 perform pg_temp.actor('admin');
 select document into doc from public.teaching_plans where course_id=legacy;
 perform pg_temp.assert_ok(not (doc#>'{evaluations,0}' ? 'school_fields'),'existing plan unchanged');
 existing:=pg_temp.plan('국어 새 평가 검증');
 select document into doc from public.teaching_plans where course_id=existing;
 perform pg_temp.assert_ok(doc#>'{evaluations,0,school_fields}'=first_format and doc#>'{evaluations,1,school_fields}'=first_format,'both terms retain ordered first format');
 item:=jsonb_build_object('id',pg_temp.field_id('item'),'type','수행평가','name','감상 발표','element','','standard_ids','[]'::jsonb,'method','','period','9~10월','start','','end','','count',null,'ratio',40,'points',null,'rubric','[]'::jsonb,'notes','',
  'school_values',jsonb_build_object(pg_temp.field_id('field-a')::text,'개별 피드백'));
 doc:=jsonb_set(doc,'{evaluations,0,items}',jsonb_build_array(item));
 select c.version into version from public.teaching_courses c where id=existing;
 perform public.save_teaching_plan(existing,version,doc);
 select document into doc from public.teaching_plans where course_id=existing;
 perform pg_temp.assert_ok(doc#>>array['evaluations','0','items','0','school_values',pg_temp.field_id('field-a')::text]='개별 피드백','author input persists');
 select c.version into version from public.teaching_courses c where id=existing;
 begin perform public.save_teaching_plan(existing,version,jsonb_set(doc,'{evaluations,0,school_fields}',revised_format));raise exception 'FAIL immutable format';exception when invalid_parameter_value then null;end;
 begin perform public.save_teaching_plan(existing,version,jsonb_set(doc,'{evaluations,0,items,0,school_values}',jsonb_build_object(gen_random_uuid()::text,'잘못된 열')));raise exception 'FAIL unknown field';exception when invalid_parameter_value then null;end;
 perform pg_temp.assert_ok(pg_temp.save_fields(1,revised_format)=2,'rename and reorder saved separately');
 next_plan:=pg_temp.plan('국어 다음 평가 검증');
 copied:=pg_temp.plan('국어 평가 복사 검증',existing);
 perform pg_temp.assert_ok((select document#>'{evaluations,0,school_fields}'=revised_format from public.teaching_plans where course_id=next_plan),'new plans have new version');
 perform pg_temp.assert_ok((select document#>'{evaluations,0,school_fields}'=first_format from public.teaching_plans where course_id=copied),'copy preserves written assessment and format');
 perform pg_temp.assert_ok((select document#>'{evaluations,0,school_fields}'=first_format from public.teaching_plans where course_id=existing),'renaming settings never alters existing plan');
 perform pg_temp.assert_ok((public.read_teaching_template_catalog(pg_temp.field_id('school'),pg_temp.field_id('year'),1)->'settings'->'assessmentFields')=first_format,'original catalog version preserved');
end $test$;
reset role;
rollback;
select 'PASS: assessment field settings, access, ordered snapshots, persistence, safe copies' as result;
