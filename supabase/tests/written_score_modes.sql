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
declare cid uuid:=pg_temp.as_key('course'); doc jsonb; v integer; sid uuid; submitted jsonb;
begin
  doc:=pg_temp.as_doc(jsonb_build_array(pg_temp.as_item('정기시험',40,40)||'{"written_points_mode":"minimum"}'::jsonb,pg_temp.as_item('수행평가',60,null)));
  v:=public.save_teaching_plan(cid,1,doc,false);
  submitted:=public.submit_teaching_version(cid,v,array['assessment_2']);sid:=(submitted->>0)::uuid;
  perform pg_temp.as_ok(public.read_teaching_submission(sid)->'content'->'items'->0->>'written_points_mode'='minimum','minimum preserved in submitted snapshot');
  perform pg_temp.as_ok(public.read_teaching_submission(sid)->>'assessment_rule_version'='1','guaranteed 16 percent passes');
  perform public.save_school_assessment_rules(pg_temp.as_key('school'),pg_temp.as_key('year'),1,pg_temp.as_rule(20));
  perform public.change_teaching_submission(sid,'submitted','withdrawn','');
  begin perform public.submit_teaching_version(cid,v,array['assessment_2']);raise exception 'FAIL insufficient guaranteed minimum';exception when invalid_parameter_value then null;end;
  doc:=jsonb_set(jsonb_set(doc,'{evaluations,0,items,0,written_points_mode}','"undecided"'),'{evaluations,0,items,0,written_points}','null');
  v:=public.save_teaching_plan(cid,v,doc,false);
  begin perform public.submit_teaching_version(cid,v,array['assessment_2']);raise exception 'FAIL undecided';exception when invalid_parameter_value then null;end;
  doc:=jsonb_set(doc,'{evaluations,0,items,0,written_points}','100');
  v:=public.save_teaching_plan(cid,v,doc,false);
  begin perform public.submit_teaching_version(cid,v,array['assessment_2']);raise exception 'FAIL stale undecided score';exception when invalid_parameter_value then null;end;
  doc:=jsonb_set(doc,'{evaluations,0,items,0,written_points_mode}','"exact"');
  v:=public.save_teaching_plan(cid,v,doc,false);
  submitted:=public.submit_teaching_version(cid,v,array['assessment_2']);
  perform pg_temp.as_ok(public.read_teaching_submission((submitted->>0)::uuid)->'content'->'items'->0->>'written_points_mode'='exact','exact value still supported');
  perform pg_temp.as_ok(public.read_teaching_submission(sid)->'content'->'items'->0->>'written_points_mode'='minimum','older submission unchanged');
end $test$;
reset role;
rollback;
