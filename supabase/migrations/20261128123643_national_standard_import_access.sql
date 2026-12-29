-- Canonical imports preserve existing school-standard IDs and never replace school data.
alter table public.achievement_standards drop constraint achievement_standards_source_check;
alter table public.achievement_standards add constraint achievement_standards_source_check check(source in ('사용자 직접 등록','국가 교육과정 고시 원문','성취수준 자료 인용문'));
alter policy standards_insert on public.achievement_standards with check ((select auth.uid())=created_by and private.workspace_role(workspace_id) in ('admin','editor') and source='사용자 직접 등록');

create function private.import_national_standard(target uuid, official_id uuid, source_hash text, source_code text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
 n public.national_achievement_standards%rowtype;
 a public.national_achievement_level_sources%rowtype;
 r jsonb; v public.achievement_standards%rowtype; saved public.achievement_standards%rowtype;
begin
 if (select auth.uid()) is null or private.workspace_role(target) is null then raise exception '학교 자료 접근 권한이 없습니다.' using errcode='42501';end if;
 v.workspace_id:=target;v.created_by:=(select auth.uid());
 if official_id is not null and source_hash is null and source_code is null then
  select * into n from public.national_achievement_standards where id=official_id;
  if not found then raise exception '공통 성취기준을 찾을 수 없습니다.';end if;
  v.curriculum_version:=n.curriculum_version;v.school_type:=n.school_type;v.subject:=n.subject;v.grade_band:=n.grade_band;v.code:=n.code;v.content:=n.content;v.source:='국가 교육과정 고시 원문';
 elsif official_id is null and source_hash is not null and source_code is not null then
  select * into a from public.national_achievement_level_sources where source_sha256=source_hash;
  if not found then raise exception '성취수준 자료를 찾을 수 없습니다.';end if;
  select s into r from jsonb_array_elements(a.payload->'standards') s where s->>'code'=source_code;
  if r is null or coalesce(r->>'source_code',r->>'code')<>r->>'code' or coalesce(r->>'linked_code',r->>'code')<>r->>'code' or (r->>'standard_text') ~ '[\uE000-\uF8FF\uFFFD]' then raise exception '코드 또는 수식 확인이 필요한 자료입니다.';end if;
  v.curriculum_version:=a.curriculum_version;v.school_type:=a.school_type;v.subject:=coalesce(r->>'language',a.subject);v.grade_band:=a.payload#>>'{source,grade_band}';v.code:=r->>'code';v.content:=r->>'standard_text';v.source:='성취수준 자료 인용문';
  if exists(select 1 from public.national_achievement_standards x where x.curriculum_version=v.curriculum_version and x.school_type=v.school_type and x.subject=v.subject and x.code=v.code) then raise exception '교육부 고시 원문을 선택하세요.';end if;
 else raise exception '자료 선택값을 확인하세요.';
 end if;
 insert into public.achievement_standards(workspace_id,created_by,curriculum_version,school_type,subject,grade_band,code,content,source)
 values(v.workspace_id,v.created_by,v.curriculum_version,v.school_type,v.subject,v.grade_band,v.code,v.content,v.source)
 on conflict(workspace_id,curriculum_version,school_type,subject,grade_band,code) do nothing;
 select * into saved from public.achievement_standards x where x.workspace_id=v.workspace_id and x.curriculum_version=v.curriculum_version and x.school_type=v.school_type and x.subject=v.subject and x.grade_band=v.grade_band and x.code=v.code;
 if saved.id is null or saved.content is distinct from v.content then raise exception '같은 코드에 다른 내용이 등록되어 있습니다. 기존 자료를 확인하세요.';end if;
 return to_jsonb(saved);
end $$;
create function public.import_national_standard(target uuid, official_id uuid default null, source_hash text default null, source_code text default null) returns jsonb
language sql security invoker set search_path='' as $$ select private.import_national_standard(target,official_id,source_hash,source_code) $$;
revoke all on function private.import_national_standard(uuid,uuid,text,text),public.import_national_standard(uuid,uuid,text,text) from public,anon,authenticated;
grant execute on function private.import_national_standard(uuid,uuid,text,text),public.import_national_standard(uuid,uuid,text,text) to authenticated;
