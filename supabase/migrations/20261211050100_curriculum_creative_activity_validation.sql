-- Forward-only validation of explicit creative activity metadata. No existing data is rewritten.
do $migration$
declare
  definition text := pg_get_functiondef('private.curriculum_design_save(uuid,integer,integer,jsonb)'::regprocedure);
  marker text := $old$row_count:=jsonb_array_length(next_document->'cells');$old$;
  addition text := $new$
  if (next_document ? 'creativeActivityGroups' and jsonb_typeof(next_document->'creativeActivityGroups') is distinct from 'object')
    or (next_document ? 'sportsClubActivities' and jsonb_typeof(next_document->'sportsClubActivities') is distinct from 'object') then
    raise exception '창체 활동 분류 형식을 확인해 주세요.';
  end if;
  if exists (
    select 1 from jsonb_each(coalesce(next_document->'creativeActivityGroups','{}'::jsonb)) e
    where jsonb_typeof(e.value) is distinct from 'string'
      or (e.value #>> '{}') not in ('자율·자치활동','자율활동','동아리활동','봉사활동','진로활동')
      or not exists (
        select 1 from public.subjects s join public.subject_groups g on g.id=s.group_id
        where s.id::text=e.key and s.workspace_id=p.workspace_id and g.workspace_id=p.workspace_id
          and g.name ~ '창의적[[:space:]]*체험[[:space:]]*활동|창체'
      )
  ) then raise exception '창체 하위 활동 소속 영역을 확인해 주세요.'; end if;
  if exists (
    select 1 from jsonb_each(coalesce(next_document->'sportsClubActivities','{}'::jsonb)) e
    where jsonb_typeof(e.value) is distinct from 'boolean'
      or not exists (
        select 1 from public.subjects s join public.subject_groups g on g.id=s.group_id
        where s.id::text=e.key and s.workspace_id=p.workspace_id and g.workspace_id=p.workspace_id
          and g.name ~ '창의적[[:space:]]*체험[[:space:]]*활동|창체'
          and (e.value='false'::jsonb or coalesce(next_document->'creativeActivityGroups'->>e.key,
            regexp_replace(s.name,'[[:space:]]','','g'))='동아리활동')
      )
  ) then raise exception '학교스포츠클럽 검토 대상은 동아리활동 내에서 지정해 주세요.'; end if;
  $new$;
begin
  if position(marker in definition)=0 or position('creativeActivityGroups' in definition)>0 then
    raise exception 'Existing curriculum save definition differs; review before migrating';
  end if;
  execute replace(definition,marker,addition||marker);
end $migration$;
