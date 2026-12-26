-- Only the caller's current assignment is returned. No client-selected account or school year.
create function private.current_personal_assignment(target uuid) returns jsonb
language sql stable security definer set search_path='' as $$
  with clock as (
    select (now() at time zone 'Asia/Seoul')::date today
  ), mine as (
    select a.* from public.staff_appointments a
    join public.academic_years y on y.workspace_id=a.workspace_id and y.id=a.academic_year_id
    cross join clock
    where a.workspace_id=target and a.user_id=auth.uid() and a.status='재직'
      and private.workspace_role(target) is not null
      and y.year=extract(year from clock.today - interval '2 months')::integer
  ), book as (
    select positions from private.duty_revisions, clock
    where workspace_id=target and starts_on<=clock.today
    order by starts_on desc,revision desc limit 1
  ), assigned as (
    select distinct pos->>'department' department, pos->>'title' duty
    from book cross join lateral jsonb_array_elements(positions) pos
    join public.staff_appointments prev on prev.workspace_id=target and (pos->'people') ? prev.id::text
    join mine m on m.teacher_id=prev.teacher_id
    union
    select department,duties from mine where not exists(select from book)
  )
  select case when exists(select from mine) then jsonb_build_object(
    'subjects',coalesce((select string_agg(distinct s.name,', ' order by s.name)
      from mine m join public.subjects s on s.workspace_id=target and s.id=any(m.subject_ids)),''),
    'departments',coalesce((select string_agg(distinct department,', ' order by department)
      from assigned where department<>''),''),
    'duties',coalesce((select string_agg(distinct duty,', ' order by duty) from assigned where duty<>''),''),
    'homerooms',coalesce((select string_agg(c.grade::text||'학년 '||c.class_number::text||'반',', ' order by c.grade,c.class_number)
      from mine m join public.classes c on c.workspace_id=target and c.academic_year_id=m.academic_year_id and c.id=m.homeroom_class_id),''),
    'roles',concat_ws(', ',case when exists(select from mine where is_department_head) then '부장' end,
      case when exists(select from mine where homeroom_class_id is not null) then '담임' end)
  ) end
$$;
create function public.current_personal_assignment(target uuid) returns jsonb
language sql stable security invoker set search_path='' as $$
  select private.current_personal_assignment(target)
$$;
revoke all on function private.current_personal_assignment(uuid), public.current_personal_assignment(uuid) from public,anon;
grant execute on function private.current_personal_assignment(uuid), public.current_personal_assignment(uuid) to authenticated;
