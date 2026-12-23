-- Personal workspace card on Home: per-user per-school subject/department metadata
-- and synced personal favorites (up to 6 EduPlan features or external URLs).
-- Preserves all existing profiles and top-menu user_menu_links tables untouched.

create table if not exists public.user_workspace_preferences (
  workspace_id uuid not null references public.schools(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  subject_label text not null default '' check (char_length(btrim(subject_label)) <= 40),
  department_label text not null default '' check (char_length(btrim(department_label)) <= 40),
  updated_at timestamptz not null default now(),
  primary key (workspace_id, user_id)
);

create table if not exists public.user_workspace_favorites (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.schools(id) on delete cascade,
  owner_user_id uuid not null references auth.users(id) on delete cascade,
  item_type text not null check (item_type in ('feature', 'external_link')),
  feature_id text,
  label text not null check (char_length(btrim(label)) between 1 and 60),
  url text,
  sort_order integer not null default 0 check (sort_order between 0 and 9999),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint user_workspace_favorites_payload_check check (
    (
      item_type = 'feature'
      and feature_id is not null
      and feature_id ~ '^[a-z0-9][a-z0-9-]{0,47}$'
      and url is null
    )
    or (
      item_type = 'external_link'
      and feature_id is null
      and url is not null
      and private.valid_external_url(url)
    )
  )
);

create index if not exists user_workspace_favorites_owner_idx
  on public.user_workspace_favorites (workspace_id, owner_user_id, sort_order, id);

-- Strict owner + active workspace member Row Level Security.
alter table public.user_workspace_preferences enable row level security;
revoke all on public.user_workspace_preferences from public, anon, authenticated;
grant select, insert, delete on public.user_workspace_preferences to authenticated;
grant update (subject_label, department_label, updated_at)
  on public.user_workspace_preferences to authenticated;

drop policy if exists user_workspace_preferences_read on public.user_workspace_preferences;
create policy user_workspace_preferences_read on public.user_workspace_preferences
  for select to authenticated
  using (
    (select auth.uid()) is not null
    and user_id = (select auth.uid())
    and (select private.workspace_role(workspace_id)) is not null
  );

drop policy if exists user_workspace_preferences_insert on public.user_workspace_preferences;
create policy user_workspace_preferences_insert on public.user_workspace_preferences
  for insert to authenticated
  with check (
    (select auth.uid()) is not null
    and user_id = (select auth.uid())
    and (select private.workspace_role(workspace_id)) is not null
  );

drop policy if exists user_workspace_preferences_update on public.user_workspace_preferences;
create policy user_workspace_preferences_update on public.user_workspace_preferences
  for update to authenticated
  using (
    (select auth.uid()) is not null
    and user_id = (select auth.uid())
    and (select private.workspace_role(workspace_id)) is not null
  )
  with check (
    (select auth.uid()) is not null
    and user_id = (select auth.uid())
    and (select private.workspace_role(workspace_id)) is not null
  );

drop policy if exists user_workspace_preferences_delete on public.user_workspace_preferences;
create policy user_workspace_preferences_delete on public.user_workspace_preferences
  for delete to authenticated
  using (
    (select auth.uid()) is not null
    and user_id = (select auth.uid())
    and (select private.workspace_role(workspace_id)) is not null
  );

alter table public.user_workspace_favorites enable row level security;
revoke all on public.user_workspace_favorites from public, anon, authenticated;
grant select, insert, delete on public.user_workspace_favorites to authenticated;
grant update (item_type, feature_id, label, url, sort_order, updated_at)
  on public.user_workspace_favorites to authenticated;

drop policy if exists user_workspace_favorites_read on public.user_workspace_favorites;
create policy user_workspace_favorites_read on public.user_workspace_favorites
  for select to authenticated
  using (
    (select auth.uid()) is not null
    and owner_user_id = (select auth.uid())
    and (select private.workspace_role(workspace_id)) is not null
  );

drop policy if exists user_workspace_favorites_insert on public.user_workspace_favorites;
create policy user_workspace_favorites_insert on public.user_workspace_favorites
  for insert to authenticated
  with check (
    (select auth.uid()) is not null
    and owner_user_id = (select auth.uid())
    and (select private.workspace_role(workspace_id)) is not null
  );

drop policy if exists user_workspace_favorites_update on public.user_workspace_favorites;
create policy user_workspace_favorites_update on public.user_workspace_favorites
  for update to authenticated
  using (
    (select auth.uid()) is not null
    and owner_user_id = (select auth.uid())
    and (select private.workspace_role(workspace_id)) is not null
  )
  with check (
    (select auth.uid()) is not null
    and owner_user_id = (select auth.uid())
    and (select private.workspace_role(workspace_id)) is not null
  );

drop policy if exists user_workspace_favorites_delete on public.user_workspace_favorites;
create policy user_workspace_favorites_delete on public.user_workspace_favorites
  for delete to authenticated
  using (
    (select auth.uid()) is not null
    and owner_user_id = (select auth.uid())
    and (select private.workspace_role(workspace_id)) is not null
  );

-- Atomic save RPC for profile subtitle (subject + department) and up to 6 favorites.
create or replace function private.save_personal_workspace_settings(
  target uuid,
  p_subject text,
  p_department text,
  p_favorites jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  clean_subject text := btrim(coalesce(p_subject, ''));
  clean_department text := btrim(coalesce(p_department, ''));
  fav_count integer;
  idx integer := 0;
  fav jsonb;
  v_type text;
  v_feature text;
  v_label text;
  v_url text;
  saved_favorites jsonb := '[]'::jsonb;
begin
  if me is null or private.workspace_role(target) is null then
    raise exception '해당 학교의 개인 업무 공간을 수정할 권한이 없습니다.' using errcode = '42501';
  end if;

  if char_length(clean_subject) > 40 then
    raise exception '담당 교과는 40자 이하로 입력해 주세요.' using errcode = '22023';
  end if;

  if char_length(clean_department) > 40 then
    raise exception '소속 부서는 40자 이하로 입력해 주세요.' using errcode = '22023';
  end if;

  if p_favorites is null or jsonb_typeof(p_favorites) <> 'array' then
    raise exception '즐겨찾기 목록 형식이 올바르지 않습니다.' using errcode = '22023';
  end if;

  fav_count := jsonb_array_length(p_favorites);
  if fav_count > 6 then
    raise exception '즐겨찾기는 최대 6개까지 등록할 수 있습니다.' using errcode = '22023';
  end if;

  insert into public.user_workspace_preferences (
    workspace_id, user_id, subject_label, department_label, updated_at
  )
  values (target, me, clean_subject, clean_department, now())
  on conflict (workspace_id, user_id) do update
    set subject_label = excluded.subject_label,
        department_label = excluded.department_label,
        updated_at = now();

  delete from public.user_workspace_favorites
  where workspace_id = target
    and owner_user_id = me;

  for fav in select value from jsonb_array_elements(p_favorites)
  loop
    v_type := coalesce(fav->>'itemType', '');
    v_label := btrim(coalesce(fav->>'label', ''));

    if char_length(v_label) < 1 or char_length(v_label) > 60 then
      raise exception '즐겨찾기 표시 이름은 1~60자로 입력해 주세요.' using errcode = '22023';
    end if;

    if v_type = 'feature' then
      v_feature := btrim(coalesce(fav->>'featureId', ''));
      if v_feature !~ '^[a-z0-9][a-z0-9-]{0,47}$' then
        raise exception '올바른 에듀플랜 메뉴를 선택해 주세요.' using errcode = '22023';
      end if;
      insert into public.user_workspace_favorites (
        workspace_id, owner_user_id, item_type, feature_id, label, url, sort_order
      )
      values (target, me, 'feature', v_feature, v_label, null, idx * 10);
    elsif v_type = 'external_link' then
      v_url := btrim(coalesce(fav->>'url', ''));
      if not private.valid_external_url(v_url) then
        raise exception '외부 링크는 http:// 또는 https:// 주소만 등록할 수 있습니다.' using errcode = '23514';
      end if;
      insert into public.user_workspace_favorites (
        workspace_id, owner_user_id, item_type, feature_id, label, url, sort_order
      )
      values (target, me, 'external_link', null, v_label, v_url, idx * 10);
    else
      raise exception '지원하지 않는 즐겨찾기 유형입니다.' using errcode = '22023';
    end if;

    idx := idx + 1;
  end loop;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', f.id,
        'workspace_id', f.workspace_id,
        'owner_user_id', f.owner_user_id,
        'item_type', f.item_type,
        'feature_id', f.feature_id,
        'label', f.label,
        'url', f.url,
        'sort_order', f.sort_order
      )
      order by f.sort_order, f.id
    ),
    '[]'::jsonb
  )
  into saved_favorites
  from public.user_workspace_favorites f
  where f.workspace_id = target
    and f.owner_user_id = me;

  return jsonb_build_object(
    'subjectLabel', clean_subject,
    'departmentLabel', clean_department,
    'favorites', saved_favorites
  );
end;
$$;

create or replace function public.save_personal_workspace_settings(
  target uuid,
  p_subject text,
  p_department text,
  p_favorites jsonb
)
returns jsonb
language sql
security invoker
set search_path = ''
as $$
  select private.save_personal_workspace_settings(target, p_subject, p_department, p_favorites);
$$;

revoke all on function private.save_personal_workspace_settings(uuid, text, text, jsonb) from public, anon;
grant execute on function private.save_personal_workspace_settings(uuid, text, text, jsonb) to authenticated;

revoke all on function public.save_personal_workspace_settings(uuid, text, text, jsonb) from public, anon;
grant execute on function public.save_personal_workspace_settings(uuid, text, text, jsonb) to authenticated;
