-- Expose only immutable, already-published numeric curriculum design fields.
-- Keep the existing member scope and effective-date checks; never expose drafts or notes.
create or replace function private.school_curriculum_publications(target uuid) returns jsonb
language sql stable security definer set search_path='' as $$
  select coalesce(jsonb_agg(to_jsonb(rows) order by rows.cohort_year desc,rows.applied_on desc, rows.confirmed_at desc,rows.version desc,rows.id),'[]')
  from (
    select s.id,p.cohort_year,s.confirmed_at,s.version,s.hours,s.starts_on,s.change_note,s.subject_names,p.unit,
      coalesce(s.starts_on,(s.confirmed_at at time zone 'Asia/Seoul')::date) applied_on,
      case when s.document->>'format'='eduplan-curriculum-v2' then jsonb_build_object(
        'format',s.document->'format',
        'cells',coalesce((select jsonb_agg(jsonb_build_object(
          'subjectId',cell->'subjectId','grade',cell->'grade','semester',cell->'semester','weekly',cell->'weekly',
          'manual',cell->'manual','adjustments',coalesce((select jsonb_agg(jsonb_build_object('kind',a->'kind','hours',a->'hours')) from jsonb_array_elements(case when jsonb_typeof(cell->'adjustments')='array' then cell->'adjustments' else '[]'::jsonb end) a),'[]'::jsonb)
        )) from jsonb_array_elements(case when jsonb_typeof(s.document->'cells')='array' then s.document->'cells' else '[]'::jsonb end) cell),'[]'::jsonb),
        'choiceSets',coalesce((select jsonb_agg(jsonb_build_object('grade',cs->'grade','semester',cs->'semester','subjectIds',cs->'subjectIds','requiredCount',cs->'requiredCount')) from jsonb_array_elements(case when jsonb_typeof(s.document->'choiceSets')='array' then s.document->'choiceSets' else '[]'::jsonb end) cs),'[]'::jsonb)
      ) else null end as design
    from public.curriculum_design_snapshots s
    join public.curriculum_plans p on p.id=s.plan_id and p.workspace_id=s.workspace_id
    where s.workspace_id=target and private.workspace_role(target) is not null
      and (s.starts_on is null or s.starts_on<=(now() at time zone 'Asia/Seoul')::date)
  ) rows
$$;
