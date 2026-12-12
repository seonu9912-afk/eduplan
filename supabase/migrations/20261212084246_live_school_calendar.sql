-- Calendar publication is a one-time membership visibility gate, not a release schedule.
-- Keep original snapshots privately for retention. Existing release IDs are retained
-- because daily-operation audit records may reference them.
create table private.calendar_publication_archive (
  id uuid primary key,
  snapshot jsonb not null,
  archived_at timestamptz not null default now()
);
revoke all on private.calendar_publication_archive from public,anon,authenticated;
insert into private.calendar_publication_archive(id,snapshot)
select id,to_jsonb(p) from public.school_plan_publications p where domain='calendar';

-- Same calendar-only fields as the original release payload; never expose the
-- annual work-plan document or grant ordinary members access to draft tables.
create function private.live_calendar_payload(target uuid,year_id uuid) returns jsonb
language sql stable set search_path='' as $$
  select jsonb_build_object(
    'document',(a.document - 'business' - 'departments' - 'workSettings') ||
      jsonb_build_object('days',public.academic_days_document(target,year_id)),
    'events',coalesce((select jsonb_agg(to_jsonb(e) order by e.start_date,e.id)
      from public.events e where e.workspace_id=target and e.academic_year_id=year_id),'[]'::jsonb),
    'semesters',coalesce((select jsonb_agg(to_jsonb(s) order by s.number)
      from public.semesters s where s.workspace_id=target and s.academic_year_id=year_id),'[]'::jsonb),
    'classes',coalesce((select jsonb_agg(to_jsonb(c) order by c.grade,c.class_number,c.id)
      from public.classes c where c.workspace_id=target and c.academic_year_id=year_id),'[]'::jsonb)
  )
  from public.annual_academic_plans a where a.workspace_id=target and a.academic_year_id=year_id
$$;
revoke all on function private.live_calendar_payload(uuid,uuid) from public,anon,authenticated;

-- Published years always expose the latest saved calendar, atomically with the
-- source write. Legacy dated rows remain compatibility aliases of this calendar.
create function private.sync_live_calendar(target uuid,year_id uuid,initial boolean default false) returns void
language plpgsql security definer set search_path='' as $$
declare contents jsonb; saved_version integer; last_edit timestamptz;
begin
  perform pg_advisory_xact_lock(hashtextextended(year_id::text,2));
  if not exists(select 1 from public.school_plan_publications p
    where p.workspace_id=target and p.academic_year_id=year_id and p.domain='calendar') then return; end if;
  contents:=private.live_calendar_payload(target,year_id);
  if contents is null then return; end if;
  select a.version,greatest(a.updated_at,(select max(e.updated_at) from public.events e
    where e.workspace_id=target and e.academic_year_id=year_id))
    into saved_version,last_edit from public.annual_academic_plans a
    where a.workspace_id=target and a.academic_year_id=year_id;
  if not initial then last_edit:=statement_timestamp(); end if;
  update public.school_plan_publications p
    set payload=contents||jsonb_build_object('calendar_version',saved_version,'last_modified_at',last_edit)
    where p.workspace_id=target and p.academic_year_id=year_id and p.domain='calendar'
      and (initial or not (p.payload ? 'last_modified_at') or (p.payload-'calendar_version'-'last_modified_at') is distinct from contents);
end $$;
revoke all on function private.sync_live_calendar(uuid,uuid,boolean) from public,anon,authenticated;

-- Legacy effective dates must not create holes in a now-live school year.
-- Add a March 1 alias only if necessary; do not delete any historical release IDs.
insert into public.school_plan_publications(workspace_id,academic_year_id,domain,source_version,starts_on,published_at,published_by,change_note,payload)
select p.workspace_id,p.academic_year_id,'calendar',p.source_version,make_date(y.year,3,1),p.published_at,p.published_by,'',p.payload
from (select distinct on(academic_year_id) * from public.school_plan_publications
      where domain='calendar' order by academic_year_id,published_at,id) p
join public.academic_years y on y.id=p.academic_year_id and y.workspace_id=p.workspace_id
where not exists(select 1 from public.school_plan_publications x where x.academic_year_id=p.academic_year_id
  and x.domain='calendar' and x.starts_on=make_date(y.year,3,1));
do $$ declare r record; begin
  for r in select distinct workspace_id,academic_year_id from public.school_plan_publications where domain='calendar' loop
    perform private.sync_live_calendar(r.workspace_id,r.academic_year_id,true);
  end loop;
end $$;

