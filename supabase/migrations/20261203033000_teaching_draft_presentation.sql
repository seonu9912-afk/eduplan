-- Extend the installed writer in place so its existing ownership checks,
-- version handling, compatibility patches and RLS remain unchanged.
do $migration$
declare
 body text; old_schema text; schema_doc jsonb;
 anchor text:=' rows:=(payload->''table''->''rows'')||(payload->''table''->''retiredRows'');';
begin
 select pg_get_functiondef('private.save_dynamic_teaching_draft(uuid,integer,integer,jsonb)'::regprocedure) into body;
 old_schema:=split_part(body,'$schema$',2);
 if coalesce(old_schema,'')='' or (length(body)-length(replace(body,anchor,'')))/length(anchor)<>1 then
   raise exception 'Unexpected dynamic teaching draft writer';
 end if;
 schema_doc:=jsonb_set(old_schema::jsonb,'{properties,table,properties,presentation}',$presentation${"type":"object","properties":{"merges":{"type":"array","maxItems":500,"items":{"type":"object","properties":{"columnId":{"type":"string","minLength":1,"maxLength":100},"rowIds":{"type":"array","items":{"type":"string","minLength":1,"maxLength":100},"minItems":2,"maxItems":500,"uniqueItems":true}},"additionalProperties":false,"required":["columnId","rowIds"]}},"styles":{"type":"array","maxItems":2000,"items":{"type":"object","properties":{"columnId":{"type":"string","minLength":1,"maxLength":100},"rowId":{"type":"string","minLength":1,"maxLength":100},"style":{"type":"object","properties":{"bold":{"type":"boolean"},"color":{"enum":["ink","red","blue","green","violet"]},"h":{"enum":["left","center","right"]},"v":{"enum":["top","middle","bottom"]},"bullet":{"type":"boolean"}},"additionalProperties":false,"required":[],"minProperties":1}},"additionalProperties":false,"required":["columnId","rowId","style"]}}},"additionalProperties":false,"required":["merges","styles"]}$presentation$::jsonb);
 body:=replace(body,'$schema$'||old_schema||'$schema$','$schema$'||schema_doc::text||'$schema$');
 body:=replace(body,anchor,anchor||$guard$
 if payload->'table' ? 'presentation' then
   if exists (
     select 1 from jsonb_array_elements(payload->'table'->'presentation'->'styles') h
     where not exists(select 1 from jsonb_array_elements(cols) c where c->>'id'=h->>'columnId')
        or not exists(select 1 from jsonb_array_elements(rows) r where r->>'id'=h->>'rowId')
   ) or exists (
     select 1 from jsonb_array_elements(payload->'table'->'presentation'->'styles') h
     group by h->>'columnId',h->>'rowId' having count(*)>1
   ) then raise exception '서식의 행 또는 열 범위를 확인하세요.' using errcode='22023'; end if;
   if exists (
     select 1 from jsonb_array_elements(payload->'table'->'presentation'->'merges') m
     where not exists(select 1 from jsonb_array_elements(payload->'table'->'columns') c where c->>'id'=m->>'columnId')
       or not exists (
         select 1 from jsonb_array_elements(payload->'table'->'rows') with ordinality as anchor(r,pos)
         where anchor.r->>'id'=m->'rowIds'->>0 and not exists (
           select 1 from jsonb_array_elements_text(m->'rowIds') with ordinality as s(id,n)
           where not exists (
             select 1 from jsonb_array_elements(payload->'table'->'rows') with ordinality as actual(r,n)
             where actual.n=anchor.pos+s.n-1 and actual.r->>'id'=s.id and
               coalesce((actual.r->'cells')->(m->>'columnId'),'null'::jsonb)
               =coalesce((anchor.r->'cells')->(m->>'columnId'),'null'::jsonb)
           )
         )
       )
   ) or exists (
     select 1 from jsonb_array_elements(payload->'table'->'presentation'->'merges') m
     cross join lateral jsonb_array_elements_text(m->'rowIds') x
     group by m->>'columnId',x having count(*)>1
   ) then raise exception '같은 값의 연속 행만 세로 병합할 수 있습니다.' using errcode='22023'; end if;
 end if;
$guard$);
 execute body;
end $migration$;
