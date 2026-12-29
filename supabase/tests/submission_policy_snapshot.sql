-- Isolated database; every fixture rolled back.
begin;
create temp table assessment_submit_test(k text primary key,v uuid);
grant all on assessment_submit_test to authenticated;
insert into assessment_submit_test values('admin',gen_random_uuid());
insert into auth.users(id,aud,role,email,email_confirmed_at,raw_user_meta_data)
 select v,'authenticated','authenticated',v||'@example.invalid',now(),'{}' from assessment_submit_test;
create function pg_temp.as_key(k text) returns uuid language sql as $$select v from assessment_submit_test where assessment_submit_test.k=$1$$;
create function pg_temp.as_ok(test boolean,label text) returns void language plpgsql as $$begin if test is distinct from true then raise exception 'FAIL %',label;end if;end$$;
create function pg_temp.as_rule(minimum numeric) returns jsonb language sql as $$
select jsonb_build_object('schema_version',1,'performance_minimum',30,'written_rule',jsonb_build_object('minimum',minimum,'basis','semester_total','include_performance',false,'exempt_without_exam',false),'achievement_profiles','[]'::jsonb,'basic_score_policy','unspecified','basic_score_note','','additional_note','')
$$;
create function pg_temp.as_item(kind text,weight numeric,wp numeric) returns jsonb language sql as $$
select jsonb_build_object('id',gen_random_uuid(),'type',kind,'name',kind,'element','검증','standard_ids','[]'::jsonb,'method','검증','period','9월','start','','end','','count',1,'ratio',weight,'points',100,'written_points',wp,'rubric','[]'::jsonb,'notes','')
$$;
create function pg_temp.as_doc(items jsonb,mode text default 'weighted') returns jsonb language sql as $$
select jsonb_build_object('lesson_status','작성 중','units','[]'::jsonb,'evaluations',jsonb_build_array(jsonb_build_object('semester',2,'mode',mode,'status','작성 중','notes','','items',items)))
$$;
set local role authenticated;
select set_config('request.jwt.claim.sub',pg_temp.as_key('admin')::text,true);
insert into assessment_submit_test values('school',public.create_school('평가 제출 검증 '||left(gen_random_uuid()::text,8),'서울','중학교'));
insert into assessment_submit_test values('year',public.ensure_school_year(pg_temp.as_key('school'),2026));
reset role;
insert into public.planning_permissions(workspace_id,user_id,domain,can_edit,version,updated_by,updated_at)
 values(pg_temp.as_key('school'),pg_temp.as_key('admin'),'assessment',true,1,pg_temp.as_key('admin'),now()) on conflict(workspace_id,user_id,domain) do update set can_edit=true;
set local role authenticated;
select public.save_school_assessment_rules(pg_temp.as_key('school'),pg_temp.as_key('year'),0,pg_temp.as_rule(16));
insert into assessment_submit_test values('course',public.save_teaching_course(pg_temp.as_key('school'),null,0,jsonb_build_object('workspace_id',pg_temp.as_key('school'),'academic_year_id',pg_temp.as_key('year'),'grade',2,'semester',2,'subject_id',null,'subject_name','국어','teacher_name','가상 교사','visibility','private','manual_hours',68,'class_ids','[]'::jsonb,'link_reason','격리 검증 전용'),null));
create function pg_temp.policy_payload(label text) returns jsonb language sql as $$
select jsonb_build_object('schema_version',1,'purpose','공통 목적 '||label,'direction','','policy','방침 '||label||chr(10)||'원문','absence_policy','','ai_policy','AI '||label)
$$;
do $test$
declare cid uuid:=pg_temp.as_key('course'); school_id uuid:=pg_temp.as_key('school'); yr uuid:=pg_temp.as_key('year');
doc jsonb; v integer; s0 uuid; s1 uuid; s2 uuid; lesson_id uuid; result jsonb; p1 jsonb:=pg_temp.policy_payload('첫 버전');p2 jsonb:=pg_temp.policy_payload('두 번째 버전');
begin
  doc:=pg_temp.as_doc(jsonb_build_array(pg_temp.as_item('정기시험',40,40),pg_temp.as_item('수행평가',60,null)));
  doc:=jsonb_set(doc,'{units}',jsonb_build_array(jsonb_build_object('id',gen_random_uuid(),'period','9월','start','','end','','title','검증 단원','content','','standard_ids','[]'::jsonb,'lessons',null,'method','','alignment','','note','')));
  v:=public.save_teaching_plan(cid,1,doc,false);
  result:=public.submit_teaching_version(cid,v,array['assessment_2','lesson']);s0:=(result->>0)::uuid;lesson_id:=(result->>1)::uuid;
  perform pg_temp.as_ok(public.read_teaching_submission(s0)->>'assessment_policy_version'='0' and public.read_teaching_submission(s0)->'assessment_policy_snapshot'='null'::jsonb,'unconfigured submission pins zero');
  perform pg_temp.as_ok(public.read_teaching_submission(lesson_id)->'assessment_policy_version'='null'::jsonb,'lesson excludes policy');
  perform public.change_teaching_submission(s0,'submitted','withdrawn','');
  perform pg_temp.as_ok(public.save_school_assessment_policy(school_id,yr,0,p1)=1,'save first policy');
  result:=public.submit_teaching_version(cid,v,array['assessment_2']);s1:=(result->>0)::uuid;
  perform pg_temp.as_ok(public.read_teaching_submission(s1)->>'assessment_policy_version'='1' and public.read_teaching_submission(s1)->'assessment_policy_snapshot'=p1,'first version and exact text pinned');
  perform pg_temp.as_ok(public.save_school_assessment_policy(school_id,yr,1,p2)=2,'update policy');
  perform pg_temp.as_ok(public.read_teaching_submission(s1)->'assessment_policy_snapshot'=p1,'old submission unchanged after policy update');
  perform pg_temp.as_ok(public.read_teaching_submission(s0)->'assessment_policy_snapshot'='null'::jsonb,'old unconfigured submission not backfilled');
  perform public.change_teaching_submission(s1,'submitted','withdrawn','');
  result:=public.submit_teaching_version(cid,v,array['assessment_2']);s2:=(result->>0)::uuid;
  perform pg_temp.as_ok(public.read_teaching_submission(s2)->>'assessment_policy_version'='2' and public.read_teaching_submission(s2)->'assessment_policy_snapshot'=p2,'resubmission pins current policy');
  perform pg_temp.as_ok(public.read_teaching_submission(s1)->'assessment_policy_snapshot'=p1,'withdrawn history preserved');
  perform pg_temp.as_ok(public.read_teaching_submission(s2)->>'assessment_rule_version'='1','numeric rule version independent');
  perform pg_temp.as_ok(not has_table_privilege('authenticated','private.teaching_submissions','UPDATE'),'no direct update');
  perform pg_temp.as_ok(not has_function_privilege('authenticated','private.pin_school_assessment_policy()','EXECUTE'),'no direct trigger execution');
end $test$;
reset role;
-- Privileged tampering is rejected too, while normal status transitions above succeeded.
do $$begin
  begin
    update private.teaching_submissions set assessment_policy_version=0,assessment_policy_snapshot=null
     where course_id=pg_temp.as_key('course') and assessment_policy_version=2;
    raise exception 'FAIL immutable policy snapshot';
  exception when insufficient_privilege then null;end;
end$$;
rollback;
select 'PASS: pinned policy v0/v1/v2, unchanged history, lesson isolation, immutable snapshot' as result;
