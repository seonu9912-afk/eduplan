-- Preserve existing class-scoped plans; new clients opt in explicitly.
alter table public.teaching_courses add column plan_scope text not null default 'legacy'
 check (plan_scope in ('grade','separate','legacy'));

do $patch$
declare d text:=pg_get_functiondef('private.save_teaching_course(uuid,uuid,integer,jsonb,uuid)'::regprocedure);
 schema_text text;
 anchor text;
begin
 schema_text:=(regexp_match(d,$re$\$schema\$(.*?)\$schema\$$re$,'s'))[1];
 if schema_text is null then raise exception 'Expected teaching settings schema not found'; end if;
 d:=replace(d,schema_text,jsonb_set(schema_text::jsonb,'{properties}',(schema_text::jsonb->'properties')||'{"plan_scope":{"type":"string","enum":["grade","separate","legacy"]}}'::jsonb)::text);
 anchor:='if target_course is null then';
 if strpos(d,anchor)=0 then raise exception 'Course create anchor missing'; end if;
 -- Serialize common-plan creation by workspace/year/grade/subject. The
 -- workspace row lock is shared and does not itself prevent concurrent inserts.
 d:=replace(d,anchor,$body$
 settings:=settings||jsonb_build_object('plan_scope',coalesce(settings->>'plan_scope',(select plan_scope from public.teaching_courses where id=target_course and workspace_id=target),'legacy'));
 if settings->>'plan_scope'='grade' then
   if subj is null then raise exception '학년 공통 계획은 교육과정 교과를 연결하세요.'; end if;
   perform pg_advisory_xact_lock(hashtextextended(target::text||':'||yr::text||':'||g::text||':'||subj::text,0));
   if settings->>'visibility'='workspace' and exists(select 1 from public.teaching_courses p
     where p.workspace_id=target and p.academic_year_id=yr and p.grade=g and p.subject_id=subj
       and p.plan_scope='grade' and p.visibility='workspace' and not p.archived
       and (p.semester=sem or p.semester=0 or sem=0) and p.id is distinct from target_course)
   then raise exception '이미 등록된 학년 공통 계획이 있습니다. 해당 계획을 확인하세요.'; end if;
   settings:=settings||jsonb_build_object('class_ids',coalesce((select jsonb_agg(cl.id order by cl.class_number,cl.id)
      from public.classes cl where cl.workspace_id=target and cl.academic_year_id=yr and cl.grade=g),'[]'::jsonb));
 elsif settings->>'plan_scope'='separate' and jsonb_array_length(settings->'class_ids')=0 then
   raise exception '별도 계획의 적용 학급을 지정하세요.';
 end if;
 if target_course is null then
$body$);
 anchor:='reference_snapshot,teacher_id,link_reason)';
 if strpos(d,anchor)=0 then raise exception 'Course insert anchor missing'; end if;
 d:=replace(d,anchor,'reference_snapshot,teacher_id,link_reason,plan_scope)');
 anchor:='coalesce(settings->>''link_reason'','''')) returning id into cid;';
 if strpos(d,anchor)=0 then raise exception 'Course insert value anchor missing'; end if;
 d:=replace(d,anchor,'coalesce(settings->>''link_reason'',''''),settings->>''plan_scope'') returning id into cid;');
 anchor:='update public.teaching_courses set subject_id=subj,';
 if strpos(d,anchor)=0 then raise exception 'Course update anchor missing'; end if;
 d:=replace(d,anchor,'update public.teaching_courses set plan_scope=settings->>''plan_scope'',subject_id=subj,');
 execute d;
end $patch$;

-- Snapshot metadata is already recorded by teaching_record_revision via
-- to_jsonb(c). Expose it through the existing authorized read RPCs only.
do $patch$
declare d text; anchor text;
begin
 d:=pg_get_functiondef('private.list_teaching_submissions(uuid,uuid,uuid)'::regprocedure);
 anchor:='''submitted_subject_id'',v.course_snapshot->''subject_id'',';
 if strpos(d,anchor)=0 then raise exception 'Submission list scope anchor missing'; end if;
 execute replace(d,anchor,anchor||'''submitted_plan_scope'',coalesce(v.course_snapshot->''plan_scope'',''"legacy"''::jsonb),');
 d:=pg_get_functiondef('private.read_teaching_submission(uuid)'::regprocedure);
 anchor:='''classes'',v.course_snapshot->''classes''';
 if strpos(d,anchor)=0 then raise exception 'Submission detail scope anchor missing'; end if;
 execute replace(d,anchor,anchor||',''plan_scope'',coalesce(v.course_snapshot->''plan_scope'',''"legacy"''::jsonb)');
end $patch$;

-- Restore and visibility changes must obey the same duplicate rule, including
-- calls outside the settings RPC. Existing legacy rows remain untouched.
create function private.guard_grade_common_plan() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if new.plan_scope='grade' and new.visibility='workspace' and not new.archived then
  if new.subject_id is null then raise exception '학년 공통 계획은 교과를 연결하세요.'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(new.workspace_id::text||':'||new.academic_year_id::text||':'||new.grade::text||':'||new.subject_id::text,0));
  if exists(select 1 from public.teaching_courses p where p.id is distinct from new.id
    and p.workspace_id=new.workspace_id and p.academic_year_id=new.academic_year_id and p.grade=new.grade and p.subject_id=new.subject_id
    and p.plan_scope='grade' and p.visibility='workspace' and not p.archived
    and (p.semester=new.semester or p.semester=0 or new.semester=0))
  then raise exception '이미 등록된 학년 공통 계획이 있습니다.'; end if;
 end if;
 return new;
end $$;
revoke all on function private.guard_grade_common_plan() from public,anon,authenticated;
create trigger grade_common_plan_guard before insert or update of plan_scope,visibility,archived,grade,semester,subject_id on public.teaching_courses for each row execute function private.guard_grade_common_plan();
