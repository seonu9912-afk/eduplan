-- Personal custom task lists and safe 30-day completed-history retention.
-- All statements are idempotent for safe re-execution and preserve existing tasks,
-- distributed originals, recipient completion statuses, and workspace permissions.

create table if not exists public.school_task_lists (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.schools(id) on delete cascade,
  owner_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 60),
  icon text not null default 'list' check (icon in (
    'list', 'book', 'briefcase', 'users', 'flask', 'calendar',
    'folder', 'star', 'pen', 'clipboard', 'bookmark', 'graduation'
  )),
  sort_order integer not null default 0 check (sort_order >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, owner_id, id)
);

create index if not exists school_task_lists_owner_order
  on public.school_task_lists (workspace_id, owner_id, sort_order, created_at);

alter table public.school_task_lists enable row level security;
revoke all on public.school_task_lists from public, anon, authenticated;
grant select on public.school_task_lists to authenticated;

drop policy if exists school_task_list_read on public.school_task_lists;
create policy school_task_list_read on public.school_task_lists
  for select to authenticated using (
    (select private.workspace_role(workspace_id)) is not null
    and owner_id = (select auth.uid())
  );

alter table public.school_tasks add column if not exists list_id uuid;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'school_tasks_personal_list_only'
      and conrelid = 'public.school_tasks'::regclass
  ) then
    alter table public.school_tasks
      add constraint school_tasks_personal_list_only
      check (kind = 'personal' or list_id is null);
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'school_tasks_list_fkey'
      and conrelid = 'public.school_tasks'::regclass
  ) then
    alter table public.school_tasks
      add constraint school_tasks_list_fkey
      foreign key (workspace_id, owner_id, list_id)
      references public.school_task_lists (workspace_id, owner_id, id);
  end if;
end $$;

create index if not exists school_tasks_owner_list
  on public.school_tasks (workspace_id, academic_year_id, owner_id, list_id)
  where list_id is not null;

-- Safety net: even direct SQL deletes on school_task_lists preserve all personal
-- tasks (incomplete and completed) by detaching them back to the default Personal list.
create or replace function private.detach_tasks_before_list_delete()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.school_tasks
    set list_id = null, updated_at = now()
    where workspace_id = old.workspace_id
      and owner_id = old.owner_id
      and kind = 'personal'
      and list_id = old.id;
  return old;
end $$;

drop trigger if exists school_task_lists_detach_tasks on public.school_task_lists;
create trigger school_task_lists_detach_tasks
  before delete on public.school_task_lists
  for each row execute function private.detach_tasks_before_list_delete();

