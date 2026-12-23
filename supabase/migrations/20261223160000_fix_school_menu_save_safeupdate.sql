-- Replace pg_temp temporary tables (and their unqualified DELETE statements)
-- inside private.save_school_menu_config and private.reset_school_menu_config
-- with in-memory jsonb snapshots so PostgREST sessions running under
-- Supabase's pg-safeupdate preload succeed reliably without catalog churn.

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
  legacy_map jsonb := '{}'::jsonb;
  existing_ext_ids uuid[] := '{}';
  used_ext_ids uuid[] := '{}';
  kept_groups uuid[] := '{}';
  seen_features text[] := '{}';
  seen_slugs text[] := '{}';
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

  -- Snapshot existing external link IDs and legacy_school_link_id mappings in memory.
  select coalesce(
    jsonb_object_agg(id::text, legacy_school_link_id::text),
    '{}'::jsonb
  )
  into legacy_map
  from public.school_menu_items
  where workspace_id = target
    and legacy_school_link_id is not null;

  select coalesce(array_agg(id), '{}'::uuid[])
  into existing_ext_ids
  from public.school_menu_items
  where workspace_id = target
    and item_type = 'external_link';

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
    if g_slug is not null then
      if g_slug = any(seen_slugs) then
        g_slug := null;
      else
        seen_slugs := array_append(seen_slugs, g_slug);
      end if;
    end if;

    g_id := null;
    if coalesce(grp->>'id', '') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
      select id into g_id
      from public.school_menu_groups
      where id = (grp->>'id')::uuid
        and workspace_id = target
        and not (id = any(kept_groups));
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
          if (itm->>'id')::uuid = any(existing_ext_ids)
             and not ((itm->>'id')::uuid = any(used_ext_ids)) then
            i_id := (itm->>'id')::uuid;
            used_ext_ids := array_append(used_ext_ids, i_id);
            i_legacy := nullif(legacy_map->>(i_id::text), '')::uuid;
          end if;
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

create or replace function private.reset_school_menu_config(target uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  g_academic uuid;
  g_curriculum uuid;
  g_teaching uuid;
  g_work uuid;
  ext_links jsonb := '[]'::jsonb;
  ext_row jsonb;
  dest_group uuid;
  next_order integer;
begin
  if actor is null or private.workspace_role(target) is distinct from 'admin' then
    raise exception '학교 관리자만 학교 메뉴를 초기화할 수 있습니다.' using errcode = '42501';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(target::text, 73));

  -- Snapshot all existing school external links in memory so zero links are lost.
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', i.id,
        'group_slug', g.slug,
        'label', i.label,
        'url', i.url,
        'sort_order', i.sort_order,
        'legacy_school_link_id', i.legacy_school_link_id
      )
      order by g.sort_order, i.sort_order, i.id
    ),
    '[]'::jsonb
  )
  into ext_links
  from public.school_menu_items i
  join public.school_menu_groups g on g.id = i.group_id
  where i.workspace_id = target
    and i.item_type = 'external_link';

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
  for ext_row in select value from jsonb_array_elements(ext_links) loop
    dest_group := case ext_row->>'group_slug'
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
      (ext_row->>'id')::uuid,
      target,
      dest_group,
      'external_link',
      ext_row->>'label',
      ext_row->>'url',
      least(next_order, 9999),
      nullif(ext_row->>'legacy_school_link_id', '')::uuid
    );
  end loop;

  return jsonb_build_object('ok', true);
end;
$$;

revoke all on function
  private.save_school_menu_config(uuid, jsonb),
  private.reset_school_menu_config(uuid)
from public, anon;

grant execute on function
  private.save_school_menu_config(uuid, jsonb),
  private.reset_school_menu_config(uuid)
to authenticated;
