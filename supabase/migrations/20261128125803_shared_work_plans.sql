-- Only activated years use these rows. All earlier documents and publications remain intact.
create table private.work_years (
  workspace_id uuid not null, academic_year_id uuid not null,
  departments jsonb not null default '["교무지원부","교육과정지원부","학생활동지원부","기숙사지원부","방과후학교지원부","행정실"]',
  operations jsonb not null default '[]', version integer not null default 1,
  activated_at timestamptz not null default now(),
  primary key(workspace_id,academic_year_id),
  foreign key(workspace_id,academic_year_id) references public.academic_years(workspace_id,id) on delete cascade
);
create table private.work_entries (
  workspace_id uuid not null, academic_year_id uuid not null, id text not null check(length(id) between 1 and 80),
  item jsonb not null check(jsonb_typeof(item)='object' and item ? 'id' and item->>'id'=id),
  created_by uuid references auth.users on delete set null, created_at timestamptz,
  updated_by uuid references auth.users on delete set null, updated_at timestamptz,
  version integer not null default 1, deleted_at timestamptz,
  primary key(workspace_id,academic_year_id,id),
  foreign key(workspace_id,academic_year_id) references private.work_years on delete cascade
);
create index work_entries_dates on private.work_entries(workspace_id,academic_year_id,(item->>'date'),id) where deleted_at is null;
create table private.work_commands (
  workspace_id uuid not null, academic_year_id uuid not null, request_id uuid not null,
  actor uuid references auth.users on delete set null, fingerprint bytea not null, changes jsonb not null,
  created_at timestamptz not null default clock_timestamp(),
  primary key(workspace_id,academic_year_id,request_id),
  foreign key(workspace_id,academic_year_id) references private.work_years on delete cascade
);
alter table private.work_years enable row level security;
alter table private.work_entries enable row level security;
alter table private.work_commands enable row level security;
revoke all on private.work_years, private.work_entries, private.work_commands from public,anon,authenticated;
grant select on private.work_years,private.work_entries,private.work_commands to authenticated;
grant update(departments,operations,version) on private.work_years to authenticated;
grant insert on private.work_entries,private.work_commands to authenticated;
grant update(item,updated_by,updated_at,version,deleted_at) on private.work_entries to authenticated;
create policy work_year_read on private.work_years for select to authenticated using (private.workspace_role(workspace_id) is not null);
create policy work_year_admin on private.work_years for update to authenticated using (private.workspace_role(workspace_id)='admin') with check(private.workspace_role(workspace_id)='admin');
create policy work_entry_read on private.work_entries for select to authenticated using (private.workspace_role(workspace_id) is not null);
create policy work_entry_create on private.work_entries for insert to authenticated with check (
  private.workspace_role(workspace_id) is not null and created_by=(select auth.uid()) and updated_by=(select auth.uid()) and version=1 and deleted_at is null
);
create policy work_entry_edit on private.work_entries for update to authenticated using (
  private.workspace_role(workspace_id) is not null and deleted_at is null and (created_by=(select auth.uid()) or private.workspace_role(workspace_id)='admin')
) with check (private.workspace_role(workspace_id) is not null and updated_by=(select auth.uid()) and (created_by=(select auth.uid()) or private.workspace_role(workspace_id)='admin'));
create policy work_command_create on private.work_commands for insert to authenticated with check (private.workspace_role(workspace_id) is not null and actor=(select auth.uid()));
create policy work_command_read on private.work_commands for select to authenticated using (private.workspace_role(workspace_id) is not null);

create function public.shared_work_year(target uuid,year_id uuid) returns jsonb
language sql stable security invoker set search_path='' as $$
  select jsonb_build_object('departments',y.departments,'operations',y.operations,'version',y.version,
    'activatedAt',y.activated_at,'entries',coalesce((select jsonb_agg(jsonb_build_object('item',e.item,'owner',e.created_by,'version',e.version,'deleted',e.deleted_at is not null) order by e.item->>'date',e.id)
      from private.work_entries e where e.workspace_id=target and e.academic_year_id=year_id),'[]'),
    'changes',coalesce((select jsonb_agg(to_jsonb(log) order by log.at desc) from (
      select request_id as id,created_at as at,changes as rows from private.work_commands
      where workspace_id=target and academic_year_id=year_id order by created_at desc limit 10
    ) log),'[]'))
  from private.work_years y where y.workspace_id=target and y.academic_year_id=year_id
