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
select jsonb_build_object('schema_version',1,'purpose','','direction','공통 방향','policy','가. 공통 방침 '||minimum::text||chr(10)||'나. 원문 유지','absence_policy','','ai_policy','')
$$;
create function pg_temp.rule_save(expected integer,payload jsonb) returns integer language sql as $$
select public.save_school_assessment_policy(pg_temp.rule_key('school'),pg_temp.rule_key('year'),expected,payload)
$$;
create function pg_temp.rule_read(revision integer default null) returns jsonb language sql as $$
select public.read_school_assessment_policy(pg_temp.rule_key('school'),pg_temp.rule_key('year'),revision)
$$;
set local role authenticated;
select pg_temp.rule_actor('admin');
insert into assessment_rule_test values('school',public.create_school('공통 방침 검증 '||left(gen_random_uuid()::text,8),'서울','중학교'));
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
  perform pg_temp.rule_ok(pg_temp.rule_read()->>'version'='0' and pg_temp.rule_read()->'policy'='null'::jsonb,'initial state is not configured');
  perform pg_temp.rule_ok(pg_temp.rule_save(0,original)=1,'admin saves first version');
  perform pg_temp.rule_ok(pg_temp.rule_save(1,original)=1,'no-op save does not create a version');
  perform pg_temp.rule_actor('teacher');
  perform pg_temp.rule_ok(pg_temp.rule_read()->'policy'=original,'teacher reads current rules');
  begin perform pg_temp.rule_save(1,updated); raise exception 'FAIL teacher writes'; exception when insufficient_privilege then null; end;
  begin perform public.list_school_assessment_policy_versions(pg_temp.rule_key('school'),pg_temp.rule_key('year')); raise exception 'FAIL teacher history list'; exception when insufficient_privilege then null; end;
  perform pg_temp.rule_actor('outsider');
  begin perform pg_temp.rule_read(); raise exception 'FAIL cross-school read'; exception when insufficient_privilege then null; end;
  begin perform pg_temp.rule_save(1,updated); raise exception 'FAIL cross-school save'; exception when insufficient_privilege then null; end;
  perform pg_temp.rule_actor('manager');
  perform pg_temp.rule_ok(pg_temp.rule_save(1,updated)=2,'assigned assessment manager saves');
  begin perform pg_temp.rule_save(1,original); raise exception 'FAIL stale save'; exception when serialization_failure then null; end;
  begin perform pg_temp.rule_save(2,updated||'{"policy":123}');raise exception 'FAIL invalid policy';exception when invalid_parameter_value then null;end;
  begin perform pg_temp.rule_save(2,updated||jsonb_build_object('ai_policy',repeat('가',15001)));raise exception 'FAIL oversized narrative';exception when invalid_parameter_value then null;end;
  begin perform pg_temp.rule_save(2,updated||'{"unexpected":"x"}');raise exception 'FAIL invalid extra field';exception when invalid_parameter_value then null;end;
  perform pg_temp.rule_ok(public.read_school_assessment_rules(pg_temp.rule_key('school'),pg_temp.rule_key('year'),null)->>'version'='0','numeric rule versions independent');
  perform pg_temp.rule_ok(pg_temp.rule_read()->'policy'=updated and pg_temp.rule_read(1)->'policy'=original,'old and current version remain distinct');
  history:=public.list_school_assessment_policy_versions(pg_temp.rule_key('school'),pg_temp.rule_key('year'));
  perform pg_temp.rule_ok(jsonb_array_length(history)=2 and history->0->>'version'='2','ordered history, rejected writes leave no version');
  perform pg_temp.rule_ok(public.read_school_assessment_policy(pg_temp.rule_key('school'),pg_temp.rule_key('next year'),null)->>'version'='0','academic year isolation');
  perform pg_temp.rule_ok(not has_table_privilege('authenticated','private.school_assessment_policy_versions','INSERT'),'no direct write grant');
  perform pg_temp.rule_ok(not has_function_privilege('anon','public.save_school_assessment_policy(uuid,uuid,integer,jsonb)','EXECUTE'),'no anonymous RPC');
end $test$;
reset role;
rollback;
select 'PASS: policy versioning, access isolation, content validation, independent numeric rules' as result;
