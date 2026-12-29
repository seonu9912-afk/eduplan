-- Flags belong to one authenticated reader. The task policy checks membership and receipt.
create table public.school_task_flags (
  workspace_id uuid not null,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  task_id uuid not null references public.school_tasks(id) on delete cascade,
  primary key (workspace_id,user_id,task_id)
);
create index school_task_flags_task on public.school_task_flags(task_id);
alter table public.school_task_flags enable row level security;
revoke all on public.school_task_flags from public, anon, authenticated;
grant select, insert, delete on public.school_task_flags to authenticated;
create policy own_visible_task_flags on public.school_task_flags
  for all to authenticated using (
    user_id = (select auth.uid()) and exists (
      select from public.school_tasks t where t.id=school_task_flags.task_id
      and t.workspace_id=school_task_flags.workspace_id and t.cancelled_at is null
    )
  );

create table public.school_task_groups (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.schools(id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 50),
  members uuid[] not null check (cardinality(members) between 1 and 1000),
  unique(workspace_id,user_id,name)
);
alter table public.school_task_groups enable row level security;
revoke all on public.school_task_groups from public, anon, authenticated;
grant select, insert, delete, update(name,members) on public.school_task_groups to authenticated;
create policy own_groups on public.school_task_groups for all to authenticated using (
  user_id=(select auth.uid()) and (select private.workspace_role(workspace_id)) is not null
);

-- Keep delivery validation on school_task_staff. Only add metadata to the existing directory.
create or replace function private.school_task_audience(target uuid, year_id uuid) returns jsonb
language sql stable security definer set search_path='' as $$
  with current_book as (
    select positions from private.duty_revisions where workspace_id=target
      and starts_on <= (now() at time zone 'Asia/Seoul')::date
    order by starts_on desc,revision desc limit 1
  ), staff as (
    select s.*, a.is_department_head,
      case when exists (select from current_book) then
        array(select distinct pos->>'department' from current_book b,
          lateral jsonb_array_elements(b.positions) pos
          where (pos->'people') ? a.id::text and pos->>'department' <> '' order by 1)
        else array[s.department] end as departments
    from private.school_task_staff(target,year_id) s
    join public.staff_appointments a on a.workspace_id=target and a.academic_year_id=year_id
     and a.teacher_id=s.teacher_id and a.user_id=s.user_id
  )
  select case when exists(select from staff where user_id=auth.uid()) then
    coalesce((select jsonb_agg(to_jsonb(s) order by s.display_name,s.teacher_id) from staff s),'[]'::jsonb)
    else '[]'::jsonb end
$$;