$$;

create function private.work_signature(b jsonb) returns jsonb language sql immutable set search_path='' as $$
  select jsonb_build_array(b->>'date',b->>'department',case when b->>'kind'='당직' then 'operation:당직'
    when b->>'kind'='운영업무' then 'operation:'||(b->>'operationName') else b->>'kind' end,
    btrim(b->>'text'),btrim(coalesce(b->>'time','')),btrim(coalesce(b->>'location','')),btrim(coalesce(b->>'participants','')))
$$;
create function private.valid_work_names(names jsonb,max_length integer) returns boolean language sql immutable set search_path='' as $$
  select case when jsonb_typeof(names)='array' then jsonb_array_length(names)<=20
    and not exists(select from jsonb_array_elements(names) v where jsonb_typeof(v)<>'string' or length(btrim(v#>>'{}')) not between 1 and max_length or v#>>'{}'<>btrim(v#>>'{}'))
    and (select count(distinct value)=count(*) from jsonb_array_elements_text(names)) else false end
$$;
create function public.write_shared_work(target uuid,year_id uuid,request_key uuid,command jsonb) returns void
language plpgsql security invoker set search_path='' as $$
declare
  who uuid:=auth.uid(); member_role text:=private.workspace_role(target); sy integer;
  area private.work_years; old private.work_entries; prior private.work_commands;
  op text:=command->>'op'; b jsonb; items jsonb; kind text; oper text;
  changes jsonb:='[]'; now_at timestamptz:=clock_timestamp(); expected integer; logrow jsonb;
  fingerprint bytea:=sha256(convert_to(command::text,'UTF8'));
begin
  if who is null or member_role is null or request_key is null then raise exception '학교 소속을 확인해 주세요.' using errcode='42501'; end if;
  select year into strict sy from public.academic_years where id=year_id and workspace_id=target;
  if op is null or op not in ('create','batch','edit','delete','settings','transfer') then raise exception '업무 요청을 확인해 주세요.'; end if;
  if op in ('settings','transfer') and member_role<>'admin' then raise exception '학교 관리자만 변경할 수 있습니다.' using errcode='42501'; end if;
  perform pg_advisory_xact_lock(hashtextextended(request_key::text,7));
  if op in ('edit','delete') then perform pg_advisory_xact_lock_shared(hashtextextended(year_id::text,7));
  else perform pg_advisory_xact_lock(hashtextextended(year_id::text,7)); end if;
  select * into area from private.work_years where workspace_id=target and academic_year_id=year_id;
  if not found then raise exception '통합 업무계획을 열 수 없습니다.'; end if;
  select * into prior from private.work_commands where workspace_id=target and academic_year_id=year_id and request_id=request_key;
  if found then
    if prior.actor=who and prior.fingerprint=fingerprint then return; end if;
    raise exception '요청이 변경되었습니다. 다시 확인하세요.';
  end if;
  if op in ('edit','delete','settings') then expected:=(command->>'version')::integer; end if;
  if op='settings' then
    if not coalesce(private.valid_work_names(command->'departments',60),false)
      or jsonb_array_length(command->'departments')=0 or not coalesce(private.valid_work_names(command->'operations',40),false)
      or command->'operations' ?| array['업무','출장','협의사항','운영업무'] then raise exception '부서 및 운영 항목 이름을 확인해 주세요.'; end if;
    update private.work_years set departments=command->'departments',operations=command->'operations',version=version+1
      where workspace_id=target and academic_year_id=year_id and version=expected;
    if not found then raise exception '설정이 변경되었습니다. 최신 설정을 확인하세요.' using errcode='40001'; end if;
    changes:=jsonb_build_array(jsonb_build_object('title','업무 계획 설정','after','부서·운영 항목 변경'));
  else
    if op in ('edit','delete') then
      select * into old from private.work_entries where workspace_id=target and academic_year_id=year_id and id=command->>'id' for update;
      if not found or (member_role<>'admin' and old.created_by is distinct from who) then raise exception '수정 권한이 없습니다.' using errcode='42501'; end if;
      if old.deleted_at is not null or old.version is distinct from expected then raise exception '다른 사용자가 이 일정을 변경했습니다. 최신 값을 확인하세요.' using errcode='40001'; end if;
    end if;
    if op='delete' then
      update private.work_entries set deleted_at=now_at,updated_at=now_at,updated_by=who,version=version+1
        where workspace_id=target and academic_year_id=year_id and id=old.id;
      changes:=jsonb_build_array(jsonb_build_object('title',old.item->>'text','before',old.item->>'date'));
    else
      items:=command->'items';
      if jsonb_typeof(items) is distinct from 'array' or jsonb_array_length(items) not between 1 and (case when op='transfer' then 3000 when op='batch' then 300 else 1 end) then raise exception '등록 건수를 확인하세요.'; end if;
      if op<>'edit' and jsonb_array_length(items)+(select count(*) from private.work_entries where workspace_id=target and academic_year_id=year_id and deleted_at is null)>3000 then raise exception '학년도 업무 일정은 3000건 이내입니다.'; end if;
      for b in select value from jsonb_array_elements(items) loop
        kind:=b->>'kind';
        oper:=case kind when '당직' then '당직' when '운영업무' then b->>'operationName' end;
        if not coalesce(extensions.jsonb_matches_schema('{"type":"object","required":["id","date","department","text","kind"],"additionalProperties":false,"properties":{"id":{"type":"string","minLength":1,"maxLength":80},"date":{"type":"string","pattern":"^[0-9]{4}-[0-9]{2}-[0-9]{2}$"},"department":{"type":"string","maxLength":60},"text":{"type":"string","minLength":1,"maxLength":2000},"kind":{"enum":["업무","출장","협의사항","당직","운영업무"]},"operationName":{"type":"string","minLength":1,"maxLength":40},"time":{"type":"string","maxLength":120},"location":{"type":"string","maxLength":120},"participants":{"type":"string","maxLength":120},"resources":{"type":"array"}}}'::json,b),false)
          or length(btrim(b->>'text'))=0 or (b->>'date')::date not between make_date(sy,3,1) and make_date(sy+1,3,1)-1
          or not private.valid_external_resources(coalesce(b->'resources','[]')) then raise exception '날짜·필수 입력·자료 링크를 확인하세요.'; end if;
        if not (area.departments ? (b->>'department')) and (op<>'edit' or old.item->>'department' is distinct from b->>'department') then raise exception '등록할 부서를 다시 선택하세요.'; end if;
        if kind='운영업무' and oper is null or (oper is not null and not(area.operations ? oper)
          and (op<>'edit' or old.item->>'kind' is distinct from kind or old.item->>'operationName' is distinct from b->>'operationName')) then raise exception '활성 운영 항목을 선택하세요.'; end if;
        if op in ('batch','transfer') and exists(select from private.work_entries e where e.workspace_id=target and e.academic_year_id=year_id and e.deleted_at is null and private.work_signature(e.item)=private.work_signature(b)) then raise exception '중복 일정이 있습니다. 최신 목록으로 다시 확인하세요.'; end if;
        if op='edit' then
          if b->>'id'<>old.id then raise exception '일정 식별자가 변경되었습니다.'; end if;
          update private.work_entries set item=b,updated_at=now_at,updated_by=who,version=version+1
            where workspace_id=target and academic_year_id=year_id and id=old.id;
        else
          insert into private.work_entries(workspace_id,academic_year_id,id,item,created_by,created_at,updated_by,updated_at)
            values(target,year_id,b->>'id',b,who,now_at,who,now_at);
        end if;
        logrow:=jsonb_build_object('title',b->>'text','after',concat_ws(' · ',b->>'date',b->>'department',b->>'time'));
        if op='edit' then logrow:=logrow||jsonb_build_object('before',concat_ws(' · ',old.item->>'date',old.item->>'text')); end if;
        changes:=changes||jsonb_build_array(logrow);
      end loop;
    end if;
  end if;
  insert into private.work_commands(workspace_id,academic_year_id,request_id,actor,fingerprint,changes)
    values(target,year_id,request_key,who,fingerprint,changes);
end $$;
revoke all on function public.shared_work_year(uuid,uuid),public.write_shared_work(uuid,uuid,uuid,jsonb),private.valid_work_names(jsonb,integer),private.work_signature(jsonb) from public,anon;
grant execute on function public.shared_work_year(uuid,uuid),public.write_shared_work(uuid,uuid,uuid,jsonb),private.valid_work_names(jsonb,integer),private.work_signature(jsonb) to authenticated;

-- Owner-only backfill. The lock is shared with legacy saves and publications.
create function private.activate_work_year(target uuid,year_id uuid) returns text
language plpgsql security definer set search_path='' as $$
declare sy integer; release jsonb; candidates jsonb; source_doc jsonb; names jsonb; depts jsonb; n integer;
begin
  perform pg_advisory_xact_lock(hashtextextended(year_id::text,2));
  if exists(select from private.work_years where workspace_id=target and academic_year_id=year_id) then return 'active'; end if;
  select y.year into sy from public.academic_years y join public.schools s on s.id=y.workspace_id where y.id=year_id and y.workspace_id=target;
  if not found then return 'outside school'; end if;
  if exists(select from public.school_plan_publications where workspace_id=target and academic_year_id=year_id and domain='plans' and starts_on>(now() at time zone 'Asia/Seoul')::date) then return 'future release'; end if;
  if (select count(distinct starts_on) from public.school_plan_publications where workspace_id=target and academic_year_id=year_id and domain='plans')>1 then return 'multiple effective dates'; end if;
  select payload into release from public.school_plan_publications where workspace_id=target and academic_year_id=year_id and domain='plans'
    order by starts_on desc,source_version desc,published_at desc limit 1;
  select document into source_doc from public.annual_academic_plans where workspace_id=target and academic_year_id=year_id for update;
  candidates:=coalesce(nullif(release->'business','null'), '[]');
  if exists(select from jsonb_array_elements(candidates) b where coalesce(length(b->>'id'),0) not between 1 and 80
    or (b->>'date')::date<(select min(starts_on) from public.school_plan_publications where workspace_id=target and academic_year_id=year_id and domain='plans'))
    or (select count(distinct b->>'id') from jsonb_array_elements(candidates) b)<>jsonb_array_length(candidates) then return 'ambiguous ID or date'; end if;
  if (select coalesce(jsonb_agg(value order by value->>'id'),'[]') from jsonb_array_elements(candidates))
    <> (select coalesce(jsonb_agg(value order by value->>'id'),'[]') from jsonb_array_elements(coalesce(source_doc->'business','[]')))
    or (release is not null and source_doc is not null and (release->'workSettings' is distinct from source_doc->'workSettings' or release->'departments' is distinct from source_doc->'departments')) then return 'private draft review'; end if;
  depts:=coalesce(nullif(release->'departments','null'),'["교무지원부","교육과정지원부","학생활동지원부","기숙사지원부","방과후학교지원부","행정실"]');
  names:=coalesce(release#>'{workSettings,operationNames}',case when coalesce((release#>>'{workSettings,dutyEnabled}')::boolean,
    exists(select from jsonb_array_elements(candidates) b where b->>'kind'='당직')) then '["당직"]'::jsonb else '[]' end);
  if not private.valid_work_names(depts,60) or jsonb_array_length(depts)=0 or not private.valid_work_names(names,40) then return 'invalid settings'; end if;
  insert into private.work_years(workspace_id,academic_year_id,departments,operations) values(target,year_id,depts,names);
  insert into private.work_entries(workspace_id,academic_year_id,id,item)
    select target,year_id,b->>'id',b from jsonb_array_elements(candidates) b;
  get diagnostics n=row_count;
  if n<>jsonb_array_length(candidates) then raise exception '업무 일정 이전 건수를 확인하세요.'; end if;
  return 'activated';
end $$;
revoke all on function private.activate_work_year(uuid,uuid) from public,anon,authenticated;

create function private.guard_shared_work_source() returns trigger language plpgsql security definer set search_path='' as $$
begin
  if not exists(select from private.work_years where workspace_id=new.workspace_id and academic_year_id=new.academic_year_id) then return new; end if;
  if tg_table_name='school_plan_publications' then
    if new.domain='plans' then raise exception '통합 업무 계획에서 저장해 주세요.'; end if;
  elsif tg_op='UPDATE' then
    if (new.document->'business',new.document->'departments',new.document->'workSettings')
      is distinct from (old.document->'business',old.document->'departments',old.document->'workSettings') then raise exception '통합 업무 계획에서 저장해 주세요.'; end if;
  elsif coalesce(jsonb_array_length(new.document->'business'),0)>0 then raise exception '통합 업무 계획에서 저장해 주세요.';
  end if;
  return new;
end $$;
revoke all on function private.guard_shared_work_source() from public,anon,authenticated;
create trigger shared_work_source before insert or update on public.annual_academic_plans for each row execute function private.guard_shared_work_source();
create trigger shared_work_publication before insert on public.school_plan_publications for each row execute function private.guard_shared_work_source();
do $patch$
declare def text:=pg_get_functiondef('private.save_school_task(uuid,uuid,uuid,integer,jsonb)'::regprocedure);
begin
  if strpos(def,$old$    select b.item into source_row from (
      select p.payload from public.school_plan_publications p
      where p.workspace_id=target and p.academic_year_id=year_id and p.domain='plans'
        and p.starts_on<=greatest(make_date(school_year,3,1),
          least((now() at time zone 'Asia/Seoul')::date,make_date(school_year+1,3,1)-1))
      order by p.starts_on desc,p.source_version desc,p.published_at desc limit 1
    ) release cross join lateral jsonb_array_elements(release.payload->'business') b(item)
    where b.item->>'id'=source_id limit 1;$old$)=0 then raise exception 'Expected private.save_school_task(uuid,uuid,uuid,integer,jsonb) source was changed'; end if;
  execute replace(def,$old$    select b.item into source_row from (
      select p.payload from public.school_plan_publications p
      where p.workspace_id=target and p.academic_year_id=year_id and p.domain='plans'
        and p.starts_on<=greatest(make_date(school_year,3,1),
          least((now() at time zone 'Asia/Seoul')::date,make_date(school_year+1,3,1)-1))
      order by p.starts_on desc,p.source_version desc,p.published_at desc limit 1
    ) release cross join lateral jsonb_array_elements(release.payload->'business') b(item)
    where b.item->>'id'=source_id limit 1;$old$,$new$    if exists(select from private.work_years where workspace_id=target and academic_year_id=year_id) then
      select item into source_row from private.work_entries where workspace_id=target and academic_year_id=year_id and id=source_id and deleted_at is null;
    else
    select b.item into source_row from (
      select p.payload from public.school_plan_publications p
      where p.workspace_id=target and p.academic_year_id=year_id and p.domain='plans'
        and p.starts_on<=greatest(make_date(school_year,3,1),
          least((now() at time zone 'Asia/Seoul')::date,make_date(school_year+1,3,1)-1))
      order by p.starts_on desc,p.source_version desc,p.published_at desc limit 1
    ) release cross join lateral jsonb_array_elements(release.payload->'business') b(item)
    where b.item->>'id'=source_id limit 1;
    end if;$new$);
end $patch$;
do $patch$
declare def text:=pg_get_functiondef('private.calendar_feed_read(text)'::regprocedure);
begin
  if strpos(def,$old$    select 'plans:'||(e->>'id'),e->>'text',(e->>'date')::date,(e->>'date')::date,starts_on,until_date from spans cross join lateral jsonb_array_elements(coalesce(payload->'business','[]')) e where domain='plans' and e->>'kind'='업무'$old$)=0 then raise exception 'Expected private.calendar_feed_read(text) source was changed'; end if;
  execute replace(def,$old$    select 'plans:'||(e->>'id'),e->>'text',(e->>'date')::date,(e->>'date')::date,starts_on,until_date from spans cross join lateral jsonb_array_elements(coalesce(payload->'business','[]')) e where domain='plans' and e->>'kind'='업무'$old$,$new$    select 'plans:'||(e->>'id'),e->>'text',(e->>'date')::date,(e->>'date')::date,starts_on,until_date from spans cross join lateral jsonb_array_elements(coalesce(payload->'business','[]')) e where domain='plans' and e->>'kind'='업무' and not exists(select from private.work_years where workspace_id=s.workspace_id and academic_year_id=s.academic_year_id)
    union all
    select 'plans:'||e.id,e.item->>'text',(e.item->>'date')::date,(e.item->>'date')::date,make_date(school_year,3,1),make_date(school_year+1,3,1)
    from private.work_entries e where s.include_plans and e.workspace_id=s.workspace_id and e.academic_year_id=s.academic_year_id and e.deleted_at is null and e.item->>'kind'='업무'$new$);
end $patch$;
