-- Expose only whitelisted fields from immutable published snapshots, not draft rows.
-- Preserve the existing member/effective-date guards and any already-present projection fields.
do $migration$
declare
  definition text := pg_get_functiondef('private.school_curriculum_publications(uuid)'::regprocedure);
  marker text := $old$'format',s.document->'format',$old$;
  fields text := $new$
        'creativeActivityGroups',coalesce((
          select jsonb_object_agg(e.key,e.value)
          from jsonb_each(case when jsonb_typeof(s.document->'creativeActivityGroups')='object' then s.document->'creativeActivityGroups' else '{}'::jsonb end) e
          where jsonb_typeof(e.value)='string' and (e.value #>> '{}') in ('자율·자치활동','자율활동','동아리활동','봉사활동','진로활동')
            and exists(select 1 from jsonb_array_elements(s.hours) h where h->>'subject_id'=e.key)
        ),'{}'::jsonb),
        'sportsClubActivities',coalesce((
          select jsonb_object_agg(e.key,e.value)
          from jsonb_each(case when jsonb_typeof(s.document->'sportsClubActivities')='object' then s.document->'sportsClubActivities' else '{}'::jsonb end) e
          where jsonb_typeof(e.value)='boolean'
            and exists(select 1 from jsonb_array_elements(s.hours) h where h->>'subject_id'=e.key)
        ),'{}'::jsonb),
  $new$;
begin
  if position(marker in definition)=0 or position('creativeActivityGroups' in definition)>0 then
    raise exception 'Existing published curriculum projection differs; review before migrating';
  end if;
  -- Older repository versions omitted the calculation basis needed by the shared read-only worksheet.
  if position($key$'cohortYear'$key$ in definition)=0 then fields:=fields||$new$ 'cohortYear',p.cohort_year, $new$; end if;
  if position($key$'weeks'$key$ in definition)=0 then fields:=fields||$new$
        'weeks',(select jsonb_object_agg(w.key,jsonb_build_object('count',w.value->'count','status',w.value->'status'))
          from jsonb_each(case when jsonb_typeof(s.document->'weeks')='object' then s.document->'weeks' else '{}'::jsonb end) w
          where w.key ~ '^[0-9]{4}$'),
  $new$; end if;
  if position($key$'termWeeks'$key$ in definition)=0 then fields:=fields||$new$
        'termWeeks',(select jsonb_object_agg(w.key,jsonb_build_object('count',w.value->'count','status',w.value->'status'))
          from jsonb_each(case when jsonb_typeof(s.document->'termWeeks')='object' then s.document->'termWeeks' else '{}'::jsonb end) w
          where w.key ~ '^[0-9]{4}:[12]$'),
  $new$; end if;
  execute replace(definition,marker,marker||fields);
end $migration$;
