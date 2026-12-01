-- Candidate only. Extend the existing definitions rather than copying an
-- acceptance schema over production (annual constraints differ).
do $sports_area$
declare original text; updated text; cnt int;
begin
 select pg_get_constraintdef(oid) into strict original from pg_constraint where conrelid='public.events'::regclass and conname='events_activity_area_check';
 if position('스포츠 동아리' in original)=0 then
  updated:=replace(original,'''동아리''::text','''동아리''::text, ''스포츠 동아리''::text');
  if updated=original then raise exception 'unexpected events area constraint'; end if;
  execute 'alter table public.events drop constraint events_activity_area_check';
  execute 'alter table public.events add constraint events_activity_area_check '||updated;
 end if;
 select pg_get_constraintdef(oid) into strict original from pg_constraint where conrelid='public.annual_academic_plans'::regclass and conname='annual_document_schema';
 if position('스포츠 동아리' in original)=0 then
  cnt:=(length(original)-length(replace(original,'"동아리","진로"','')))/length('"동아리","진로"');
  if cnt<>2 then raise exception 'unexpected annual area enum count: %',cnt; end if;
  updated:=replace(original,'"동아리","진로"','"동아리","스포츠 동아리","진로"');
  execute 'alter table public.annual_academic_plans drop constraint annual_document_schema';
  execute 'alter table public.annual_academic_plans add constraint annual_document_schema '||updated;
 end if;
 select pg_get_functiondef('private.review_activity_request(uuid,uuid,integer,text,text,text,text)'::regprocedure) into original;
 if position('스포츠 동아리' in original)=0 then
  updated:=replace(original,'''동아리'',''진로''','''동아리'',''스포츠 동아리'',''진로''');
  if updated=original then raise exception 'unexpected activity review function'; end if;
  execute updated;
 end if;
end $sports_area$;
