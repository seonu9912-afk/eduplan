-- The caller supplies neither an email nor a target user. Return only unambiguous
-- matches for the currently verified account, and re-check on selection.
create index roster_contact_email on private.roster_contacts(lower(email),workspace_id);
create function private.school_link_options() returns table(school_id uuid,school_name text,region text,appointment uuid)
language sql stable security definer set search_path='' as $$
  with candidates as (
    select c.workspace_id,c.teacher_id,count(*) over(partition by c.workspace_id) matches
    from auth.users u join private.roster_contacts c on lower(c.email)=lower(u.email)
    where u.id=auth.uid() and u.email_confirmed_at is not null
  )
  select w.id,w.name,s.region,latest.id
  from candidates c join public.workspaces w on w.id=c.workspace_id and w.kind='school'
  join public.schools s on s.id=w.id
  cross join lateral (
    select a.* from public.staff_appointments a
    join public.academic_years y on y.workspace_id=c.workspace_id and y.id=a.academic_year_id
    where a.workspace_id=c.workspace_id and a.teacher_id=c.teacher_id
      and y.year<=extract(year from (now() at time zone 'Asia/Seoul')-interval '2 months')
    order by y.year desc limit 1
  ) latest
  where c.matches=1 and latest.status='재직' and latest.user_id is null
    and not exists(select from public.staff_appointments linked where linked.workspace_id=c.workspace_id
      and linked.user_id=auth.uid() and linked.academic_year_id=latest.academic_year_id)
$$;
create function public.my_school_options() returns table(school_id uuid,school_name text,region text)
language sql stable security invoker set search_path='' as $$
  select school_id,school_name,region from private.school_link_options() order by school_name,school_id
$$;

create function private.link_my_school(target uuid) returns uuid
language plpgsql security definer set search_path='' as $$
declare person uuid; who uuid:=auth.uid();
begin
  if who is null then raise exception '로그인 후 이용하세요.' using errcode='42501'; end if;
  perform pg_advisory_xact_lock(hashtextextended(target::text,74));
  select appointment into person from private.school_link_options() where school_id=target;
  if person is null then raise exception '인증 이메일과 명부를 다시 확인하세요.' using errcode='42501'; end if;
  perform 1 from private.roster_contacts c join public.staff_appointments a using(workspace_id,teacher_id)
    where c.workspace_id=target and a.id=person for update of a,c;
  if not exists(select from private.school_link_options() where school_id=target and appointment=person)
    then raise exception '명부가 변경되었습니다.'; end if;
  insert into public.workspace_members(workspace_id,user_id,role) values(target,who,'viewer') on conflict do nothing;
  update public.staff_appointments set user_id=who,version=version+1,updated_at=now()
    where id=person and workspace_id=target and user_id is null and status='재직';
  if not found then raise exception '명부가 변경되었습니다.'; end if;
  return target;
end $$;
create function public.link_my_school(target uuid) returns uuid language sql security invoker set search_path='' as $$
  select private.link_my_school(target)
$$;

create table private.owner_transfers (
  workspace_id uuid not null references public.schools(id) on delete cascade,
  previous_owner uuid not null, next_owner uuid not null, transferred_at timestamptz not null default clock_timestamp()
);
alter table private.owner_transfers enable row level security;
revoke all on private.owner_transfers from public,anon,authenticated;

create function private.transfer_school_owner(target uuid,successor uuid) returns void
language plpgsql security definer set search_path='' as $$
declare who uuid:=auth.uid();
begin
  perform 1 from public.workspaces where id=target and kind='school' and owner_id=who for update;
  if not found or private.workspace_role(target) is distinct from 'admin' or successor=who
    or not exists(select from public.workspace_members where workspace_id=target and user_id=successor and role='admin')
  then raise exception '총괄 관리자만 다른 공동 관리자에게 이양할 수 있습니다.' using errcode='42501'; end if;
  update public.workspaces set owner_id=successor where id=target;
  insert into private.owner_transfers(workspace_id,previous_owner,next_owner) values(target,who,successor);
end $$;
create function public.transfer_school_owner(target uuid,successor uuid) returns void
language sql security invoker set search_path='' as $$ select private.transfer_school_owner(target,successor) $$;

-- No implicit ownership change on demotion or removal. Preserve the existing
-- membership cleanup triggers and independent planning permissions.
create or replace function private.manage_member(target uuid,member_id uuid,new_role text) returns void
language plpgsql security definer set search_path='' as $$
declare owner_user uuid; existing text;
begin
  select owner_id into owner_user from public.workspaces where id=target and kind='school' for update;
  if not found or private.workspace_role(target) is distinct from 'admin' or member_id=owner_user
    then raise exception '관리자 권한과 운영권 이양 여부를 확인하세요.' using errcode='42501'; end if;
  select role into existing from public.workspace_members where workspace_id=target and user_id=member_id;
  if not found or ((existing='admin' or new_role='admin') and owner_user is distinct from auth.uid())
    then raise exception '공동 관리자 지정과 해제는 총괄 관리자만 할 수 있습니다.' using errcode='42501'; end if;
  if new_role is null then
    delete from private.roster_contacts c using public.staff_appointments a
      where c.workspace_id=target and a.workspace_id=target and a.teacher_id=c.teacher_id and a.user_id=member_id;
    delete from public.workspace_members where workspace_id=target and user_id=member_id;
  elsif new_role in ('admin','editor','viewer') then
    update public.workspace_members set role=new_role where workspace_id=target and user_id=member_id;
  else raise exception '올바르지 않은 역할입니다.'; end if;
end $$;
revoke all on function private.school_link_options(),public.my_school_options(),private.link_my_school(uuid),
  public.link_my_school(uuid),private.transfer_school_owner(uuid,uuid),public.transfer_school_owner(uuid,uuid) from public,anon;
grant execute on function private.school_link_options(),public.my_school_options(),private.link_my_school(uuid),
  public.link_my_school(uuid),private.transfer_school_owner(uuid,uuid),public.transfer_school_owner(uuid,uuid) to authenticated;
