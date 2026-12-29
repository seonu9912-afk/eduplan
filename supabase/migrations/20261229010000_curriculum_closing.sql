-- Closing affects only the selected working document. Existing publications and hour totals are untouched.
create function private.guard_closed_curriculum() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
  if old.document @> '{"closed":true}'::jsonb and
     new.document is distinct from jsonb_set(old.document,'{closed}','false'::jsonb) then
    raise exception '마감된 교육과정입니다. 먼저 마감을 취소하세요.';
  end if;
  return new;
end;
$$;
revoke all on function private.guard_closed_curriculum() from public,anon,authenticated;
create trigger curriculum_closing_guard before update of document on public.curriculum_design_documents
  for each row execute function private.guard_closed_curriculum();

create function private.set_curriculum_closed(target_plan uuid, expected_plan_version integer,
  expected_doc_version integer, close_plan boolean) returns integer
language plpgsql security definer set search_path='' as $$
declare
  target_workspace uuid;
  saved public.curriculum_design_documents%rowtype;
begin
  select workspace_id into target_workspace from public.curriculum_plans where id=target_plan;
  if target_workspace is null or auth.uid() is null or private.can_plan(target_workspace,'curriculum') is not true then
    raise exception '교육과정 편집 권한이 필요합니다.' using errcode='42501';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(target_plan::text,6));
  perform 1 from public.curriculum_design_locks where plan_id=target_plan and editor_id=auth.uid() and expires_at>now() for update;
  if not found then raise exception '편집권을 다시 획득해 주세요.'; end if;
  perform 1 from public.workspaces where id=target_workspace for share;
  perform 1 from public.curriculum_plans where id=target_plan and workspace_id=target_workspace and version=expected_plan_version for update;
  if not found then raise exception '편성표 버전이 달라졌습니다. 최신 자료를 다시 확인하세요.'; end if;
  update public.curriculum_design_documents
    set document=jsonb_set(document,'{closed}',to_jsonb(close_plan)),version=version+1,
        updated_by=auth.uid(),updated_at=now()
    where plan_id=target_plan and workspace_id=target_workspace and version=expected_doc_version
      and close_plan is not null and (document @> '{"closed":true}'::jsonb)<>close_plan
    returning * into saved;
  if not found then raise exception '문서가 변경되었습니다. 최신 저장본을 확인하세요.'; end if;
  insert into public.curriculum_design_revisions(plan_id,workspace_id,version,document,saved_by)
    values(target_plan,target_workspace,saved.version,saved.document,auth.uid());
  return saved.version;
end;
$$;

create function public.set_curriculum_closed(target_plan uuid, expected_plan_version integer,
  expected_doc_version integer, close_plan boolean) returns integer
language sql security invoker set search_path='' as $$
  select private.set_curriculum_closed(target_plan,expected_plan_version,expected_doc_version,close_plan);
$$;
revoke all on function private.set_curriculum_closed(uuid,integer,integer,boolean),
  public.set_curriculum_closed(uuid,integer,integer,boolean) from public,anon;
grant execute on function private.set_curriculum_closed(uuid,integer,integer,boolean),
  public.set_curriculum_closed(uuid,integer,integer,boolean) to authenticated;
