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
declare cid uuid:=pg_temp.as_key('course'); d jsonb; v integer; sub uuid; pol jsonb:='{"basic_mode":"fixed","basic_points":20,"basic_note":"규정 확인","absence_note":"추가 응시 기회 제공","non_submission_note":"제출 기회 제공"}';
begin
 d:=pg_temp.as_doc(jsonb_build_array(pg_temp.as_item('정기시험',40,40),pg_temp.as_item('수행평가',60,null)||jsonb_build_object('score_policy',pol)));
 v:=public.save_teaching_plan(cid,1,d,false);
 sub:=(public.submit_teaching_version(cid,v,array['assessment_2'])->>0)::uuid;
 perform pg_temp.as_ok(public.read_teaching_submission(sub)->'content'->'items'->1->'score_policy'=pol,'saved score policy snapshot');
 perform public.change_teaching_submission(sub,'submitted','withdrawn','');
 d:=jsonb_set(d,'{evaluations,0,items,1,score_policy,basic_points}','101');
 v:=public.save_teaching_plan(cid,v,d,false);
 begin perform public.submit_teaching_version(cid,v,array['assessment_2']);raise exception 'FAIL out of range';exception when sqlstate '22023' then null;end;
 d:=jsonb_set(d,'{evaluations,0,items,1,score_policy,basic_points}','0');
 v:=public.save_teaching_plan(cid,v,d,false);
 perform public.submit_teaching_version(cid,v,array['assessment_2']);
 perform pg_temp.as_ok(public.read_teaching_submission(sub)->'content'->'items'->1->'score_policy'=pol,'old policy unchanged');
end $test$;
rollback;
select 'PASS: explicit zero, fixed score range, immutable historical score policy' as result;
