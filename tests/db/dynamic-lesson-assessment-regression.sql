-- Run against the EduPlan acceptance database only, using a privileged test
-- connection. Uses an invented account and school and rolls back all writes.
begin;
do $stability$
declare uid uuid:=gen_random_uuid(); wid uuid; yr uuid; cls uuid; cid uuid;
 uid_row uuid:=gen_random_uuid(); aid uuid:=gen_random_uuid();
 data0 jsonb; d0 jsonb; d1 jsonb; d2 jsonb; payload jsonb; saved jsonb; renamed jsonb; removed jsonb;
 v0 integer; v1 integer; v2 integer; v3 integer; published jsonb; submitted uuid; historic jsonb;
begin
 insert into auth.users(instance_id,id,aud,role,email,email_confirmed_at,confirmation_token,recovery_token,email_change_token_new,email_change,raw_app_meta_data,raw_user_meta_data,created_at,updated_at)
 values('00000000-0000-0000-0000-000000000000',uid,'authenticated','authenticated','eduplan-stability-'||uid||'@example.com',now(),'','','','','{"provider":"email","providers":["email"]}','{"display_name":"임시 인수 계정"}',now(),now());
 perform set_config('request.jwt.claim.sub',uid::text,true);
 wid:=public.create_school('합성 데이터 호환성 확인','부산','중학교');
 perform public.save_planning_permission(wid,uid,'assessment',true,0);
 yr:=public.save_academic_year(wid,2026,0,'[{"start_date":"2026-03-01","end_date":"2026-07-31"},{"start_date":"2026-08-01","end_date":"2027-02-28"}]'::jsonb,array[1,1,1]);
 select id into strict cls from public.classes where academic_year_id=yr and grade=1;
 cid:=public.save_teaching_course(wid,null,0,jsonb_build_object(
 'workspace_id',wid,'academic_year_id',yr,'grade',1,'semester',1,'class_ids',jsonb_build_array(cls),
 'subject_id',null,'subject_name','국어 테스트','teacher_name','임시 인수 계정','link_reason','합성 인수 수업',
 'visibility','private','manual_hours',null,'plan_scope','separate'),null);
 select p.document,c.version into strict data0,v0 from public.teaching_plans p join public.teaching_courses c on c.id=p.course_id where c.id=cid;
 d0:=jsonb_set(data0,'{evaluations,0,items}',jsonb_build_array(
 jsonb_build_object('id',aid,'type','수행평가','name','발표 A','element','','standard_ids','[]'::jsonb,'method','','period','6월','start','','end','','count',1,'ratio',null,'points',null,'rubric','[]'::jsonb,'notes','')));
 v1:=public.save_teaching_plan(cid,v0,d0,false);
 payload:=jsonb_build_object('source',null,'table',jsonb_build_object(
 'version',1,'columns','[{"id":"base:title","name":"단원","type":"text","typeVersion":1,"width":120,"options":{}},{"id":"custom","name":"관찰 메모","type":"text","typeVersion":1,"width":180,"options":{}},{"id":"assessment","name":"평가 연계","type":"assessment","typeVersion":1,"width":180,"options":{}}]'::jsonb,
 'rows',jsonb_build_array(jsonb_build_object('id',uid_row,'cells',jsonb_build_object('base:title','시의 어조','custom','사용자 정의 셀','assessment',jsonb_build_object('ids',jsonb_build_array(aid),'note','활성 메모')))),
 'retiredRows',jsonb_build_array(jsonb_build_object('id',gen_random_uuid(),'cells',
   jsonb_build_object('archived',jsonb_build_object('ids',jsonb_build_array(aid),'note','보관 메모')))),
 'retiredColumns','[{"id":"archived","name":"보관 평가","type":"assessment","typeVersion":1,"width":120,"options":{}}]'::jsonb));
 saved:=public.save_dynamic_lesson_release(cid,1,v1,0,payload,jsonb_build_array(
 jsonb_build_object('id',uid_row,'title','시의 어조','content','','period','','month','','week','','day','','start','','end','','standard_ids','[]'::jsonb,'lessons',null,'method','','alignment','','note','',
 'assessment_links',jsonb_build_array(jsonb_build_object('assessment_id',aid,'phase','실시')))));
 d0:=saved->'document';
 v1:=(saved->>'course_version')::integer;
 published:=public.submit_teaching_version(cid,v1,array['lesson']);
 submitted:=(published->>0)::uuid;
 d1:=jsonb_set(d0,'{evaluations,0,items,0,name}','"발표 B"');
 v2:=public.save_teaching_plan(cid,v1,d1,false);
 renamed:=public.read_dynamic_lesson_release(cid,v2);
 d2:=jsonb_set(jsonb_set(d1,'{evaluations,0,items}','[]'),'{units,0,assessment_links}','[]');
 v3:=public.save_teaching_plan(cid,v2,d2,false);
 -- Emulate a current version made before the fix, without its saved table.
 update public.teaching_plan_versions set course_snapshot=course_snapshot-'dynamic_lesson'
 where course_id=cid and version=v3;
 removed:=public.read_dynamic_lesson_release(cid,v3);
 historic:=public.read_teaching_submission(submitted);
 if renamed->0->'references'->0->>'label' is distinct from '발표 B' then raise exception 'Current assessment label did not refresh'; end if;
 if removed->0->'table'->'rows'->0->'cells'->>'custom' is distinct from '사용자 정의 셀'
    or removed#>'{0,table,rows,0,cells,assessment,ids}' is distinct from '[]'
    or removed#>>'{0,table,rows,0,cells,assessment,note}' is distinct from '활성 메모'
    or removed#>'{0,table,retiredRows,0,cells,archived,ids}' is distinct from '[]'
    or removed#>>'{0,table,retiredRows,0,cells,archived,note}' is distinct from '보관 메모'
 then raise exception 'Columns, notes, or deleted assessment references were not preserved correctly'; end if;
 if historic#>>'{dynamic_lesson,0,references,0,label}' is distinct from '발표 A' then raise exception 'Previously submitted label changed'; end if;
 perform public.change_teaching_submission(submitted,'submitted','withdrawn');
 published:=public.submit_teaching_version(cid,v3,array['lesson']);
 if public.read_teaching_submission((published->>0)::uuid)#>>'{dynamic_lesson,0,table,rows,0,cells,custom}' is distinct from '사용자 정의 셀'
 then raise exception 'New submission lost the custom column'; end if;
 perform set_config('eduplan.stability_test_result',jsonb_build_object(
  'renamed_assessment_pinned_label',renamed->0->'references'->0->>'label',
  'new_current_assessment_label',d1->'evaluations'->0->'items'->0->>'name',
  'dynamic_tables_after_link_removal',jsonb_array_length(removed),
  'draft_table_still_saved',(public.read_dynamic_teaching_draft(cid,1)->'payload'->'table'->'rows'->0->'cells'->>'custom'='사용자 정의 셀'),
  'old_submission_kept_custom_cell',(historic->'dynamic_lesson'->0->'table'->'rows'->0->'cells'->>'custom'='사용자 정의 셀'))::text,true);
end $stability$;
select current_setting('eduplan.stability_test_result')::jsonb as test_result;
rollback;
