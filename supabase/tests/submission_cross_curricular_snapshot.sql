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
do $test$
declare cid uuid:=pg_temp.as_key('course'); school_id uuid:=pg_temp.as_key('school'); yr uuid:=pg_temp.as_key('year');
 d jsonb; v integer; s0 uuid; s1 uuid; s2 uuid; a0 uuid; result jsonb; tid uuid:=gen_random_uuid(); settings1 jsonb; settings2 jsonb; allocation jsonb; unit jsonb;
begin
 settings1:=jsonb_build_object('schema_version',1,'counting_note','기존 집계 기준','topics',jsonb_build_array(jsonb_build_object('id',tid,'name','인권 교육','active',true,'source_note','가상','targets',jsonb_build_array(jsonb_build_object('grade',2,'minimum_hours',6)))));
 settings2:=jsonb_set(jsonb_set(settings1,'{topics,0,name}','"인권·존중 교육"'),'{topics,0,targets,0,minimum_hours}','8');
 allocation:=jsonb_build_object('topic_id',tid,'topic_name','인권 교육','hours',2,'note','작품 탐구');
 unit:=jsonb_build_object('id',gen_random_uuid(),'period','9월 1주','start','2026-09-07','end','2026-09-11','title','문학','content','탐구','standard_ids','[]'::jsonb,'lessons',4,'method','토의','alignment','','note','','cross_curricular',jsonb_build_array(allocation));
 d:=jsonb_set(pg_temp.as_doc(jsonb_build_array(pg_temp.as_item('정기시험',40,40),pg_temp.as_item('수행평가',60,null))),'{units}',jsonb_build_array(unit));
 v:=public.save_teaching_plan(cid,1,d,false);
 result:=public.submit_teaching_version(cid,v,array['lesson','assessment_2']);s0:=(result->>0)::uuid;a0:=(result->>1)::uuid;
 perform pg_temp.as_ok(public.read_teaching_submission(s0)->>'cross_curricular_version'='0' and public.read_teaching_submission(s0)->'cross_curricular_snapshot'='null'::jsonb,'unconfigured lesson pinned');
 perform pg_temp.as_ok(public.read_teaching_submission(a0)->'cross_curricular_version'='null'::jsonb,'assessment unaffected');
 perform public.change_teaching_submission(s0,'submitted','withdrawn','');
 perform pg_temp.as_ok(public.save_school_cross_curricular(school_id,yr,0,settings1)=1,'settings v1');
 result:=public.submit_teaching_version(cid,v,array['lesson']);s1:=(result->>0)::uuid;
 perform pg_temp.as_ok(public.read_teaching_submission(s1)->'cross_curricular_snapshot'=settings1 and public.read_teaching_submission(s1)#>'{content,0,cross_curricular,0}'=allocation,'settings and units pinned');
 perform pg_temp.as_ok(public.save_school_cross_curricular(school_id,yr,1,settings2)=2,'settings v2');
 d:=jsonb_set(d,'{units,0,cross_curricular,0,hours}','3');v:=public.save_teaching_plan(cid,v,d,false);
 perform pg_temp.as_ok(public.read_teaching_submission(s1)->'cross_curricular_snapshot'=settings1 and public.read_teaching_submission(s1)#>>'{content,0,cross_curricular,0,hours}'='2','old settings and hours unchanged');
 perform public.change_teaching_submission(s1,'submitted','withdrawn','');
 result:=public.submit_teaching_version(cid,v,array['lesson']);s2:=(result->>0)::uuid;
 perform pg_temp.as_ok(public.read_teaching_submission(s2)->>'cross_curricular_version'='2' and public.read_teaching_submission(s2)->'cross_curricular_snapshot'=settings2 and public.read_teaching_submission(s2)#>>'{content,0,cross_curricular,0,hours}'='3','resubmission pins current values');
 perform pg_temp.as_ok(public.read_teaching_submission(s0)->>'cross_curricular_version'='0','no retroactive settings');
 perform pg_temp.as_ok(not has_function_privilege('authenticated','private.pin_teaching_submission_cross_curricular()','EXECUTE'),'no direct trigger execution');
end $test$;
reset role;
do $$begin
 begin update private.teaching_submissions set cross_curricular_snapshot='{}'::jsonb where course_id=pg_temp.as_key('course') and cross_curricular_version=2;raise exception 'FAIL mutable snapshot';exception when insufficient_privilege then null;end;
end$$;
rollback;
select 'PASS: lesson cross-curricular snapshots, version change, unchanged history, assessment unaffected' as result;
