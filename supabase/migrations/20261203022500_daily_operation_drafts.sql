create table private.daily_operation_drafts (
  workspace_id uuid not null,
  academic_year_id uuid not null,
  id uuid not null,
  version integer not null check (version > 0),
  payload jsonb not null check (jsonb_typeof(payload) = 'object' and octet_length(payload::text) <= 65536),
  updated_at timestamptz not null default now(),
  primary key (workspace_id, academic_year_id, id),
  foreign key (workspace_id, academic_year_id) references public.academic_years(workspace_id, id) on delete cascade
);
alter table private.daily_operation_drafts enable row level security;
revoke all on private.daily_operation_drafts from public, anon, authenticated;

create function private.list_daily_operation_drafts(target uuid, year_id uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
  if auth.uid() is null or private.can_plan(target, 'timetable') is not true then
    raise exception '조정안을 열 권한이 없습니다.' using errcode='42501';
  end if;
  return coalesce((select jsonb_agg(to_jsonb(d)-'workspace_id'-'academic_year_id' order by d.updated_at desc,d.id)
    from private.daily_operation_drafts d where d.workspace_id=target and d.academic_year_id=year_id), '[]'::jsonb);
end;
$$;

create function private.save_daily_operation_draft(target uuid, year_id uuid, draft_id uuid, expected_version integer, next_payload jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare result private.daily_operation_drafts;
begin
  if auth.uid() is null or private.can_plan(target, 'timetable') is not true then
    raise exception '조정안을 저장할 권한이 없습니다.' using errcode='42501';
  end if;
  if draft_id is null or expected_version is null or expected_version < 0 or
    jsonb_typeof(next_payload) is distinct from 'object' or octet_length(next_payload::text)>65536 or
    jsonb_typeof(next_payload->'steps') is distinct from 'array' or jsonb_typeof(next_payload->'work') is distinct from 'object' or
    jsonb_typeof(next_payload->'sourceStamp') is distinct from 'string' or
    jsonb_typeof(next_payload->'sourceDate') is distinct from 'string' or
    jsonb_typeof(next_payload->'cursor') is distinct from 'number' or
    next_payload - array['sourceDate','sourceStamp','work','steps','cursor'] <> '{}'::jsonb or
    (next_payload->'work') - array['kind','from','to','teacherIds','periods','reason','eventId'] <> '{}'::jsonb or
    coalesce(next_payload->'work'->>'kind','') not in ('absence','event') or
    coalesce(next_payload->'work'->>'from','') !~ '^\d{4}-\d{2}-\d{2}$' or
    coalesce(next_payload->'work'->>'to','') !~ '^\d{4}-\d{2}-\d{2}$' or
    coalesce(next_payload->>'sourceDate','') !~ '^\d{4}-\d{2}-\d{2}$' or
    coalesce(next_payload->>'cursor','') !~ '^[0-9]{1,2}$' or
    length(next_payload->>'sourceStamp') not between 1 and 1024 or
    (next_payload->'work'->>'kind'='absence' and (
      coalesce(next_payload->'work'->>'reason','') not in ('출장','연가','병가','조퇴','기타') or
      jsonb_typeof(next_payload->'work'->'teacherIds') is distinct from 'array' or
      jsonb_typeof(next_payload->'work'->'periods') is distinct from 'array')) or
    (next_payload->'work'->>'kind'='event' and coalesce(next_payload->'work'->>'eventId','')='')
  then raise exception '조정안의 저장 형식을 확인하세요.'; end if;
  if jsonb_array_length(next_payload->'steps')>60 or (next_payload->>'cursor')::int>jsonb_array_length(next_payload->'steps') then raise exception '한 조정안에는 60개까지 변경을 담을 수 있어요.'; end if;

  -- Serialize creation/count checks per academic year and compare-and-swap the exact draft.
  perform pg_advisory_xact_lock(hashtextextended(year_id::text, 51));
  if expected_version=0 then
    if (select count(*) from private.daily_operation_drafts d where d.workspace_id=target and d.academic_year_id=year_id)>=30
    then raise exception '학년도별 조정안은 30개까지 저장할 수 있어요.'; end if;
    insert into private.daily_operation_drafts(workspace_id,academic_year_id,id,version,payload)
      values(target,year_id,draft_id,1,next_payload) on conflict do nothing returning * into result;
  else
    update private.daily_operation_drafts d set payload=next_payload,version=d.version+1,updated_at=clock_timestamp()
      where d.workspace_id=target and d.academic_year_id=year_id and d.id=draft_id and d.version=expected_version
      returning * into result;
  end if;
  if result.id is null then raise exception '다른 곳에서 저장했어요. 목록을 다시 불러와 최신 조정안을 확인하세요.' using errcode='40001'; end if;
  return to_jsonb(result)-'workspace_id'-'academic_year_id';
end;
$$;

create function public.list_daily_operation_drafts(target uuid, year_id uuid)
returns jsonb language sql stable security invoker set search_path='' as $$
  select private.list_daily_operation_drafts(target,year_id)
$$;
create function public.save_daily_operation_draft(target uuid, year_id uuid, draft_id uuid, expected_version integer, next_payload jsonb)
returns jsonb language sql security invoker set search_path='' as $$
  select private.save_daily_operation_draft(target,year_id,draft_id,expected_version,next_payload)
$$;
revoke all on function private.list_daily_operation_drafts(uuid,uuid), private.save_daily_operation_draft(uuid,uuid,uuid,integer,jsonb),
  public.list_daily_operation_drafts(uuid,uuid), public.save_daily_operation_draft(uuid,uuid,uuid,integer,jsonb) from public, anon, authenticated;
grant execute on function private.list_daily_operation_drafts(uuid,uuid), private.save_daily_operation_draft(uuid,uuid,uuid,integer,jsonb),
  public.list_daily_operation_drafts(uuid,uuid), public.save_daily_operation_draft(uuid,uuid,uuid,integer,jsonb) to authenticated;
