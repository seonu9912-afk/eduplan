-- Candidate only; preserve explicit domain permissions and serialize lease release.
CREATE OR REPLACE FUNCTION private.save_curriculum_legacy(target_plan uuid, expected_version integer, entries jsonb)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare target uuid; current_version integer;
begin
  select workspace_id into target from public.curriculum_plans where id=target_plan;
  perform 1 from public.workspaces where id=target for share;
  if auth.uid() is null or not private.can_plan(target,'curriculum') then raise exception '편집 권한이 없습니다.' using errcode='42501'; end if;
  select version into current_version from public.curriculum_plans where id=target_plan for update;
  if current_version is distinct from expected_version then raise exception '다른 사용자가 편성표를 저장했습니다. 새로고침 후 다시 입력해 주세요.'; end if;
  if jsonb_typeof(entries) is distinct from 'array' then raise exception '편성표 입력 형식을 확인해 주세요.'; end if;
  if jsonb_array_length(entries)>3600 then raise exception '편성표 입력 형식을 확인해 주세요.'; end if;
  if exists(select 1 from jsonb_array_elements(entries) e where
    not (e ?& array['subject_id','grade','semester','hours'])
    or (e->>'hours') is null or (e->>'hours') !~ '^[0-9]+$'
    or not exists(select 1 from public.subjects s where s.id=(e->>'subject_id')::uuid and s.workspace_id=target)) then raise exception '과목 또는 시수 입력을 확인해 주세요.'; end if;
  delete from public.curriculum_hours where plan_id=target_plan;
  insert into public.curriculum_hours(workspace_id,plan_id,subject_id,grade,semester,hours)
  select target,target_plan,(e->>'subject_id')::uuid,(e->>'grade')::smallint,(e->>'semester')::smallint,(e->>'hours')::integer from jsonb_array_elements(entries) e;
  update public.curriculum_plans set version=version+1,updated_at=now() where id=target_plan;
  insert into public.activity_log(workspace_id,actor_id,action,label) select target,auth.uid(),'save',cohort_year||'학년도 입학생 편성표 저장' from public.curriculum_plans where id=target_plan;
  return current_version+1;
end $function$
;
CREATE OR REPLACE FUNCTION private.curriculum_design_release(target_plan uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare owner_id uuid; owner_role text; target uuid;
begin
 select workspace_id into target from public.curriculum_plans where id=target_plan;
 if target is null then raise exception '편성표를 찾지 못했습니다.'; end if;
 owner_role:=private.workspace_role(target);
 if auth.uid() is null or (owner_role is distinct from 'admin' and not private.can_plan(target,'curriculum')) then
   raise exception '편집 권한이 없습니다.' using errcode='42501';
 end if;
 perform pg_advisory_xact_lock(hashtextextended(target_plan::text,6));
 select editor_id into owner_id from public.curriculum_design_locks where plan_id=target_plan for update;
 if owner_id=auth.uid() or owner_role='admin' then
  delete from public.curriculum_design_locks where plan_id=target_plan;
 end if;
end $function$
;