-- Create or update a user-owned custom task list.
create or replace function private.save_school_task_list(
  target uuid,
  list_id uuid,
  input jsonb
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  clean_name text := btrim(coalesce(input->>'name', ''));
  clean_icon text := coalesce(nullif(btrim(input->>'icon'), ''), 'list');
  existing public.school_task_lists;
  next_order integer;
  list_count integer;
  saved_id uuid;
begin
  if actor is null or private.workspace_role(target) is null then
    raise exception '할 일 목록에 접근할 수 없습니다.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.schools where id = target) then
    raise exception '학교 정보를 확인해 주세요.' using errcode = '42501';
  end if;
  if char_length(clean_name) < 1 or char_length(clean_name) > 60 then
    raise exception '목록 이름은 1~60자로 입력해 주세요.' using errcode = '22023';
  end if;
  if clean_icon not in (
    'list', 'book', 'briefcase', 'users', 'flask', 'calendar',
    'folder', 'star', 'pen', 'clipboard', 'bookmark', 'graduation'
  ) then
    raise exception '지원하지 않는 목록 아이콘입니다.' using errcode = '22023';
  end if;

  select * into existing
    from public.school_task_lists
    where id = list_id
    for update;

  if found then
    if existing.workspace_id <> target or existing.owner_id <> actor then
      raise exception '본인의 목록만 수정할 수 있습니다.' using errcode = '42501';
    end if;
    update public.school_task_lists
      set name = clean_name,
          icon = clean_icon,
          updated_at = now()
      where id = list_id
      returning id into saved_id;
    return saved_id;
  end if;

  select count(*), coalesce(max(sort_order) + 1, 0)
    into list_count, next_order
    from public.school_task_lists
    where workspace_id = target and owner_id = actor;

  if list_count >= 50 then
    raise exception '사용자 지정 목록은 최대 50개까지 만들 수 있습니다.' using errcode = '22023';
  end if;

  insert into public.school_task_lists (id, workspace_id, owner_id, name, icon, sort_order)
    values (coalesce(list_id, gen_random_uuid()), target, actor, clean_name, clean_icon, next_order)
    returning id into saved_id;
  return saved_id;
end $$;

create or replace function public.save_school_task_list(
  target uuid,
  list_id uuid,
  input jsonb
)
returns uuid
language sql
security invoker
set search_path = ''
as $$
  select private.save_school_task_list(target, list_id, input);
$$;

-- Delete a custom list after safely moving all its tasks (active + completed) to Personal (list_id = null).
create or replace function private.delete_school_task_list(
  target uuid,
  list_id uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  existing public.school_task_lists;
begin
  if actor is null or private.workspace_role(target) is null then
    raise exception '할 일 목록에 접근할 수 없습니다.' using errcode = '42501';
  end if;

  select * into existing
    from public.school_task_lists
    where id = list_id and workspace_id = target and owner_id = actor
    for update;

  if not found then
    raise exception '삭제할 목록을 찾을 수 없거나 권한이 없습니다.' using errcode = '42501';
  end if;

  update public.school_tasks as st
    set list_id = null, updated_at = now()
    where st.workspace_id = target
      and st.owner_id = actor
      and st.kind = 'personal'
      and st.list_id = existing.id;

  delete from public.school_task_lists where id = existing.id;
end $$;

create or replace function public.delete_school_task_list(
  target uuid,
  list_id uuid
)
returns void
language sql
security invoker
set search_path = ''
as $$
  select private.delete_school_task_list(target, list_id);
$$;

-- Persist custom list order for the signed-in user within a workspace.
create or replace function private.reorder_school_task_lists(
  target uuid,
  ordered_ids uuid[]
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  distinct_ids uuid[];
  item_id uuid;
  idx integer := 0;
begin
  if actor is null or private.workspace_role(target) is null then
    raise exception '할 일 목록에 접근할 수 없습니다.' using errcode = '42501';
  end if;

  select coalesce(array_agg(u.id order by u.first_pos), '{}'::uuid[])
    into distinct_ids
    from (
      select val as id, min(ord) as first_pos
      from unnest(coalesce(ordered_ids, '{}'::uuid[])) with ordinality as t(val, ord)
      group by val
    ) u;

  if exists (
    select 1
    from unnest(distinct_ids) as x(id)
    where not exists (
      select 1 from public.school_task_lists l
      where l.id = x.id and l.workspace_id = target and l.owner_id = actor
    )
  ) then
    raise exception '본인의 목록만 순서를 변경할 수 있습니다.' using errcode = '42501';
  end if;

  foreach item_id in array distinct_ids loop
    update public.school_task_lists
      set sort_order = idx, updated_at = now()
      where id = item_id and workspace_id = target and owner_id = actor;
    idx := idx + 1;
  end loop;

  for item_id in
    select id from public.school_task_lists
    where workspace_id = target and owner_id = actor
      and not (id = any(distinct_ids))
    order by sort_order, created_at, id
  loop
    update public.school_task_lists
      set sort_order = idx, updated_at = now()
      where id = item_id and workspace_id = target and owner_id = actor;
    idx := idx + 1;
  end loop;
end $$;

create or replace function public.reorder_school_task_lists(
  target uuid,
  ordered_ids uuid[]
)
returns void
language sql
security invoker
set search_path = ''
as $$
  select private.reorder_school_task_lists(target, ordered_ids);
$$;

-- Extend save_school_task to support optional list_id for personal tasks only.
create or replace function private.save_school_task(
  target uuid,
  year_id uuid,
  task uuid,
  expected_version integer,
  input jsonb
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  school_year integer;
  actor_name text;
  old_task public.school_tasks;
  saved public.school_tasks;
  mode text := input->>'kind';
  stored_title text := btrim(input->>'title');
  source_id text := nullif(input->>'source_business_id', '');
  source_row jsonb;
  audience uuid[];
  has_list_key boolean := (input ? 'list_id');
  target_list_id uuid := nullif(input->>'list_id', '')::uuid;
begin
  if actor is null or private.workspace_role(target) is null then
    raise exception '학교 할 일에 접근할 수 없습니다.' using errcode = '42501';
  end if;
  select y.year into school_year
    from public.academic_years y
    join public.schools s on s.id = y.workspace_id
    where y.workspace_id = target and y.id = year_id;
  if not found then
    raise exception '학교 학년도를 확인해 주세요.' using errcode = '42501';
  end if;
  if mode is null or mode not in ('personal', 'distributed') or expected_version is null or expected_version < 0 then
    raise exception '할 일 정보를 확인해 주세요.' using errcode = '22023';
  end if;

  if mode = 'distributed' and target_list_id is not null then
    raise exception '학교 배포 업무는 개인 또는 사용자 지정 목록에 배정할 수 없습니다.' using errcode = '22023';
  end if;
  if mode = 'personal' and target_list_id is not null then
    if not exists (
      select 1 from public.school_task_lists l
      where l.id = target_list_id and l.workspace_id = target and l.owner_id = actor
    ) then
      raise exception '선택한 목록에 접근할 수 없습니다.' using errcode = '42501';
    end if;
  end if;

  if expected_version > 0 then
    select * into old_task
      from public.school_tasks
      where id = task and workspace_id = target and academic_year_id = year_id
        and owner_id = actor and kind = mode
      for update;
    if not found then
      raise exception '작성자만 업무를 수정할 수 있습니다.' using errcode = '42501';
    end if;
    if old_task.version <> expected_version or old_task.cancelled_at is not null then
      raise exception '업무 상태가 변경되었습니다. 새로고침해 주세요.' using errcode = '40001';
    end if;
    if old_task.source_business_id is distinct from source_id then
      raise exception '배포한 업무의 원본 연결은 변경할 수 없습니다.' using errcode = '22023';
    end if;
  end if;

  if mode = 'distributed' then
    select s.display_name into actor_name
      from private.school_task_staff(target, year_id) s
      where s.user_id = actor;
    if expected_version = 0 and actor_name is null then
      raise exception '재직 교원 명부에 연결된 계정만 배포할 수 있습니다.' using errcode = '42501';
    end if;
  end if;

  if source_id is not null and expected_version = 0 then
    if exists (select 1 from private.work_years where workspace_id = target and academic_year_id = year_id) then
      select item into source_row
        from private.work_entries
        where workspace_id = target and academic_year_id = year_id and id = source_id and deleted_at is null;
    else
      select b.item into source_row
        from (
          select p.payload from public.school_plan_publications p
          where p.workspace_id = target and p.academic_year_id = year_id and p.domain = 'plans'
            and p.starts_on <= greatest(make_date(school_year, 3, 1),
              least((now() at time zone 'Asia/Seoul')::date, make_date(school_year + 1, 3, 1) - 1))
          order by p.starts_on desc, p.source_version desc, p.published_at desc
          limit 1
        ) release
        cross join lateral jsonb_array_elements(release.payload->'business') b(item)
        where b.item->>'id' = source_id
        limit 1;
    end if;
    if source_row is null then
      raise exception '적용 중인 공개 업무계획을 선택해 주세요.' using errcode = '22023';
    end if;
    stored_title := left(btrim(source_row->>'text'), 200);
  elsif source_id is not null then
    stored_title := old_task.title;
  end if;

  if expected_version = 0 then
    insert into public.school_tasks (
      id, workspace_id, academic_year_id, owner_id, author_name, kind, title, description,
      department, due_date, due_time, resources, submission_url, source_business_id,
      deadline_from_source, list_id
    )
    values (
      task, target, year_id, actor, actor_name, mode, stored_title, coalesce(input->>'description', ''),
      coalesce(input->>'department', ''), (input->>'due_date')::date, (input->>'due_time')::time,
      coalesce(input->'resources', '[]'), input->>'submission_url', source_id,
      coalesce((input->>'deadline_from_source')::boolean, false),
      case when mode = 'personal' then target_list_id else null end
    )
    returning * into saved;

    if mode = 'distributed' then
      audience := private.add_school_task_recipients(saved, input->'audience');
      perform private.notify_school_task(saved, audience, '새 업무 배포', saved.title);
    end if;
  else
    update public.school_tasks
      set title = stored_title,
          description = coalesce(input->>'description', ''),
          department = coalesce(input->>'department', ''),
          due_date = (input->>'due_date')::date,
          due_time = (input->>'due_time')::time,
          resources = coalesce(input->'resources', '[]'),
          submission_url = input->>'submission_url',
          deadline_from_source = coalesce((input->>'deadline_from_source')::boolean, false),
          list_id = case when mode = 'personal' and has_list_key then target_list_id else list_id end,
          version = version + 1,
          updated_at = now()
      where id = task
      returning * into saved;

    if mode = 'distributed' and
      (saved.title, saved.description, saved.department, saved.due_date, saved.due_time, saved.resources, saved.submission_url, saved.deadline_from_source)
      is distinct from
      (old_task.title, old_task.description, old_task.department, old_task.due_date, old_task.due_time, old_task.resources, old_task.submission_url, old_task.deadline_from_source)
    then
      select array_agg(r.user_id) into audience
        from public.school_task_recipients r
        where r.task_id = task and r.removed_at is null;
      perform private.notify_school_task(
        saved,
        audience,
        case when (saved.due_date, saved.due_time, saved.deadline_from_source)
          is distinct from (old_task.due_date, old_task.due_time, old_task.deadline_from_source)
          then '업무 마감 변경' else '업무 변경' end,
        saved.title
      );
    end if;
  end if;
  return saved.id;
end $$;

-- Extend change_school_task to support moving personal tasks across personal/custom lists.
create or replace function private.change_school_task(
  target uuid,
  task uuid,
  expected_version integer,
  command text,
  input jsonb
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  t public.school_tasks;
  audience uuid[];
  affected uuid;
  recipient uuid;
  complete boolean := (input->>'completed')::boolean;
  target_list_id uuid;
begin
  if actor is null or private.workspace_role(target) is null then
    raise exception '학교 할 일에 접근할 수 없습니다.' using errcode = '42501';
  end if;
  select * into t
    from public.school_tasks
    where id = task and workspace_id = target and (
      owner_id = actor or (command = 'complete' and exists (
        select 1 from public.school_task_recipients r
        where r.task_id = task and r.user_id = actor and r.removed_at is null
      ))
    )
    for update;
  if not found then
    raise exception '이 할 일을 변경할 수 없습니다.' using errcode = '42501';
  end if;
  if t.version is distinct from expected_version or t.cancelled_at is not null then
    raise exception '업무 상태가 변경되었습니다. 새로고침해 주세요.' using errcode = '40001';
  end if;

  if command = 'complete' and complete is not null then
    if t.kind = 'personal' then
      update public.school_tasks
        set completed_at = case when complete then coalesce(completed_at, now()) else null end,
            version = version + 1,
            updated_at = now()
        where id = task;
    else
      update public.school_task_recipients
        set completed_at = case when complete then coalesce(completed_at, now()) else null end
        where task_id = task and user_id = actor and removed_at is null;
      if not found then
        raise exception '수신 교원만 완료 상태를 변경할 수 있습니다.' using errcode = '42501';
      end if;
    end if;
    return;
  end if;

  if command = 'move' then
    if t.kind <> 'personal' or t.owner_id <> actor then
      raise exception '학교 배포 업무는 다른 목록으로 이동할 수 없습니다.' using errcode = '42501';
    end if;
    target_list_id := nullif(input->>'list_id', '')::uuid;
    if target_list_id is not null and not exists (
      select 1 from public.school_task_lists l
      where l.id = target_list_id and l.workspace_id = target and l.owner_id = actor
    ) then
      raise exception '선택한 목록에 접근할 수 없습니다.' using errcode = '42501';
    end if;
    update public.school_tasks
      set list_id = target_list_id,
          version = version + 1,
          updated_at = now()
      where id = task;
    return;
  end if;

  if command = 'delete' and t.kind = 'personal' then
    delete from public.school_tasks where id = task;
    return;
  end if;

  if t.kind <> 'distributed' or command is null or command not in ('cancel', 'add', 'remove', 'redo') then
    raise exception '할 일 변경 내용을 확인해 주세요.' using errcode = '22023';
  end if;

  if command = 'add' and not exists (
    select 1 from private.school_task_staff(target, t.academic_year_id) s where s.user_id = actor
  ) then
    raise exception '명부에 연결된 재직 교원만 수신자를 추가할 수 있습니다.' using errcode = '42501';
  end if;

  update public.school_tasks
    set version = version + 1,
        updated_at = now(),
        cancelled_at = case when command = 'cancel' then now() else cancelled_at end
    where id = task
    returning * into t;

  if command = 'cancel' then
    select array_agg(r.user_id) into audience
      from public.school_task_recipients r
      where r.task_id = task and r.removed_at is null;
    perform private.notify_school_task(t, audience, '업무 취소', t.title);
  elsif command = 'add' then
    audience := private.add_school_task_recipients(t, input->'audience');
    perform private.notify_school_task(t, audience, '새 업무 배포', t.title);
  else
    recipient := (input->>'teacher_id')::uuid;
    if command = 'remove' then
      update public.school_task_recipients
        set removed_at = now()
        where task_id = task and teacher_id = recipient and removed_at is null
        returning user_id into affected;
      if not found then
        raise exception '현재 수신자를 확인해 주세요.' using errcode = '22023';
      end if;
      perform private.notify_school_task(t, array[affected], '업무 배포 대상 제외', t.title);
    else
      update public.school_task_recipients
        set completed_at = null
        where task_id = task and teacher_id = recipient and removed_at is null and completed_at is not null
        returning user_id into affected;
      if not found then
        raise exception '완료한 수신자에게만 재수행을 요청할 수 있습니다.' using errcode = '22023';
      end if;
      perform private.notify_school_task(t, array[affected], '업무 재수행 요청', t.title);
    end if;
  end if;
end $$;

-- 30-day retention cleanup for expired personal completed tasks ONLY.
-- Distributed tasks and recipient records are NEVER deleted or modified here,
-- preserving school originals, sender progress tracking, and other users' records.
create or replace function private.cleanup_expired_completed_tasks(retention_days integer default 30)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  removed integer;
begin
  delete from public.school_tasks
    where kind = 'personal'
      and completed_at is not null
      and completed_at < now() - make_interval(days => greatest(coalesce(retention_days, 30), 1));
  get diagnostics removed = row_count;
  return removed;
end $$;

-- Scoped authenticated helper so a signed-in user's own expired personal completed
-- records can be cleaned safely on read without touching any other user or distributed task.
create or replace function private.cleanup_my_expired_personal_tasks(
  target uuid,
  retention_days integer default 30
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  removed integer;
begin
  if actor is null or private.workspace_role(target) is null then
    return 0;
  end if;
  delete from public.school_tasks
    where workspace_id = target
      and owner_id = actor
      and kind = 'personal'
      and completed_at is not null
      and completed_at < now() - make_interval(days => greatest(coalesce(retention_days, 30), 1));
  get diagnostics removed = row_count;
  return removed;
end $$;

create or replace function public.cleanup_my_expired_personal_tasks(
  target uuid,
  retention_days integer default 30
)
returns integer
language sql
security invoker
set search_path = ''
as $$
  select private.cleanup_my_expired_personal_tasks(target, retention_days);
$$;

revoke all on function private.detach_tasks_before_list_delete(),
  private.cleanup_expired_completed_tasks(integer)
  from public, anon, authenticated;
grant execute on function private.cleanup_expired_completed_tasks(integer) to service_role;

revoke all on function
  private.save_school_task_list(uuid, uuid, jsonb),
  public.save_school_task_list(uuid, uuid, jsonb),
  private.delete_school_task_list(uuid, uuid),
  public.delete_school_task_list(uuid, uuid),
  private.reorder_school_task_lists(uuid, uuid[]),
  public.reorder_school_task_lists(uuid, uuid[]),
  private.cleanup_my_expired_personal_tasks(uuid, integer),
  public.cleanup_my_expired_personal_tasks(uuid, integer)
  from public, anon;

grant execute on function
  private.save_school_task_list(uuid, uuid, jsonb),
  public.save_school_task_list(uuid, uuid, jsonb),
  private.delete_school_task_list(uuid, uuid),
  public.delete_school_task_list(uuid, uuid),
  private.reorder_school_task_lists(uuid, uuid[]),
  public.reorder_school_task_lists(uuid, uuid[]),
  private.cleanup_my_expired_personal_tasks(uuid, integer),
  public.cleanup_my_expired_personal_tasks(uuid, integer)
  to authenticated;

-- Register a daily pg_cron cleanup job when pg_cron is installed (skipped in local PGlite).
do $$
begin
  if exists (select 1 from pg_namespace where nspname = 'cron')
    and exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'cron' and p.proname = 'schedule')
  then
    if exists (select 1 from cron.job where jobname = 'cleanup-expired-personal-tasks') then
      perform cron.unschedule('cleanup-expired-personal-tasks');
    end if;
    perform cron.schedule(
      'cleanup-expired-personal-tasks',
      '15 18 * * *',
      'select private.cleanup_expired_completed_tasks(30);'
    );
  end if;
exception when others then
  -- Do not block migration if cron permissions are restricted in an environment.
  null;
end $$;
