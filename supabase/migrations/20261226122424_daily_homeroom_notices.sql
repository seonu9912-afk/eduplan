-- Called within the existing confirmation / restoration transaction. A notice
-- contains only changed periods involving this recipient. Never include notes.
create or replace function private.daily_operation_notify(w uuid,y uuid,b uuid,v integer,teachers uuid[]) returns void
language sql security invoker set search_path='' as $$
  with changed as materialized (
    select item, p.document doc, private.operation_weekly_slot(p.document,w,y,item,item->>'scope',item->>'scopeId') original
    from private.daily_operation_batches batch
    join public.timetable_publications p on p.workspace_id=w and p.academic_year_id=y and p.id=batch.publication_id
    cross join lateral jsonb_array_elements(batch.days_after) day
    cross join lateral jsonb_array_elements(day->'overrides') item
    where batch.workspace_id=w and batch.academic_year_id=y and batch.id=b
      and not exists(select from jsonb_array_elements(batch.days_before) prior
        where prior->>'date'=day->>'date' and prior->'overrides' @> jsonb_build_array(item))
  ), affected as (
    select item,original, class_id, c.grade, c.class_number
    from changed
    cross join lateral (
      select item->>'scopeId' class_id where item->>'scope'='class'
      union
      select member.value from jsonb_array_elements(doc->'groups') g,
        lateral jsonb_array_elements_text(g->'classIds') as member(value)
        where item->>'scope'='group' and g->>'id'=item->>'scopeId'
    ) scope
    left join public.classes c on c.workspace_id=w and c.academic_year_id=y and c.id::text=class_id
  ), deliveries as (
    select distinct t.user_id, item->>'date' d, (item->>'period')::int period_no,
      coalesce(grade::text||'학년 '||class_number::text||'반','수업 집단') class_name,
      case when item->>'action'='cancel' then '결강' when original is null then '보강'
        when item ? 'swapId' then '수업 교환' when item->>'note'='보결' then '보결'
        else '수업 변경' end kind
    from affected
    join public.staff_appointments t on t.workspace_id=w and t.academic_year_id=y and t.status='재직' and (
      t.homeroom_class_id::text=class_id or t.id::text in (item->>'teacherId',original->>'teacherId')
      or exists(select from jsonb_array_elements(coalesce(item->'additionalTeachers','[]') ||
        coalesce(original->'additionalTeachers','[]')) extra where extra->>'teacherId'=t.id::text))
    join public.workspace_members m on m.workspace_id=w and m.user_id=t.user_id
  )
  insert into public.operation_notifications(workspace_id,academic_year_id,user_id,daily_batch_id,daily_batch_version,title,body)
  select w,y,user_id,b,v,case when v=1 then '일과 시간표 변경' else '일과 시간표 변경 취소' end,
    string_agg(d||' '||period_no::text||'교시 · '||class_name||' · '||kind||
      case when v=2 then ' 취소' else '' end, E'\n' order by d,period_no,class_name,kind)
  from deliveries group by user_id
  on conflict do nothing
$$;
revoke all on function private.daily_operation_notify(uuid,uuid,uuid,integer,uuid[]) from public,anon,authenticated;
