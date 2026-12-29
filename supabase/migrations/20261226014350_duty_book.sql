-- Immutable snapshots. Null starts_on is a private working copy. Revisions serialize
-- changes per school and make same-day corrections deterministic.
create table private.duty_revisions (
  workspace_id uuid not null references public.schools(id) on delete cascade,
  revision integer not null check (revision > 0),
  starts_on date,
  positions jsonb not null check (jsonb_typeof(positions) = 'array'),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (workspace_id, revision)
);
create index duty_applied on private.duty_revisions (workspace_id, starts_on desc, revision desc)
  where starts_on is not null;
alter table private.duty_revisions enable row level security;
revoke all on private.duty_revisions from public, anon, authenticated;

create function private.duty_book(target uuid, expected integer, entries jsonb, apply_on date)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  current_version integer;
  pos jsonb;
  person text;
  today date := (now() at time zone 'Asia/Seoul')::date;
begin
  if auth.uid() is null or private.workspace_role(target) is distinct from 'admin' then
    raise exception '학교 관리자만 업무분장을 관리할 수 있습니다.' using errcode='42501';
  end if;
  if entries is not null then
    perform pg_advisory_xact_lock(hashtextextended(target::text, 42));
    select coalesce(max(revision),0) into current_version from private.duty_revisions where workspace_id=target;
    if expected is distinct from current_version then raise exception '다른 변경이 있습니다. 저장본과 비교해 주세요.'; end if;
    if apply_on < today or jsonb_typeof(entries) is distinct from 'array'
       or jsonb_array_length(entries)>500 or pg_column_size(entries)>1000000 then
      raise exception '적용일과 업무 자리 수를 확인해 주세요.';
    end if;
    if apply_on is not null and (jsonb_array_length(entries)=0 or exists (
      select 1 from private.duty_revisions where workspace_id=target and starts_on>today
    )) then raise exception '빈 확정본 또는 예약 중인 변경은 확정할 수 없습니다.'; end if;
    if (select count(distinct (value->>'id')::uuid) from jsonb_array_elements(entries)) <> jsonb_array_length(entries)
    then raise exception '업무 자리 식별자를 확인해 주세요.'; end if;
    for pos in select value from jsonb_array_elements(entries) loop
      if jsonb_typeof(pos->'people') is distinct from 'array' or jsonb_typeof(pos->'permissions') is distinct from 'array'
         or jsonb_typeof(pos->'title') is distinct from 'string' or jsonb_typeof(pos->'department') is distinct from 'string'
         or length(pos->>'title')>300 or length(pos->>'department')>60
         or (apply_on is not null and length(btrim(pos->>'title'))=0)
         or not (pos->'permissions' <@ '["calendar","plans","curriculum","timetable","staffing","assessment"]'::jsonb)
      then raise exception '업무명, 부서와 권한을 확인해 주세요.'; end if;
      for person in select value from jsonb_array_elements_text(pos->'people') loop
        if not exists (select from public.staff_appointments a where a.workspace_id=target
          and a.id=person::uuid and (apply_on is null or a.status='재직')) then
          raise exception '같은 학교의 근무 중인 담당자를 선택해 주세요.';
        end if;
      end loop;
    end loop;
    insert into private.duty_revisions(workspace_id,revision,starts_on,positions,created_by)
    values(target,current_version+1,apply_on,entries,auth.uid());
  end if;
  return coalesce((select jsonb_build_object('revision',revision,'startsOn',starts_on,'positions',positions)
    from private.duty_revisions where workspace_id=target order by revision desc limit 1),
    '{"revision":0,"positions":[],"startsOn":null}'::jsonb);
end $$;

create function public.duty_book(target uuid, expected integer, entries jsonb, apply_on date)
returns jsonb language sql security invoker set search_path='' as $$
  select private.duty_book(target,expected,entries,apply_on)
$$;
revoke all on function private.duty_book(uuid,integer,jsonb,date), public.duty_book(uuid,integer,jsonb,date) from public,anon;
grant execute on function private.duty_book(uuid,integer,jsonb,date), public.duty_book(uuid,integer,jsonb,date) to authenticated;

-- Preserve the independent handover grant. Only an active membership can exercise either path.
create or replace function private.can_plan(target uuid,area text) returns boolean
language sql stable security definer set search_path='' as $$
  select auth.uid() is not null and private.workspace_role(target) is not null and (
    exists(select 1 from public.planning_permissions p join public.schools s on s.id=p.workspace_id
      where p.workspace_id=target and p.user_id=auth.uid() and p.domain=area and p.can_edit)
    or exists (
      select 1 from (select positions from private.duty_revisions
        where workspace_id=target and starts_on <= (now() at time zone 'Asia/Seoul')::date
        order by starts_on desc,revision desc limit 1) active
      cross join lateral jsonb_array_elements(active.positions) pos
      join public.staff_appointments a on a.workspace_id=target and a.user_id=auth.uid()
        and a.status='재직' and (pos->'people') ? a.id::text
      where (pos->'permissions') ? area
    )
  )
$$;
revoke all on function private.can_plan(uuid,text) from public,anon;
grant execute on function private.can_plan(uuid,text) to authenticated;

-- Contact data stays out of appointment history.
create table private.roster_contacts (
  workspace_id uuid not null,
  teacher_id uuid not null,
  email text not null check(length(email)<=254 and email ~ '^[^@[:space:],;]+@[^@[:space:],;]+$'),
  primary key(workspace_id,teacher_id),
  foreign key(workspace_id,teacher_id) references public.school_teachers(workspace_id,id) on delete cascade
);
alter table private.roster_contacts enable row level security;
revoke all on private.roster_contacts from public,anon,authenticated;

create function private.edit_roster(target uuid, year_id uuid, entries jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare item jsonb; saved jsonb; address text;
begin
  if auth.uid() is null or private.workspace_role(target) is distinct from 'admin' then
    raise exception '학교 관리자만 명부를 관리할 수 있습니다.' using errcode='42501';
  end if;
  if not exists(select from public.academic_years where workspace_id=target and id=year_id) then
    raise exception '다른 학교의 학년도입니다.';
  end if;
  if entries is not null then
    if jsonb_typeof(entries)<>'array' or jsonb_array_length(entries)>500 then raise exception '명부 행 수를 확인하세요.'; end if;
    for item in select value from jsonb_array_elements(entries) loop
      saved:=private.save_staff_appointment(target,year_id,(item->>'id')::uuid,
        (item->>'version')::integer,item->'staff');
      address:=nullif(lower(btrim(item->>'email')),'');
      if address is null or saved->>'status' in ('퇴직','전출') then
        delete from private.roster_contacts where workspace_id=target and teacher_id=(saved->>'teacher_id')::uuid;
      else
        insert into private.roster_contacts values(target,(saved->>'teacher_id')::uuid,address)
          on conflict(workspace_id,teacher_id) do update set email=excluded.email;
      end if;
    end loop;
  end if;
  return coalesce((select jsonb_object_agg(a.id,c.email)
    from private.roster_contacts c join public.staff_appointments a using (workspace_id,teacher_id)
    where a.workspace_id=target and a.academic_year_id=year_id),'{}'::jsonb);
end $$;
create function public.edit_roster(target uuid,year_id uuid,entries jsonb)
returns jsonb language sql security invoker set search_path='' as $$
  select private.edit_roster(target,year_id,entries)
$$;
revoke all on function private.edit_roster(uuid,uuid,jsonb), public.edit_roster(uuid,uuid,jsonb) from public,anon;
grant execute on function private.edit_roster(uuid,uuid,jsonb), public.edit_roster(uuid,uuid,jsonb) to authenticated;
