-- Additive migration: persist per-user, per-school Home widget layouts across 4 device types.
alter table public.user_workspace_preferences
  add column if not exists home_layouts jsonb not null default '{}'::jsonb;

create or replace function public.save_home_widget_layouts(
  target uuid,
  p_layouts jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  cleaned jsonb := coalesce(p_layouts, '{}'::jsonb);
begin
  if uid is null then
    raise exception '로그인이 필요합니다.' using errcode = '42501';
  end if;
  if not exists (
    select 1
    from public.workspace_members m
    where m.workspace_id = target
      and m.user_id = uid
  ) then
    raise exception '해당 학교에 접근 권한이 없습니다.' using errcode = '42501';
  end if;
  if jsonb_typeof(cleaned) <> 'object' then
    raise exception '홈 화면 레이아웃 형식이 올바르지 않습니다.' using errcode = '22023';
  end if;

  insert into public.user_workspace_preferences (workspace_id, user_id, home_layouts, updated_at)
  values (target, uid, cleaned, now())
  on conflict (workspace_id, user_id)
  do update set
    home_layouts = excluded.home_layouts,
    updated_at = now();

  return cleaned;
end;
$$;

revoke all on function public.save_home_widget_layouts(uuid, jsonb) from public, anon;
grant execute on function public.save_home_widget_layouts(uuid, jsonb) to authenticated;
