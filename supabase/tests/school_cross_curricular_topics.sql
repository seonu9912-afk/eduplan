-- Isolated database only. All fixture data is rolled back.
begin;
create temp table assessment_rule_test(k text primary key,v uuid);
grant all on assessment_rule_test to authenticated;
insert into assessment_rule_test select unnest(array['admin','manager','teacher','outsider']),gen_random_uuid();
insert into auth.users(id,aud,role,email,email_confirmed_at,raw_user_meta_data)
 select v,'authenticated','authenticated',v||'@example.invalid',now(),'{}' from assessment_rule_test;
create function pg_temp.rule_key(k text) returns uuid language sql as $$select v from assessment_rule_test where assessment_rule_test.k=$1$$;
create function pg_temp.rule_actor(k text) returns text language sql as $$select set_config('request.jwt.claim.sub',pg_temp.rule_key(k)::text,true)$$;
create function pg_temp.rule_ok(test boolean,label text) returns void language plpgsql as $$begin if test is distinct from true then raise exception 'FAIL %',label;end if;end$$;
create function pg_temp.rule_payload(minimum numeric) returns jsonb language sql as $$
select jsonb_build_object('schema_version',1,'counting_note','학교 기준 확인','topics',jsonb_build_array(jsonb_build_object('id','123e4567-e89b-42d3-a456-426614174000','name','검증용 주제','active',true,'source_note','가상 기준','targets',jsonb_build_array(jsonb_build_object('grade',1,'minimum_hours',minimum),jsonb_build_object('grade',2,'minimum_hours',null)))))
$$;
create function pg_temp.rule_save(expected integer,payload jsonb) returns integer language sql as $$
select public.save_school_cross_curricular(pg_temp.rule_key('school'),pg_temp.rule_key('year'),expected,payload)
$$;
create function pg_temp.rule_read(revision integer default null) returns jsonb language sql as $$
select public.read_school_cross_curricular(pg_temp.rule_key('school'),pg_temp.rule_key('year'),revision)
$$;
set local role authenticated;
select pg_temp.rule_actor('admin');
insert into assessment_rule_test values('school',public.create_school('공통 양식 검증 '||left(gen_random_uuid()::text,8),'서울','중학교'));
insert into assessment_rule_test values('year',public.ensure_school_year(pg_temp.rule_key('school'),2026));
insert into assessment_rule_test values('next year',public.ensure_school_year(pg_temp.rule_key('school'),2027));
reset role;
insert into public.workspace_members(workspace_id,user_id,role)
 select pg_temp.rule_key('school'),v,'viewer' from assessment_rule_test where k in ('teacher','manager');
insert into public.planning_permissions(workspace_id,user_id,domain,can_edit,version,updated_by,updated_at)
 values(pg_temp.rule_key('school'),pg_temp.rule_key('manager'),'assessment',true,1,pg_temp.rule_key('admin'),now());
set local role authenticated;
select pg_temp.rule_actor('admin');
do $test$
declare original jsonb:=pg_temp.rule_payload(30); updated jsonb:=pg_temp.rule_payload(40); history jsonb;
begin
  perform pg_temp.rule_ok(pg_temp.rule_read()->>'version'='0' and pg_temp.rule_read()->'settings'='null'::jsonb,'initial state is not configured');
  perform pg_temp.rule_ok(pg_temp.rule_save(0,original)=1,'admin saves first version');
  perform pg_temp.rule_ok(pg_temp.rule_save(1,original)=1,'no-op save does not create a version');
  perform pg_temp.rule_actor('teacher');
  perform pg_temp.rule_ok(pg_temp.rule_read()->'settings'=original,'teacher reads current rules');
  begin perform pg_temp.rule_save(1,updated); raise exception 'FAIL teacher writes'; exception when insufficient_privilege then null; end;
  begin perform public.list_school_cross_curricular_versions(pg_temp.rule_key('school'),pg_temp.rule_key('year')); raise exception 'FAIL teacher history list'; exception when insufficient_privilege then null; end;
  perform pg_temp.rule_actor('outsider');
  begin perform pg_temp.rule_read(); raise exception 'FAIL cross-school read'; exception when insufficient_privilege then null; end;
  begin perform pg_temp.rule_save(1,updated); raise exception 'FAIL cross-school save'; exception when insufficient_privilege then null; end;
  perform pg_temp.rule_actor('manager');
  perform pg_temp.rule_ok(pg_temp.rule_save(1,updated)=2,'assigned assessment manager saves');
  begin perform pg_temp.rule_save(1,original); raise exception 'FAIL stale save'; exception when serialization_failure then null; end;
  begin perform pg_temp.rule_save(2,jsonb_set(updated,'{topics,0,targets,1,grade}','1'));raise exception 'FAIL duplicate grade';exception when invalid_parameter_value then null;end;
  begin perform pg_temp.rule_save(2,jsonb_set(updated,'{topics,0,name}','"   "'));raise exception 'FAIL empty topic';exception when invalid_parameter_value then null;end;
  begin perform pg_temp.rule_save(2,jsonb_set(updated,'{topics}','[]'));raise exception 'FAIL deleting saved topic';exception when invalid_parameter_value then null;end;
  perform pg_temp.rule_ok(pg_temp.rule_read()->'settings'=updated and pg_temp.rule_read(1)->'settings'=original,'old version preserved');
  history:=public.list_school_cross_curricular_versions(pg_temp.rule_key('school'),pg_temp.rule_key('year'));
  perform pg_temp.rule_ok(jsonb_array_length(history)=2,'rejected writes create no version');
  perform pg_temp.rule_ok(public.read_school_cross_curricular(pg_temp.rule_key('school'),pg_temp.rule_key('next year'),null)->>'version'='0','year isolation');
  perform pg_temp.rule_ok(pg_temp.rule_save(2,jsonb_set(updated,'{topics,0,active}','false'))=3,'retire topic');
  perform pg_temp.rule_ok(pg_temp.rule_read()->'settings'->'topics'->0->>'active'='false' and pg_temp.rule_read(2)->'settings'=updated,'retired ID preserved');
  perform pg_temp.rule_ok(not has_table_privilege('authenticated','private.school_cross_curricular_versions','INSERT'),'no direct write grant');
  perform pg_temp.rule_ok(not has_function_privilege('anon','public.save_school_cross_curricular(uuid,uuid,integer,jsonb)','EXECUTE'),'no anonymous RPC');
end $test$;
reset role;
rollback;
select 'PASS: cross-curricular targets, permissions, CAS, history, retirement, year isolation' as result;
