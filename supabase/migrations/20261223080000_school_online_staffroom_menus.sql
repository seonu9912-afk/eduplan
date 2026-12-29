-- Online staffroom per-school menu structure, school common external links,
-- legacy school_links idempotent migration, and per-user personal links.
-- Existing public.school_links data is preserved untouched.

create table if not exists public.school_menu_groups (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.schools(id) on delete cascade,
  slug text,
  name text not null check (char_length(btrim(name)) between 1 and 40),
  sort_order integer not null default 0 check (sort_order between 0 and 9999),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, workspace_id)
);

create unique index if not exists school_menu_groups_workspace_slug_idx
  on public.school_menu_groups (workspace_id, slug)
  where slug is not null;

create index if not exists school_menu_groups_order_idx
  on public.school_menu_groups (workspace_id, sort_order, id);

create table if not exists public.school_menu_items (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.schools(id) on delete cascade,
  group_id uuid not null,
  item_type text not null check (item_type in ('feature', 'external_link')),
  feature_id text,
  label text,
  url text,
  sort_order integer not null default 0 check (sort_order between 0 and 9999),
  legacy_school_link_id uuid references public.school_links(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint school_menu_items_group_same_workspace
    foreign key (group_id, workspace_id)
    references public.school_menu_groups (id, workspace_id)
    on delete cascade,
  constraint school_menu_items_payload_check check (
    (
      item_type = 'feature'
      and feature_id is not null
      and feature_id ~ '^[a-z0-9][a-z0-9-]{0,47}$'
      and label is null
      and url is null
      and legacy_school_link_id is null
    )
    or (
      item_type = 'external_link'
      and feature_id is null
      and label is not null
      and char_length(btrim(label)) between 1 and 80
      and url is not null
      and private.valid_external_url(url)
    )
  )
);

create unique index if not exists school_menu_items_workspace_feature_idx
  on public.school_menu_items (workspace_id, feature_id)
  where item_type = 'feature';

create unique index if not exists school_menu_items_legacy_link_idx
  on public.school_menu_items (workspace_id, legacy_school_link_id)
  where legacy_school_link_id is not null;

create index if not exists school_menu_items_order_idx
  on public.school_menu_items (workspace_id, group_id, sort_order, id);

create table if not exists public.user_menu_links (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.schools(id) on delete cascade,
  owner_user_id uuid not null references auth.users(id) on delete cascade,
  group_id uuid references public.school_menu_groups(id) on delete set null,
  label text not null check (char_length(btrim(label)) between 1 and 80),
  url text not null check (private.valid_external_url(url)),
  sort_order integer not null default 0 check (sort_order between 0 and 9999),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists user_menu_links_owner_idx
  on public.user_menu_links (workspace_id, owner_user_id, group_id, sort_order, id);

create or replace function private.validate_user_menu_link_group()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.group_id is not null and not exists (
    select 1
    from public.school_menu_groups g
    where g.id = new.group_id
      and g.workspace_id = new.workspace_id
  ) then
    raise exception '해당 학교의 상위 메뉴를 선택해 주세요.' using errcode = '23503';
  end if;
  return new;
end;
$$;

drop trigger if exists user_menu_links_same_workspace_group on public.user_menu_links;
create trigger user_menu_links_same_workspace_group
  before insert or update on public.user_menu_links
  for each row execute function private.validate_user_menu_link_group();

-- Row Level Security: school isolation + admin-only school menu writes + strict owner-only personal links.
alter table public.school_menu_groups enable row level security;
revoke all on public.school_menu_groups from public, anon, authenticated;
grant select on public.school_menu_groups to authenticated;
drop policy if exists school_menu_groups_read on public.school_menu_groups;
create policy school_menu_groups_read on public.school_menu_groups
  for select to authenticated
  using ((select private.workspace_role(workspace_id)) is not null);

alter table public.school_menu_items enable row level security;
revoke all on public.school_menu_items from public, anon, authenticated;
grant select on public.school_menu_items to authenticated;
drop policy if exists school_menu_items_read on public.school_menu_items;
create policy school_menu_items_read on public.school_menu_items
  for select to authenticated
  using ((select private.workspace_role(workspace_id)) is not null);

alter table public.user_menu_links enable row level security;
revoke all on public.user_menu_links from public, anon, authenticated;
grant select, insert, delete on public.user_menu_links to authenticated;
grant update (group_id, label, url, sort_order, updated_at) on public.user_menu_links to authenticated;

drop policy if exists user_menu_links_read on public.user_menu_links;
create policy user_menu_links_read on public.user_menu_links
  for select to authenticated
  using (
    (select auth.uid()) is not null
    and owner_user_id = (select auth.uid())
    and (select private.workspace_role(workspace_id)) is not null
  );

drop policy if exists user_menu_links_insert on public.user_menu_links;
create policy user_menu_links_insert on public.user_menu_links
  for insert to authenticated
  with check (
    (select auth.uid()) is not null
    and owner_user_id = (select auth.uid())
    and (select private.workspace_role(workspace_id)) is not null
  );

drop policy if exists user_menu_links_update on public.user_menu_links;
create policy user_menu_links_update on public.user_menu_links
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

drop policy if exists user_menu_links_delete on public.user_menu_links;
create policy user_menu_links_delete on public.user_menu_links
  for delete to authenticated
  using (
    (select auth.uid()) is not null
    and owner_user_id = (select auth.uid())
    and (select private.workspace_role(workspace_id)) is not null
  );

-- Seed default 4 groups + default internal features + idempotent migration of legacy school_links.
create or replace function private.seed_default_school_menu(target uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  g_academic uuid;
  g_curriculum uuid;
  g_teaching uuid;
  g_work uuid;
  target_link_group uuid;
  hidden text[] := '{}';
  link_row record;
  next_order integer;
begin
  if not exists (select 1 from public.schools where id = target) then
    return;
  end if;

  select coalesce(w.hidden_menus, '{}')
    into hidden
  from public.workspaces w
  where w.id = target;

  if not exists (select 1 from public.school_menu_groups where workspace_id = target) then
    insert into public.school_menu_groups (workspace_id, slug, name, sort_order)
    values (target, 'academic-affairs', '교무·학사', 0)
    returning id into g_academic;

    insert into public.school_menu_groups (workspace_id, slug, name, sort_order)
    values (target, 'curriculum', '교육과정', 1)
    returning id into g_curriculum;

    insert into public.school_menu_groups (workspace_id, slug, name, sort_order)
    values (target, 'teaching-assessment', '수업·평가', 2)
    returning id into g_teaching;

    insert into public.school_menu_groups (workspace_id, slug, name, sort_order)
    values (target, 'school-work', '학교 업무', 3)
    returning id into g_work;

    -- 교무·학사
    if not ('calendar' = any(hidden)) then
      insert into public.school_menu_items (workspace_id, group_id, item_type, feature_id, sort_order)
      values (target, g_academic, 'feature', 'calendar', 0)
      on conflict do nothing;
    end if;
    if not ('plans' = any(hidden)) then
      insert into public.school_menu_items (workspace_id, group_id, item_type, feature_id, sort_order)
      values (target, g_academic, 'feature', 'plans', 10)
      on conflict do nothing;
    end if;
    if not ('calendar' = any(hidden)) then
      insert into public.school_menu_items (workspace_id, group_id, item_type, feature_id, sort_order)
      values (target, g_academic, 'feature', 'calendar-manage', 20)
      on conflict do nothing;
    end if;
    insert into public.school_menu_items (workspace_id, group_id, item_type, feature_id, sort_order)
    values (target, g_academic, 'feature', 'teachers', 30)
    on conflict do nothing;

    -- 교육과정
    if not ('curriculum' = any(hidden)) then
      insert into public.school_menu_items (workspace_id, group_id, item_type, feature_id, sort_order)
      values (target, g_curriculum, 'feature', 'curriculum', 0)
      on conflict do nothing;
    end if;
    if not ('timetable' = any(hidden)) then
      insert into public.school_menu_items (workspace_id, group_id, item_type, feature_id, sort_order)
      values (target, g_curriculum, 'feature', 'timetable', 10)
      on conflict do nothing;
    end if;
    if not ('curriculum' = any(hidden)) then
      insert into public.school_menu_items (workspace_id, group_id, item_type, feature_id, sort_order)
      values (target, g_curriculum, 'feature', 'curriculum-manage', 20)
      on conflict do nothing;
    end if;
    if not ('timetable' = any(hidden)) then
      insert into public.school_menu_items (workspace_id, group_id, item_type, feature_id, sort_order)
      values (target, g_curriculum, 'feature', 'timetable-manage', 30)
      on conflict do nothing;
    end if;
    if not ('lesson-operations' = any(hidden)) then
      insert into public.school_menu_items (workspace_id, group_id, item_type, feature_id, sort_order)
      values (target, g_curriculum, 'feature', 'lesson-operations', 40)
      on conflict do nothing;
    end if;

    -- 수업·평가
    if not ('teaching' = any(hidden)) then
      insert into public.school_menu_items (workspace_id, group_id, item_type, feature_id, sort_order)
      values (target, g_teaching, 'feature', 'teaching', 0)
      on conflict do nothing;
      insert into public.school_menu_items (workspace_id, group_id, item_type, feature_id, sort_order)
      values (target, g_teaching, 'feature', 'teaching-manage', 10)
      on conflict do nothing;
    end if;

    -- 학교 업무 (나의 할 일 first, 학교 설정 always protected)
    if not ('tasks' = any(hidden)) then
      insert into public.school_menu_items (workspace_id, group_id, item_type, feature_id, sort_order)
      values (target, g_work, 'feature', 'tasks', 0)
      on conflict do nothing;
    end if;
    insert into public.school_menu_items (workspace_id, group_id, item_type, feature_id, sort_order)
    values (target, g_work, 'feature', 'settings', 10)
    on conflict do nothing;
  end if;

  -- Idempotently migrate any existing public.school_links rows into school common external links.
  select g.id
    into target_link_group
  from public.school_menu_groups g
  where g.workspace_id = target
  order by case when g.slug = 'school-work' then 0 else 1 end, g.sort_order, g.id
  limit 1;

  if target_link_group is null then
    return;
  end if;

  select coalesce(max(i.sort_order), 10) + 10
    into next_order
  from public.school_menu_items i
  where i.workspace_id = target and i.group_id = target_link_group;

  for link_row in
    select sl.id, left(btrim(sl.name), 80) as clean_name, sl.url
    from public.school_links sl
    where sl.workspace_id = target
      and char_length(btrim(sl.name)) >= 1
      and private.valid_external_url(sl.url)
      and not exists (
        select 1
        from public.school_menu_items mi
        where mi.workspace_id = target
          and mi.legacy_school_link_id = sl.id
      )
    order by sl.position, sl.id
  loop
    insert into public.school_menu_items (
      workspace_id, group_id, item_type, label, url, sort_order, legacy_school_link_id
    )
    values (
      target, target_link_group, 'external_link', link_row.clean_name, link_row.url,
      least(next_order, 9999), link_row.id
    )
    on conflict do nothing;
    next_order := least(next_order + 10, 9999);
  end loop;
end;
$$;

create or replace function private.seed_new_school_menu_trigger()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform private.seed_default_school_menu(new.id);
  return new;
end;
$$;

drop trigger if exists schools_seed_default_menu on public.schools;
create trigger schools_seed_default_menu
  after insert on public.schools
  for each row execute function private.seed_new_school_menu_trigger();

-- Seed all existing schools and migrate existing public.school_links safely & idempotently.
do $$
declare
  s record;
begin
  for s in select id from public.schools order by id loop
    perform private.seed_default_school_menu(s.id);
  end loop;
end;
$$;

-- Atomic save of full school menu structure (admin-only, enforces 'settings' protection,
-- preserves surviving group IDs so user personal links remain attached, and unplaces links of deleted groups).
create or replace function private.save_school_menu_config(target uuid, payload jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  grp jsonb;
  itm jsonb;
  g_idx integer := 0;
  i_idx integer;
  g_id uuid;
  g_name text;
  g_slug text;
  i_id uuid;
  i_type text;
  i_feature text;
  i_label text;
  i_url text;
  i_legacy uuid;
  kept_groups uuid[] := '{}';
  seen_features text[] := '{}';
  has_settings boolean := false;
  total_items integer := 0;
begin
  if actor is null or private.workspace_role(target) is distinct from 'admin' then
    raise exception '학교 관리자만 학교 메뉴를 편집할 수 있습니다.' using errcode = '42501';
  end if;

  if jsonb_typeof(payload) is distinct from 'array' or jsonb_array_length(payload) < 1 or jsonb_array_length(payload) > 30 then
    raise exception '상위 메뉴는 1개 이상 30개 이하로 구성해 주세요.';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(target::text, 73));

  -- Snapshot existing legacy_school_link_id links so edits preserve legacy linkage without duplicating.
  create temporary table if not exists pg_temp._menu_legacy_map (
    item_id uuid primary key,
    legacy_school_link_id uuid
  ) on commit drop;
  delete from pg_temp._menu_legacy_map;
  insert into pg_temp._menu_legacy_map (item_id, legacy_school_link_id)
  select id, legacy_school_link_id
  from public.school_menu_items
  where workspace_id = target and legacy_school_link_id is not null;

  -- First pass: validate entire payload before mutating anything.
  for grp in select value from jsonb_array_elements(payload) loop
    if jsonb_typeof(grp) is distinct from 'object' then
      raise exception '메뉴 그룹 형식이 올바르지 않습니다.';
    end if;
    g_name := btrim(coalesce(grp->>'name', ''));
    if char_length(g_name) not between 1 and 40 then
      raise exception '상위 메뉴 이름은 1~40자로 입력해 주세요.';
    end if;
    if jsonb_typeof(grp->'items') is distinct from 'array' or jsonb_array_length(grp->'items') > 80 then
      raise exception '상위 메뉴당 하위 항목은 최대 80개까지 배치할 수 있습니다.';
    end if;
    for itm in select value from jsonb_array_elements(grp->'items') loop
      if jsonb_typeof(itm) is distinct from 'object' then
        raise exception '하위 메뉴 항목 형식이 올바르지 않습니다.';
      end if;
      i_type := coalesce(itm->>'item_type', '');
      if i_type = 'feature' then
        i_feature := btrim(coalesce(itm->>'feature_id', ''));
        if i_feature !~ '^[a-z0-9][a-z0-9-]{0,47}$' then
          raise exception '기능 식별자가 올바르지 않습니다.';
        end if;
        if i_feature = any(seen_features) then
          raise exception '같은 내부 기능을 중복 배치할 수 없습니다.';
        end if;
        seen_features := array_append(seen_features, i_feature);
        if i_feature = 'settings' then
          has_settings := true;
        end if;
      elsif i_type = 'external_link' then
        i_label := btrim(coalesce(itm->>'label', ''));
        i_url := btrim(coalesce(itm->>'url', ''));
        if char_length(i_label) not between 1 and 80 then
          raise exception '외부 링크 이름은 1~80자로 입력해 주세요.';
        end if;
        if not private.valid_external_url(i_url) then
          raise exception 'http:// 또는 https://로 시작하는 유효한 주소를 입력해 주세요.';
        end if;
      else
        raise exception '지원하지 않는 하위 메뉴 유형입니다.';
      end if;
    end loop;
  end loop;

  if not has_settings then
    raise exception '학교 설정 메뉴는 삭제하거나 숨길 수 없습니다.';
  end if;

  -- Clear slugs on existing groups before reordering/renaming to avoid partial unique collisions.
  update public.school_menu_groups
  set slug = null
  where workspace_id = target;

  -- Delete existing items for target (groups survive so user_menu_links stay intact).
  delete from public.school_menu_items where workspace_id = target;

  -- Upsert groups and insert items in exact order.
  g_idx := 0;
  for grp in select value from jsonb_array_elements(payload) loop
    g_name := btrim(grp->>'name');
    g_slug := nullif(btrim(coalesce(grp->>'slug', '')), '');
    g_id := null;
    if coalesce(grp->>'id', '') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
      select id into g_id
      from public.school_menu_groups
      where id = (grp->>'id')::uuid and workspace_id = target;
    end if;

    if g_id is not null then
      update public.school_menu_groups
      set name = g_name,
          slug = g_slug,
          sort_order = g_idx * 10,
          updated_at = now()
      where id = g_id and workspace_id = target;
    else
      insert into public.school_menu_groups (workspace_id, slug, name, sort_order)
      values (target, g_slug, g_name, g_idx * 10)
      returning id into g_id;
    end if;
    kept_groups := array_append(kept_groups, g_id);

    i_idx := 0;
    for itm in select value from jsonb_array_elements(grp->'items') loop
      i_type := itm->>'item_type';
      if i_type = 'feature' then
        insert into public.school_menu_items (
          workspace_id, group_id, item_type, feature_id, sort_order
        )
        values (
          target, g_id, 'feature', btrim(itm->>'feature_id'), i_idx * 10
        );
      else
        i_id := null;
        i_legacy := null;
        if coalesce(itm->>'id', '') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
          i_id := (itm->>'id')::uuid;
          select m.legacy_school_link_id into i_legacy
          from pg_temp._menu_legacy_map m
          where m.item_id = i_id;
        end if;
        if i_id is not null then
          insert into public.school_menu_items (
            id, workspace_id, group_id, item_type, label, url, sort_order, legacy_school_link_id
          )
          values (
            i_id, target, g_id, 'external_link', btrim(itm->>'label'), btrim(itm->>'url'),
            i_idx * 10, i_legacy
          );
        else
          insert into public.school_menu_items (
            workspace_id, group_id, item_type, label, url, sort_order
          )
          values (
            target, g_id, 'external_link', btrim(itm->>'label'), btrim(itm->>'url'), i_idx * 10
          );
        end if;
      end if;
      i_idx := i_idx + 1;
      total_items := total_items + 1;
    end loop;

    g_idx := g_idx + 1;
  end loop;

  -- Remove deleted groups (ON DELETE SET NULL safely moves any user personal links to unplaced).
  delete from public.school_menu_groups
  where workspace_id = target
    and not (id = any(kept_groups));

  return jsonb_build_object('ok', true, 'group_count', g_idx, 'item_count', total_items);
end;
$$;

-- Reset to canonical 4-group defaults while preserving ALL existing school external links
-- and NEVER deleting any user personal links (personal links in removed groups become unplaced).
create or replace function private.reset_school_menu_config(target uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  g_academic uuid;
  g_curriculum uuid;
  g_teaching uuid;
  g_work uuid;
  ext_row record;
  dest_group uuid;
  next_order integer;
begin
  if actor is null or private.workspace_role(target) is distinct from 'admin' then
    raise exception '학교 관리자만 학교 메뉴를 초기화할 수 있습니다.' using errcode = '42501';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(target::text, 73));

  -- Snapshot all existing school external links with their group slug so zero links are lost.
  create temporary table if not exists pg_temp._reset_ext_links (
    id uuid,
    group_slug text,
    label text,
    url text,
    sort_order integer,
    legacy_school_link_id uuid
  ) on commit drop;
  delete from pg_temp._reset_ext_links;
  insert into pg_temp._reset_ext_links (id, group_slug, label, url, sort_order, legacy_school_link_id)
  select i.id, g.slug, i.label, i.url, i.sort_order, i.legacy_school_link_id
  from public.school_menu_items i
  join public.school_menu_groups g on g.id = i.group_id
  where i.workspace_id = target
    and i.item_type = 'external_link'
  order by g.sort_order, i.sort_order, i.id;

  -- Reuse existing default-slug groups (keeps personal links attached) or create them.
  select id into g_academic from public.school_menu_groups where workspace_id = target and slug = 'academic-affairs';
  if g_academic is null then
    insert into public.school_menu_groups (workspace_id, slug, name, sort_order)
    values (target, 'academic-affairs', '교무·학사', 0) returning id into g_academic;
  else
    update public.school_menu_groups set name = '교무·학사', sort_order = 0, updated_at = now() where id = g_academic;
  end if;

  select id into g_curriculum from public.school_menu_groups where workspace_id = target and slug = 'curriculum';
  if g_curriculum is null then
    insert into public.school_menu_groups (workspace_id, slug, name, sort_order)
    values (target, 'curriculum', '교육과정', 10) returning id into g_curriculum;
  else
    update public.school_menu_groups set name = '교육과정', sort_order = 10, updated_at = now() where id = g_curriculum;
  end if;

  select id into g_teaching from public.school_menu_groups where workspace_id = target and slug = 'teaching-assessment';
  if g_teaching is null then
    insert into public.school_menu_groups (workspace_id, slug, name, sort_order)
    values (target, 'teaching-assessment', '수업·평가', 20) returning id into g_teaching;
  else
    update public.school_menu_groups set name = '수업·평가', sort_order = 20, updated_at = now() where id = g_teaching;
  end if;

  select id into g_work from public.school_menu_groups where workspace_id = target and slug = 'school-work';
  if g_work is null then
    insert into public.school_menu_groups (workspace_id, slug, name, sort_order)
    values (target, 'school-work', '학교 업무', 30) returning id into g_work;
  else
    update public.school_menu_groups set name = '학교 업무', sort_order = 30, updated_at = now() where id = g_work;
  end if;

  -- Clear items and remove non-default groups (personal links in removed groups become group_id = null).
  delete from public.school_menu_items where workspace_id = target;
  delete from public.school_menu_groups
  where workspace_id = target
    and id not in (g_academic, g_curriculum, g_teaching, g_work);

  -- Restore canonical internal features.
  insert into public.school_menu_items (workspace_id, group_id, item_type, feature_id, sort_order) values
    (target, g_academic, 'feature', 'calendar', 0),
    (target, g_academic, 'feature', 'plans', 10),
    (target, g_academic, 'feature', 'calendar-manage', 20),
    (target, g_academic, 'feature', 'teachers', 30),
    (target, g_curriculum, 'feature', 'curriculum', 0),
    (target, g_curriculum, 'feature', 'timetable', 10),
    (target, g_curriculum, 'feature', 'curriculum-manage', 20),
    (target, g_curriculum, 'feature', 'timetable-manage', 30),
    (target, g_curriculum, 'feature', 'lesson-operations', 40),
    (target, g_teaching, 'feature', 'teaching', 0),
    (target, g_teaching, 'feature', 'teaching-manage', 10),
    (target, g_work, 'feature', 'tasks', 0),
    (target, g_work, 'feature', 'settings', 10);

  -- Re-attach all preserved school external links (custom-group links fall back to '학교 업무').
  for ext_row in select * from pg_temp._reset_ext_links loop
    dest_group := case ext_row.group_slug
      when 'academic-affairs' then g_academic
      when 'curriculum' then g_curriculum
      when 'teaching-assessment' then g_teaching
      else g_work
    end;
    select coalesce(max(sort_order), 0) + 10 into next_order
    from public.school_menu_items
    where workspace_id = target and group_id = dest_group;

    insert into public.school_menu_items (
      id, workspace_id, group_id, item_type, label, url, sort_order, legacy_school_link_id
    )
    values (
      ext_row.id, target, dest_group, 'external_link', ext_row.label, ext_row.url,
      least(next_order, 9999), ext_row.legacy_school_link_id
    );
  end loop;

  return jsonb_build_object('ok', true);
end;
$$;

-- Personal menu link RPCs (strictly scoped to caller + member school).
create or replace function private.save_user_menu_link(
  target uuid,
  link_id uuid,
  p_group_id uuid,
  p_label text,
  p_url text
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  clean_label text := btrim(coalesce(p_label, ''));
  clean_url text := btrim(coalesce(p_url, ''));
  next_order integer;
  result_id uuid;
begin
  if actor is null or private.workspace_role(target) is null then
    raise exception '해당 학교에 접근 권한이 없습니다.' using errcode = '42501';
  end if;
  if char_length(clean_label) not between 1 and 80 then
    raise exception '링크 이름은 1~80자로 입력해 주세요.';
  end if;
  if not private.valid_external_url(clean_url) then
    raise exception 'http:// 또는 https://로 시작하는 유효한 주소를 입력해 주세요.';
  end if;
  if p_group_id is not null and not exists (
    select 1 from public.school_menu_groups where id = p_group_id and workspace_id = target
  ) then
    raise exception '선택한 상위 메뉴를 찾을 수 없습니다.';
  end if;

  if link_id is null then
    select coalesce(max(sort_order), 0) + 10 into next_order
    from public.user_menu_links
    where workspace_id = target
      and owner_user_id = actor
      and group_id is not distinct from p_group_id;

    insert into public.user_menu_links (workspace_id, owner_user_id, group_id, label, url, sort_order)
    values (target, actor, p_group_id, clean_label, clean_url, least(next_order, 9999))
    returning id into result_id;
    return result_id;
  end if;

  update public.user_menu_links
  set group_id = p_group_id,
      label = clean_label,
      url = clean_url,
      updated_at = now()
  where id = link_id
    and workspace_id = target
    and owner_user_id = actor
  returning id into result_id;

  if result_id is null then
    raise exception '개인 링크를 찾을 수 없거나 수정 권한이 없습니다.' using errcode = '42501';
  end if;
  return result_id;
end;
$$;

create or replace function private.delete_user_menu_link(target uuid, link_id uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  deleted_id uuid;
begin
  if actor is null or private.workspace_role(target) is null then
    raise exception '해당 학교에 접근 권한이 없습니다.' using errcode = '42501';
  end if;
  delete from public.user_menu_links
  where id = link_id
    and workspace_id = target
    and owner_user_id = actor
  returning id into deleted_id;
  return deleted_id is not null;
end;
$$;

create or replace function private.reorder_user_menu_links(
  target uuid,
  p_group_id uuid,
  ordered_ids uuid[]
)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  idx integer := 0;
  cid uuid;
begin
  if actor is null or private.workspace_role(target) is null then
    raise exception '해당 학교에 접근 권한이 없습니다.' using errcode = '42501';
  end if;
  if ordered_ids is null or cardinality(ordered_ids) = 0 then
    return true;
  end if;

  foreach cid in array ordered_ids loop
    update public.user_menu_links
    set sort_order = idx * 10,
        updated_at = now()
    where id = cid
      and workspace_id = target
      and owner_user_id = actor
      and group_id is not distinct from p_group_id;
    idx := idx + 1;
  end loop;
  return true;
end;
$$;

-- Public RPC wrappers matching EduPlan API conventions.
create or replace function public.save_school_menu_config(target uuid, payload jsonb)
returns jsonb language sql security invoker set search_path = '' as $$
  select private.save_school_menu_config(target, payload);
$$;

create or replace function public.reset_school_menu_config(target uuid)
returns jsonb language sql security invoker set search_path = '' as $$
  select private.reset_school_menu_config(target);
$$;

create or replace function public.save_user_menu_link(
  target uuid,
  link_id uuid,
  p_group_id uuid,
  p_label text,
  p_url text
)
returns uuid language sql security invoker set search_path = '' as $$
  select private.save_user_menu_link(target, link_id, p_group_id, p_label, p_url);
$$;

create or replace function public.delete_user_menu_link(target uuid, link_id uuid)
returns boolean language sql security invoker set search_path = '' as $$
  select private.delete_user_menu_link(target, link_id);
$$;

create or replace function public.reorder_user_menu_links(
  target uuid,
  p_group_id uuid,
  ordered_ids uuid[]
)
returns boolean language sql security invoker set search_path = '' as $$
  select private.reorder_user_menu_links(target, p_group_id, ordered_ids);
$$;

revoke all on function
  private.validate_user_menu_link_group(),
  private.seed_default_school_menu(uuid),
  private.seed_new_school_menu_trigger()
from public, anon, authenticated;

revoke all on function
  private.save_school_menu_config(uuid, jsonb),
  public.save_school_menu_config(uuid, jsonb),
  private.reset_school_menu_config(uuid),
  public.reset_school_menu_config(uuid),
  private.save_user_menu_link(uuid, uuid, uuid, text, text),
  public.save_user_menu_link(uuid, uuid, uuid, text, text),
  private.delete_user_menu_link(uuid, uuid),
  public.delete_user_menu_link(uuid, uuid),
  private.reorder_user_menu_links(uuid, uuid, uuid[]),
  public.reorder_user_menu_links(uuid, uuid, uuid[])
from public, anon;

grant execute on function
  private.save_school_menu_config(uuid, jsonb),
  public.save_school_menu_config(uuid, jsonb),
  private.reset_school_menu_config(uuid),
  public.reset_school_menu_config(uuid),
  private.save_user_menu_link(uuid, uuid, uuid, text, text),
  public.save_user_menu_link(uuid, uuid, uuid, text, text),
  private.delete_user_menu_link(uuid, uuid),
  public.delete_user_menu_link(uuid, uuid),
  private.reorder_user_menu_links(uuid, uuid, uuid[]),
  public.reorder_user_menu_links(uuid, uuid, uuid[])
to authenticated;
