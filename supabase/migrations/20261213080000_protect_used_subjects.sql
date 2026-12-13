-- Keep the public RPC and its grants. Recheck every cohort under the same
-- workspace lock used by curriculum saves, including calls from older clients.
create or replace function private.delete_subject(target uuid, target_subject uuid, expected_plans jsonb)
returns void language plpgsql security definer set search_path='' as $$
declare
  subject_name text;
  current_plans jsonb;
begin
  if auth.uid() is null or private.can_plan(target,'curriculum') is not true then
    raise exception '교육과정 편집 권한이 없습니다.' using errcode='42501';
  end if;
  perform 1 from public.workspaces where id=target for update;
  select name into subject_name from public.subjects
    where id=target_subject and workspace_id=target for update;
  if subject_name is null then
    raise exception '과목이 이미 삭제되었거나 이 작업공간에 속하지 않습니다.';
  end if;
  if jsonb_typeof(expected_plans) is distinct from 'array' then
    raise exception '편성표 정보를 확인해 주세요.';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('id',id,'version',version) order by id),'[]')
    into current_plans from public.curriculum_plans where workspace_id=target;
  if current_plans is distinct from
      (select coalesce(jsonb_agg(e order by e->>'id'),'[]') from jsonb_array_elements(expected_plans) e) then
    raise exception '편성표가 변경되었습니다. 새로고침한 뒤 다시 확인해 주세요.';
  end if;

  -- A zero total can hide offsetting adjustments. Never cascade those rows
  -- or allow the teaching_courses foreign key to silently detach a plan.
  if exists (select 1 from public.curriculum_hours where workspace_id=target
             and subject_id=target_subject and hours<>0)
    or exists (select 1 from public.teaching_courses where workspace_id=target and subject_id=target_subject)
    or exists (select 1 from public.curriculum_term_inputs i where i.workspace_id=target
      and i.subject_id=target_subject and (i.weekly<>0 or i.manual<>0 or exists (
        select 1 from public.curriculum_term_adjustments a
        where a.plan_id=i.plan_id and a.subject_id=i.subject_id)))
    or exists (
      select 1 from (
        select document, '[]'::jsonb as hours from public.curriculum_design_documents where workspace_id=target
        union all select document, hours from public.curriculum_design_snapshots where workspace_id=target
        union all select document, '[]'::jsonb from public.curriculum_design_revisions where workspace_id=target
      ) d
      where d.document->>'format' is distinct from 'eduplan-curriculum-v2'
        or jsonb_typeof(d.document->'cells') is distinct from 'array'
        or exists (select 1 from jsonb_array_elements(d.document->'cells') c
          where jsonb_typeof(c->'subjectId') is distinct from 'string'
            or (c->>'subjectId')::uuid=target_subject and
            (c->'weekly' is distinct from '0'::jsonb or c->'manual' is distinct from '0'::jsonb
              or c->'adjustments' is distinct from '[]'::jsonb))
        or exists (select 1 from jsonb_array_elements(d.document->'choiceSets') g
          where jsonb_typeof(g->'subjectIds') is distinct from 'array' or exists (
            select 1 from jsonb_array_elements_text(g->'subjectIds') s(id)
            where s.id is null or s.id::uuid=target_subject))
        or exists (select 1 from jsonb_array_elements(d.hours) h
          where jsonb_typeof(h->'subject_id') is distinct from 'string'
            or (h->>'subject_id')::uuid=target_subject and h->'hours' is distinct from '0'::jsonb)
    ) then
    raise exception '시수·선택과목군·수업 계획 또는 편성 이력에 사용된 과목은 삭제할 수 없습니다.';
  end if;

  -- Only remove empty projections. Snapshot and revision JSON are immutable.
  delete from public.curriculum_term_inputs
    where workspace_id=target and subject_id=target_subject and weekly=0 and manual=0;
  delete from public.curriculum_hours where workspace_id=target and subject_id=target_subject and hours=0;
  delete from public.subjects where workspace_id=target and id=target_subject;
  update public.curriculum_plans set version=version+1,updated_at=now() where workspace_id=target;
  insert into public.activity_log(workspace_id,actor_id,action,label)
    values(target,auth.uid(),'delete',subject_name||' 미사용 과목 삭제');
end $$;