-- Deferred triggers observe the complete saved transaction, including calendar
-- days, event allocations and relational data, rather than a partial edit.
create function private.refresh_live_calendar_trigger() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if tg_op='DELETE' then
    perform private.sync_live_calendar(old.workspace_id,old.academic_year_id);
    return old;
  end if;
  perform private.sync_live_calendar(new.workspace_id,new.academic_year_id);
  if tg_op='UPDATE' and (old.workspace_id,old.academic_year_id) is distinct from (new.workspace_id,new.academic_year_id) then
    perform private.sync_live_calendar(old.workspace_id,old.academic_year_id);
  end if;
  return new;
end $$;
revoke all on function private.refresh_live_calendar_trigger() from public,anon,authenticated;
create constraint trigger refresh_live_calendar_annual after insert or update on public.annual_academic_plans
  deferrable initially deferred for each row execute function private.refresh_live_calendar_trigger();
create constraint trigger refresh_live_calendar_events after insert or update or delete on public.events
  deferrable initially deferred for each row execute function private.refresh_live_calendar_trigger();
create constraint trigger refresh_live_calendar_semesters after insert or update or delete on public.semesters
  deferrable initially deferred for each row execute function private.refresh_live_calendar_trigger();
create constraint trigger refresh_live_calendar_classes after insert or update or delete on public.classes
  deferrable initially deferred for each row execute function private.refresh_live_calendar_trigger();

create or replace function private.publish_school_plan(target uuid,year_id uuid,plan_domain text,
  expected_version integer,effective_date date,note text) returns uuid
language plpgsql security definer set search_path='' as $$
declare sy integer; saved public.annual_academic_plans; contents jsonb; output uuid;
begin
  if plan_domain is null or plan_domain not in ('calendar','plans') or not private.can_plan(target,plan_domain) then
    raise exception '이 계획을 공개할 권한이 없습니다.' using errcode='42501';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(year_id::text,2));
  select year into sy from public.academic_years where id=year_id and workspace_id=target;
  if sy is null then raise exception '학년도를 확인해 주세요.' using errcode='22023'; end if;
  if plan_domain='calendar' then
    select id into output from public.school_plan_publications
      where workspace_id=target and academic_year_id=year_id and domain='calendar'
      order by published_at,id limit 1;
    if output is not null then return output; end if;
    effective_date:=make_date(sy,3,1);
  elsif effective_date is null or effective_date<make_date(sy,3,1) or effective_date>=make_date(sy+1,3,1) then
    raise exception '적용 시작일을 해당 학년도 안에서 지정하세요.' using errcode='22023';
  end if;
  select * into saved from public.annual_academic_plans
    where academic_year_id=year_id and workspace_id=target for update;
  if saved.version is null or saved.version is distinct from expected_version then
    raise exception '저장본이 변경되었습니다. 새로 불러온 뒤 공개해 주세요.' using errcode='40001';
  end if;
  if plan_domain='calendar' then
    contents:=private.live_calendar_payload(target,year_id)||jsonb_build_object(
      'calendar_version',saved.version,'last_modified_at',greatest(saved.updated_at,
      (select max(e.updated_at) from public.events e where e.workspace_id=target and e.academic_year_id=year_id)));
  else
    select id into output from public.school_plan_publications
      where workspace_id=target and academic_year_id=year_id and domain=plan_domain and starts_on=effective_date and source_version=expected_version;
    if output is not null then return output; end if;
    contents:=jsonb_build_object('business',saved.document->'business',
      'departments',saved.document->'departments','workSettings',saved.document->'workSettings');
  end if;
  insert into public.school_plan_publications(workspace_id,academic_year_id,domain,
    source_version,starts_on,published_by,change_note,payload)
  values(target,year_id,plan_domain,expected_version,effective_date,auth.uid(),
    case when plan_domain='calendar' then '' else coalesce(btrim(note),'') end,contents)
  returning id into output;
  return output;
end $$;

-- Live edits invalidate operational review stamps even though publication IDs
-- no longer change. Keep the existing timetable and assessment stamp sources.
do $$ declare definition text:=pg_get_functiondef('private.planning_source_stamp(uuid,uuid)'::regprocedure);
  old_expr text:='jsonb_agg(id order by id)';
begin
  if strpos(definition,old_expr)=0 then raise exception 'Calendar source stamp contract changed'; end if;
  execute replace(definition,old_expr,'jsonb_agg(jsonb_build_array(id,payload->''calendar_version'',payload->''last_modified_at'') order by id)');
end $$;
