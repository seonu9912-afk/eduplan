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
reset role;
create temp table format_fixture(doc jsonb);
insert into format_fixture values(private.default_teaching_submission_format_v1());
grant select on format_fixture to authenticated;
set local role authenticated;
do $test$
declare cid uuid:=pg_temp.as_key('course'); school_id uuid:=pg_temp.as_key('school'); yr uuid:=pg_temp.as_key('year');
doc jsonb; v integer; s0 uuid; s1 uuid; s2 uuid; s3 uuid; lesson_id uuid; result jsonb; orig jsonb:=(select f.doc from format_fixture f); f1 jsonb; f2 jsonb; own jsonb;
begin
  f1:=orig||'{"name":"학교 양식 1","lesson_orientation":"portrait"}'::jsonb;
  f2:=orig||'{"name":"학교 양식 2","assessment_orientation":"landscape"}'::jsonb;
  own:=orig||'{"name":"교과 고유 양식"}'::jsonb;
  doc:=pg_temp.as_doc(jsonb_build_array(pg_temp.as_item('정기시험',40,40),pg_temp.as_item('수행평가',60,null)));
  doc:=jsonb_set(doc,'{units}',jsonb_build_array(jsonb_build_object('id',gen_random_uuid(),'period','9월','start','','end','','title','검증 단원','content','','standard_ids','[]'::jsonb,'lessons',null,'method','','alignment','','note','')));
  v:=public.save_teaching_plan(cid,1,doc,false);
  result:=public.submit_teaching_version(cid,v,array['assessment_2']);s0:=(result->>0)::uuid;
  perform pg_temp.as_ok(public.read_teaching_submission(s0)->>'teaching_format_version'='0' and public.read_teaching_submission(s0)->>'teaching_format_source'='default' and public.read_teaching_submission(s0)->'teaching_format_snapshot'=orig,'default format frozen');
  perform public.change_teaching_submission(s0,'submitted','withdrawn','');
  perform pg_temp.as_ok(public.save_school_teaching_format(school_id,yr,0,jsonb_build_object('schema_version',1,'format',f1))=1,'school format v1');
  doc:=jsonb_set(doc,'{report}',jsonb_build_object('weekly_hours',4,'format',own));
  v:=public.save_teaching_plan(cid,v,doc,false);
  result:=public.submit_teaching_version(cid,v,array['assessment_2','lesson']);s1:=(result->>0)::uuid;lesson_id:=(result->>1)::uuid;
  perform pg_temp.as_ok(public.read_teaching_submission(s1)->>'teaching_format_version'='1' and public.read_teaching_submission(s1)->>'teaching_format_source'='school' and public.read_teaching_submission(s1)->'teaching_format_snapshot'=f1,'school format overrides saved course format');
  perform pg_temp.as_ok(public.read_teaching_submission(lesson_id)->'teaching_format_snapshot'=f1,'lesson scope also pinned');
  perform pg_temp.as_ok(public.read_teaching_submission(s1)->'report'->'format'=own and public.read_teaching_submission(s1)->'report'->>'weekly_hours'='4','course report and hours preserved');
  perform pg_temp.as_ok(public.save_school_teaching_format(school_id,yr,1,jsonb_build_object('schema_version',1,'format',f2))=2,'school format v2');
  perform pg_temp.as_ok(public.read_teaching_submission(s1)->'teaching_format_snapshot'=f1 and public.read_teaching_submission(lesson_id)->'teaching_format_snapshot'=f1,'both old scopes unchanged');
  perform public.change_teaching_submission(s1,'submitted','withdrawn','');
  result:=public.submit_teaching_version(cid,v,array['assessment_2']);s2:=(result->>0)::uuid;
  perform pg_temp.as_ok(public.read_teaching_submission(s2)->>'teaching_format_version'='2' and public.read_teaching_submission(s2)->'teaching_format_snapshot'=f2,'resubmit uses latest format');
  perform public.change_teaching_submission(s2,'submitted','withdrawn','');
  perform pg_temp.as_ok(public.save_school_teaching_format(school_id,yr,2,'{"schema_version":1,"format":null}')=3,'disable school template');
  result:=public.submit_teaching_version(cid,v,array['assessment_2']);s3:=(result->>0)::uuid;
  perform pg_temp.as_ok(public.read_teaching_submission(s3)->>'teaching_format_version'='3' and public.read_teaching_submission(s3)->>'teaching_format_source'='course' and public.read_teaching_submission(s3)->'teaching_format_snapshot'=own,'disabled fallback course frozen');
  perform pg_temp.as_ok(public.read_teaching_submission(s0)->'teaching_format_snapshot'=orig and public.read_teaching_submission(s1)->'teaching_format_snapshot'=f1 and public.read_teaching_submission(s2)->'teaching_format_snapshot'=f2,'all historical formats preserved');
  perform pg_temp.as_ok(public.read_teaching_submission(s3)->>'assessment_rule_version'='1' and public.read_teaching_submission(s3)->>'assessment_policy_version'='0','independent rule and policy versions');
  perform pg_temp.as_ok(not has_table_privilege('authenticated','private.teaching_submissions','UPDATE'),'no direct update');
  perform pg_temp.as_ok(not has_function_privilege('authenticated','private.pin_teaching_submission_format()','EXECUTE'),'no direct trigger execution');
end $test$;
reset role;
do $$begin
  begin
    update private.teaching_submissions set teaching_format_snapshot='{}'::jsonb
    where course_id=pg_temp.as_key('course') and teaching_format_version=3;
    raise exception 'FAIL immutable format snapshot';
  exception when insufficient_privilege then null;end;
end$$;
rollback;
select 'PASS: default, school v1/v2, disabled course fallback, lesson, immutable history' as result;
