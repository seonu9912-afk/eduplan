-- Forward-only migration: explicit curriculum area/group metadata, atomic draft promotion + save,
-- same-name subjects across distinct (group, area), and enriched publication metadata.

-- 1. Scope subject uniqueness by (workspace_id, group_id, area, name) while keeping legacy rows (area='') readable.
alter table public.subjects
  add column if not exists area text not null default ''
  check (area in ('', 'subject', 'autonomy', 'creative', 'free'));

alter table public.subjects drop constraint if exists subjects_workspace_id_name_key;
alter table public.subjects
  add constraint subjects_workspace_group_area_name_key unique (workspace_id, group_id, area, name);

create or replace function private.create_curriculum_draft(
  target uuid,
  cohort integer,
  draft_rows jsonb,
  draft_unit text,
  draft_source text
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  grade_limit integer;
  school_type text;
  p uuid;
  g uuid;
  s uuid;
  r jsonb;
  i integer;
  amount integer;
begin
  grade_limit := private.lock_workspace_grade_count(target);
  select w.school_type into school_type from public.workspaces w where w.id = target;
  if cohort is null or cohort not between (case when school_type = '초등학교' then 2028 else 2025 end) and 2100 then
    raise exception '총론의 시행 시점에 맞는 입학년도를 선택해 주세요.';
  end if;
  if draft_unit is distinct from (case when school_type = '고등학교' then 'credits' else 'hours' end)
     or draft_source is null or length(draft_source) not between 1 and 300 then
    raise exception '초안 기준과 단위를 확인해 주세요.';
  end if;
  if jsonb_typeof(draft_rows) is distinct from 'array' then
    raise exception '초안 교과군을 확인해 주세요.';
  end if;
  if jsonb_array_length(draft_rows) not between 1 and 30 then
    raise exception '초안 교과군을 확인해 주세요.';
  end if;
  insert into public.curriculum_plans(workspace_id, cohort_year, unit, source)
    values (target, cohort, draft_unit, draft_source) returning id into p;
  for r in select value from jsonb_array_elements(draft_rows) loop
    if jsonb_typeof(r->'name') is distinct from 'string'
       or length(trim(r->>'name')) not between 1 and 50
       or jsonb_typeof(r->'values') is distinct from 'array' then
      raise exception '초안 교과군을 확인해 주세요.';
    end if;
    if jsonb_array_length(r->'values') <> grade_limit * 2 then
      raise exception '학교급별 학기를 확인해 주세요.';
    end if;
    insert into public.subject_groups(workspace_id, name)
      values (target, r->>'name') on conflict (workspace_id, name) do nothing;
    select id into g from public.subject_groups where workspace_id = target and name = r->>'name';
    insert into public.subjects(workspace_id, group_id, area, name)
      values (target, g, '', '[초안] ' || (r->>'name'))
      on conflict (workspace_id, group_id, area, name) do nothing;
    select id into s from public.subjects
      where workspace_id = target and group_id = g and area = '' and name = '[초안] ' || (r->>'name');
    for i in 0..grade_limit * 2 - 1 loop
      if jsonb_typeof(r->'values'->i) is distinct from 'number' or (r->'values'->>i) !~ '^[0-9]+$' then
        raise exception '시수·학점은 정수여야 합니다.';
      end if;
      amount := (r->'values'->>i)::integer;
      if amount not between 0 and 2000 then
        raise exception '시수·학점 범위를 확인해 주세요.';
      end if;
      if amount > 0 then
        insert into public.curriculum_hours(workspace_id, plan_id, subject_id, grade, semester, hours)
          values (target, p, s, i / 2 + 1, i % 2 + 1, amount);
      end if;
    end loop;
  end loop;
  insert into public.activity_log(workspace_id, actor_id, action, label)
    values (target, auth.uid(), 'create', cohort || '학년도 입학생 총론 기반 초안');
  return p;
end $$;

-- 2. Include explicit subjectMeta, weeks, termWeeks, inputBasis, freeSemesters, autonomyGroupKeys,
-- and sportsPeSubstitution in published curriculum snapshots (never drafts or layout notes).
create or replace function private.school_curriculum_publications(target uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(to_jsonb(rows) order by rows.cohort_year desc, rows.applied_on desc, rows.confirmed_at desc, rows.version desc, rows.id), '[]')
  from (
    select s.id, p.cohort_year, s.confirmed_at, s.version, s.hours, s.starts_on, s.change_note, s.subject_names, p.unit,
      coalesce(s.starts_on, (s.confirmed_at at time zone 'Asia/Seoul')::date) applied_on,
      case when s.document->>'format' = 'eduplan-curriculum-v2' then jsonb_strip_nulls(jsonb_build_object(
        'format', s.document->'format',
        'weeks', case when jsonb_typeof(s.document->'weeks') = 'object' then s.document->'weeks' else null end,
        'termWeeks', case when jsonb_typeof(s.document->'termWeeks') = 'object' then s.document->'termWeeks' else null end,
        'freeSemesters', case when jsonb_typeof(s.document->'freeSemesters') = 'array' then s.document->'freeSemesters' else null end,
        'autonomyGroupKeys', case when jsonb_typeof(s.document->'autonomyGroupKeys') = 'object' then s.document->'autonomyGroupKeys' else null end,
        'sportsPeSubstitution', case when jsonb_typeof(s.document->'sportsPeSubstitution') = 'object' then s.document->'sportsPeSubstitution' else null end,
        'inputBasis', case when jsonb_typeof(s.document->'inputBasis') = 'object' then s.document->'inputBasis' else null end,
        'subjectMeta', case when jsonb_typeof(s.document->'subjectMeta') = 'object' then s.document->'subjectMeta' else null end,
        'cells', coalesce((
          select jsonb_agg(jsonb_build_object(
            'subjectId', cell->'subjectId',
            'grade', cell->'grade',
            'semester', cell->'semester',
            'weekly', cell->'weekly',
            'manual', cell->'manual',
            'adjustments', coalesce((
              select jsonb_agg(jsonb_build_object('kind', a->'kind', 'hours', a->'hours'))
              from jsonb_array_elements(case when jsonb_typeof(cell->'adjustments') = 'array' then cell->'adjustments' else '[]'::jsonb end) a
            ), '[]'::jsonb)
          ))
          from jsonb_array_elements(case when jsonb_typeof(s.document->'cells') = 'array' then s.document->'cells' else '[]'::jsonb end) cell
        ), '[]'::jsonb),
        'choiceSets', coalesce((
          select jsonb_agg(jsonb_build_object(
            'grade', cs->'grade',
            'semester', cs->'semester',
            'subjectIds', cs->'subjectIds',
            'requiredCount', cs->'requiredCount'
          ))
          from jsonb_array_elements(case when jsonb_typeof(s.document->'choiceSets') = 'array' then s.document->'choiceSets' else '[]'::jsonb end) cs
        ), '[]'::jsonb)
      )) else null end as design
    from public.curriculum_design_snapshots s
    join public.curriculum_plans p on p.id = s.plan_id and p.workspace_id = s.workspace_id
    where s.workspace_id = target and private.workspace_role(target) is not null
      and (s.starts_on is null or s.starts_on <= (now() at time zone 'Asia/Seoul')::date)
  ) rows
$$;

-- 3. Allow draft-only saves (when cells is empty but sheet.drafts has rows) and validate subjectMeta object shape.
do $patch$
declare
  definition text := pg_get_functiondef('private.curriculum_design_save(uuid,integer,integer,jsonb)'::regprocedure);
  old_count text := 'if row_count<=0 or row_count>3600 then raise exception ''편성표 항목 개수를 확인해 주세요.''; end if;';
  new_count text := 'if row_count>3600 or (row_count<=0 and coalesce(case when jsonb_typeof(next_document->''sheet''->''drafts'')=''array'' then jsonb_array_length(next_document->''sheet''->''drafts'') else 0 end,0)<=0) then raise exception ''편성표 항목 개수를 확인해 주세요.''; end if;'
    || E'\n  if next_document ? ''subjectMeta'' and jsonb_typeof(next_document->''subjectMeta'') is distinct from ''object'' then raise exception ''과목 분류 메타 형식을 확인해 주세요.''; end if;';
begin
  if position(old_count in definition) = 0 then
    raise exception 'Existing curriculum_design_save row_count check differs; review before migrating';
  end if;
  definition := replace(definition, old_count, new_count);
  execute definition;
end;
$patch$;

-- 4. Atomic save RPC: creates missing groups/subjects idempotently, remaps tempIds everywhere,
-- and saves the curriculum document in a single transaction (all succeed or all roll back).
create or replace function private.curriculum_design_save_atomic(
  target_plan uuid,
  expected_plan_version integer,
  expected_doc_version integer,
  next_document jsonb,
  new_entries jsonb default '[]'::jsonb
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  p record;
  lockrow public.curriculum_design_locks%rowtype;
  current_doc_version integer;
  current_doc_closed boolean := false;
  entry jsonb;
  temp_id text;
  area_val text;
  group_name text;
  subj_name text;
  g_id uuid;
  s_id uuid;
  existing_g uuid;
  existing_s uuid;
  id_map jsonb := '{}'::jsonb;
  created_groups jsonb := '[]'::jsonb;
  created_subjects jsonb := '[]'::jsonb;
  doc_text text;
  remapped_doc jsonb;
  filtered_drafts jsonb;
  save_result jsonb;
  k text;
  v text;
begin
  select id, workspace_id, cohort_year, version into p from public.curriculum_plans where id = target_plan;
  if p.id is null then
    raise exception '교육과정 편성표를 찾지 못했습니다.';
  end if;
  if auth.uid() is null or not private.can_plan(p.workspace_id, 'curriculum') then
    raise exception '편집 권한이 없습니다.' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(target_plan::text, 6));
  select * into lockrow from public.curriculum_design_locks where plan_id = target_plan for update;
  if lockrow.editor_id is distinct from auth.uid() or lockrow.expires_at <= now() then
    raise exception '편집권이 없거나 만료되었습니다. 편집권을 다시 획득해 주세요.';
  end if;
  perform 1 from public.workspaces where id = p.workspace_id for share;
  select version, (document @> '{"closed":true}'::jsonb)
    into current_doc_version, current_doc_closed
    from public.curriculum_design_documents where plan_id = target_plan for update;
  if current_doc_closed then
    raise exception '마감된 교육과정입니다. 먼저 마감을 취소하세요.';
  end if;
  if p.version is distinct from expected_plan_version or coalesce(current_doc_version, 0) <> expected_doc_version then
    raise exception '다른 편집본이 저장되었습니다. 최신 자료를 다시 확인해 주세요.';
  end if;
  if jsonb_typeof(new_entries) is distinct from 'array' or jsonb_array_length(new_entries) > 200 then
    raise exception '새 교과목 목록 형식을 확인해 주세요.';
  end if;

  remapped_doc := next_document;

  for entry in select value from jsonb_array_elements(new_entries) loop
    temp_id := coalesce(entry->>'tempId', '');
    area_val := coalesce(entry->>'area', '');
    group_name := btrim(coalesce(entry->>'group', ''));
    subj_name := btrim(coalesce(entry->>'name', ''));
    if temp_id !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
       or temp_id = target_plan::text or temp_id = p.workspace_id::text then
      raise exception '새 행 임시 식별자를 확인해 주세요.';
    end if;
    if area_val not in ('subject', 'autonomy', 'creative', 'free') then
      raise exception '영역을 확인해 주세요.';
    end if;
    if length(group_name) not between 1 and 60 or length(subj_name) not between 1 and 60 then
      raise exception '교과(군)과 교과목·활동명은 각각 1~60자로 입력하세요.';
    end if;

    select id into existing_g from public.subject_groups
      where workspace_id = p.workspace_id and name = group_name;
    if existing_g is null then
      insert into public.subject_groups(workspace_id, name)
        values (p.workspace_id, group_name)
        on conflict (workspace_id, name) do nothing
        returning id into g_id;
      if g_id is null then
        select id into g_id from public.subject_groups
          where workspace_id = p.workspace_id and name = group_name;
      else
        created_groups := created_groups || jsonb_build_array(
          jsonb_build_object('id', g_id, 'workspace_id', p.workspace_id, 'school_id', null, 'name', group_name)
        );
      end if;
    else
      g_id := existing_g;
    end if;

    -- Idempotent lookup: match exact (workspace, group, area, name) first, then legacy area=''
    select id into existing_s from public.subjects
      where workspace_id = p.workspace_id and group_id = g_id and area = area_val and name = subj_name
      limit 1;
    if existing_s is null then
      select id into existing_s from public.subjects
        where workspace_id = p.workspace_id and group_id = g_id and area = '' and name = subj_name
        limit 1;
    end if;
    if existing_s is null then
      insert into public.subjects(workspace_id, group_id, area, name)
        values (p.workspace_id, g_id, area_val, subj_name)
        on conflict (workspace_id, group_id, area, name) do nothing
        returning id into s_id;
      if s_id is null then
        select id into s_id from public.subjects
          where workspace_id = p.workspace_id and group_id = g_id and area = area_val and name = subj_name;
      else
        created_subjects := created_subjects || jsonb_build_array(
          jsonb_build_object('id', s_id, 'workspace_id', p.workspace_id, 'school_id', null, 'group_id', g_id, 'name', subj_name)
        );
      end if;
    else
      s_id := existing_s;
    end if;

    id_map := id_map || jsonb_build_object(temp_id, s_id::text);
  end loop;

  if id_map <> '{}'::jsonb then
    -- Strip promoted rows from sheet.drafts before remapping UUIDs
    if jsonb_typeof(remapped_doc->'sheet'->'drafts') = 'array' then
      select coalesce(jsonb_agg(d), '[]'::jsonb) into filtered_drafts
        from jsonb_array_elements(remapped_doc->'sheet'->'drafts') d
        where not (id_map ? (d->>'id'));
      remapped_doc := jsonb_set(remapped_doc, '{sheet,drafts}', filtered_drafts);
    end if;

    -- Remap every tempId UUID occurrence across cells, subjectMeta, inputBasis, choiceSets, sheet.order, layout, presentation
    doc_text := remapped_doc::text;
    for k, v in select key, value from jsonb_each_text(id_map) loop
      doc_text := replace(doc_text, k, v);
    end loop;
    remapped_doc := doc_text::jsonb;

    -- If a promoted draft matched a previously excluded subject, un-exclude it and keep the newly promoted cell values
    if jsonb_typeof(remapped_doc->'excludedSubjectIds') = 'array' then
      remapped_doc := jsonb_set(
        remapped_doc,
        '{excludedSubjectIds}',
        coalesce((
          select jsonb_agg(elem)
          from jsonb_array_elements(remapped_doc->'excludedSubjectIds') elem
          where not exists (
            select 1 from jsonb_each_text(id_map) m where m.value = trim(both '"' from elem::text)
          )
        ), '[]'::jsonb)
      );
    end if;

    -- Deduplicate cells by (subjectId, grade, semester), preferring the later (newly promoted) entry
    if jsonb_typeof(remapped_doc->'cells') = 'array' then
      remapped_doc := jsonb_set(
        remapped_doc,
        '{cells}',
        coalesce((
          select jsonb_agg(cell order by ord)
          from (
            select distinct on (c->>'subjectId', c->>'grade', c->>'semester')
              c as cell, ord
            from jsonb_array_elements(remapped_doc->'cells') with ordinality as t(c, ord)
            order by c->>'subjectId', c->>'grade', c->>'semester', ord desc
          ) dedup
        ), '[]'::jsonb)
      );
    end if;

    -- Deduplicate sheet.order preserving first position
    if jsonb_typeof(remapped_doc->'sheet'->'order') = 'array' then
      remapped_doc := jsonb_set(
        remapped_doc,
        '{sheet,order}',
        coalesce((
          select jsonb_agg(id_val order by first_ord)
          from (
            select distinct on (elem) elem as id_val, ord as first_ord
            from jsonb_array_elements(remapped_doc->'sheet'->'order') with ordinality as t(elem, ord)
            order by elem, ord asc
          ) dedup_order
        ), '[]'::jsonb)
      );
    end if;
  end if;

  save_result := private.curriculum_design_save(
    target_plan,
    expected_plan_version,
    expected_doc_version,
    remapped_doc
  );

  return save_result || jsonb_build_object(
    'idMap', id_map,
    'createdGroups', created_groups,
    'createdSubjects', created_subjects
  );
end $$;

create or replace function public.curriculum_design_save_atomic(
  target_plan uuid,
  expected_plan_version integer,
  expected_doc_version integer,
  next_document jsonb,
  new_entries jsonb default '[]'::jsonb
) returns jsonb
language sql security invoker set search_path = '' as $$
  select private.curriculum_design_save_atomic(
    target_plan,
    expected_plan_version,
    expected_doc_version,
    next_document,
    new_entries
  );
$$;

revoke all on function private.curriculum_design_save_atomic(uuid, integer, integer, jsonb, jsonb),
  public.curriculum_design_save_atomic(uuid, integer, integer, jsonb, jsonb) from public, anon;
grant execute on function private.curriculum_design_save_atomic(uuid, integer, integer, jsonb, jsonb),
  public.curriculum_design_save_atomic(uuid, integer, integer, jsonb, jsonb) to authenticated;
