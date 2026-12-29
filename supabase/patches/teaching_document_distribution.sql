-- Unapplied migration candidate. Integrate after teaching_document_first_permissions.sql.
-- Atomic, version-checked distribution. No existing plan is modified.
create function private.distribute_teaching_documents(target uuid, year_id uuid, expected_version integer, recipients jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare latest jsonb; current_version integer; req jsonb; assignment jsonb; template jsonb; weeks jsonb; draft jsonb; rows jsonb; tid uuid; subj uuid; g integer; sem integer; name text; teacher_name text; cid uuid; created jsonb:='[]'; skipped jsonb:='[]'; grade_limit integer;
begin
 if auth.uid() is null or not coalesce(private.teaching_submission_reviewer(target),false) then raise exception '학교 작성 문서 배부 권한이 없습니다.' using errcode='42501';end if;
 if jsonb_typeof(recipients) is distinct from 'array' or jsonb_array_length(recipients) not between 1 and 100 then raise exception '배부 대상을 1~100개 선택하세요.' using errcode='22023';end if;
 grade_limit:=private.lock_workspace_grade_count(target);
 perform 1 from public.academic_years y join public.schools sc on sc.id=y.workspace_id where y.id=year_id and y.workspace_id=target for update of y;
 if not found then raise exception '학교와 학년도를 확인하세요.' using errcode='42501';end if;
 if not coalesce(private.teaching_submission_reviewer(target),false) then raise exception '학교 작성 문서 배부 권한이 없습니다.' using errcode='42501';end if;
 select v.version,v.settings into current_version,latest from private.teaching_template_catalog_versions v where v.workspace_id=target and v.academic_year_id=year_id order by v.version desc limit 1;
 if current_version is null or current_version is distinct from expected_version then raise exception '다른 담당자가 양식을 변경했습니다. 최신 버전을 확인하세요.' using errcode='40001';end if;
 if exists(select 1 from jsonb_array_elements(recipients) x where jsonb_typeof(x) is distinct from 'object' or not (x ?& array['semester','grade','subjectId','teacherId']) or (x-'semester'-'grade'-'subjectId'-'teacherId')<>'{}'::jsonb) then raise exception '배부 대상 형식을 확인하세요.' using errcode='22023';end if;
 if (select count(distinct (x->>'semester',x->>'grade',lower(x->>'subjectId'))) from jsonb_array_elements(recipients) x)<>jsonb_array_length(recipients) then raise exception '배부 대상이 중복됩니다.' using errcode='22023';end if;
 -- Stable lock order; the existing common-plan guard uses the same key.
 for req in select x from jsonb_array_elements(recipients) x order by x->>'grade',x->>'subjectId',x->>'semester' loop
  sem:=(req->>'semester')::integer;g:=(req->>'grade')::integer;subj:=(req->>'subjectId')::uuid;tid:=(req->>'teacherId')::uuid;
  if sem is null or sem not in (1,2) or g is null or g not between 1 and grade_limit or subj is null or tid is null then raise exception '학년·학기·교과·담당 교사를 확인하세요.' using errcode='22023';end if;
  select s.name into name from public.subjects s where s.id=subj and s.workspace_id=target;
  if name is null then raise exception '학교 교과를 확인하세요.' using errcode='42501';end if;
  select a.display_name into teacher_name from public.staff_appointments a join public.workspace_members m on m.workspace_id=a.workspace_id and m.user_id=a.user_id where a.id=tid and a.workspace_id=target and a.academic_year_id=year_id and a.status in ('재직','배치 예정');
  if teacher_name is null then raise exception '같은 학년도의 계정 연결된 담당 교사를 선택하세요.' using errcode='42501';end if;
  select d into assignment from jsonb_array_elements(latest->'distributions') d where (d->>'semester')::int=sem and (d->>'grade')::int=g and (d->>'subjectId')::uuid=subj;
  if assignment is null then raise exception '저장된 배부 양식이 없습니다.' using errcode='22023';end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(target::text||':'||year_id::text||':'||g::text||':'||subj::text,0));
  if exists(select 1 from public.teaching_courses p where p.workspace_id=target and p.academic_year_id=year_id and p.grade=g and p.subject_id=subj and p.semester in (0,sem) and p.visibility='workspace' and not p.archived) then
   skipped:=skipped||jsonb_build_array(jsonb_build_object('semester',sem,'grade',g,'subjectId',subj,'reason','기존 학교 공유 문서 유지'));continue;
  end if;
  select t,p->'rows' into template,weeks from private.teaching_template_catalog_versions v cross join lateral jsonb_array_elements(v.settings->'templates') t cross join lateral jsonb_array_elements(v.settings->'weekPlans') p
   where v.workspace_id=target and v.academic_year_id=year_id and v.version=(assignment->>'sourceVersion')::int and t->>'id'=assignment->>'templateId' and (p->>'semester')::int=sem;
  if template is null or weeks is null or jsonb_array_length(weeks)=0 then raise exception '배부 원본과 기본 행을 확인하세요.' using errcode='22023';end if;
  select coalesce(jsonb_agg(jsonb_build_object('id',pg_catalog.gen_random_uuid(),'cells',coalesce((select jsonb_object_agg(col->>'id',case col->>'type' when 'month' then w->'month' when 'week' then w->'week' when 'range' then jsonb_build_object('start',w->>'start','end',w->>'end') when 'calendar' then jsonb_build_object('ids','[]'::jsonb,'note',w->>'note') end) from jsonb_array_elements(template->'columns') col where col->>'type' in ('range','calendar') or (col->>'type'='month' and w->'month'<>'null'::jsonb) or (col->>'type'='week' and w->'week'<>'null'::jsonb)),'{}'::jsonb)) order by ord),'[]'::jsonb) into rows from jsonb_array_elements(weeks) with ordinality as wr(w,ord);
  draft:=jsonb_build_object('source',jsonb_build_object('templateId',assignment->'templateId','sourceVersion',assignment->'sourceVersion'),'table',jsonb_build_object('version',1,'columns',template->'columns','retiredColumns',template->'retiredColumns','rows',rows,'retiredRows','[]'::jsonb));
  cid:=private.save_teaching_course(target,null,0,jsonb_build_object('workspace_id',target,'academic_year_id',year_id,'grade',g,'semester',sem,'subject_id',subj,'subject_name',name,'teacher_id',tid,'teacher_name',teacher_name,'visibility','workspace','plan_scope','grade','class_ids','[]'::jsonb,'link_reason','','manual_hours',null),null);
  perform private.save_dynamic_teaching_draft(cid,sem,0,draft);
  created:=created||jsonb_build_array(jsonb_build_object('semester',sem,'grade',g,'subjectId',subj,'courseId',cid));
 end loop;
 return jsonb_build_object('created',created,'skipped',skipped);
end $$;
create function public.distribute_teaching_documents(target uuid, year_id uuid, expected_version integer, recipients jsonb)
returns jsonb language sql security invoker set search_path='' as $$select private.distribute_teaching_documents(target,year_id,expected_version,recipients)$$;
revoke all on function private.distribute_teaching_documents(uuid,uuid,integer,jsonb),public.distribute_teaching_documents(uuid,uuid,integer,jsonb) from public,anon,authenticated;
grant execute on function private.distribute_teaching_documents(uuid,uuid,integer,jsonb),public.distribute_teaching_documents(uuid,uuid,integer,jsonb) to authenticated;
