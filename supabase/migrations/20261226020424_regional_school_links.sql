-- The marker survives menu resets, edits and deletion of individual links.
alter table public.schools add column regional_links_seeded boolean not null default false;

create function private.seed_regional_links(target uuid) returns void
language plpgsql security definer set search_path='' as $$
declare
  school public.schools%rowtype;
  region record;
  work uuid;
  next_order integer;
  link record;
begin
  select * into school from public.schools where id=target for update;
  if not found or school.regional_links_seeded or school.neis_office_code is null then return; end if;
  select * into region from (values
    ('B10','서울특별시교육청','sen','https://evpn.sen.go.kr','https://www.sen.go.kr'),
    ('C10','부산광역시교육청','pen','https://evpn.pen.go.kr','https://www.pen.go.kr'),
    ('D10','대구광역시교육청','dge','https://evpn.dge.go.kr','https://www.dge.go.kr'),
    ('E10','인천광역시교육청','ice','https://evpn.ice.go.kr','https://www.ice.go.kr'),
    ('F10','광주광역시교육청','gen','https://evpn.gen.go.kr','https://www.gen.go.kr'),
    ('G10','대전광역시교육청','dje','https://evpn.dje.go.kr','https://www.dje.go.kr'),
    ('H10','울산광역시교육청','use','https://evpn.use.go.kr','https://www.use.go.kr'),
    ('I10','세종특별자치시교육청','sje','https://evpn.sje.go.kr','https://www.sje.go.kr'),
    ('J10','경기도교육청','goe','https://evpn.goe.go.kr','https://www.goe.go.kr'),
    ('K10','강원특별자치도교육청','gwe','https://evpn.gwe.go.kr','https://www.gwe.go.kr'),
    ('M10','충청북도교육청','cbe','https://evpn.cbe.go.kr','https://www.cbe.go.kr'),
    ('N10','충청남도교육청','cne','https://evpn.cne.go.kr','https://www.cne.go.kr'),
    ('P10','전북특별자치도교육청','jbe','https://evpn.jbe.go.kr','https://www.jbe.go.kr'),
    ('Q10','전라남도교육청','jne','https://evpn.jne.go.kr','https://www.jne.go.kr'),
    ('R10','경상북도교육청','gbe','https://evpn.gbe.kr','https://www.gbe.kr'),
    ('S10','경상남도교육청','gne','https://evpn.gne.go.kr','https://www.gne.go.kr'),
    ('T10','제주특별자치도교육청','jje','https://evpn.jje.go.kr','https://www.jje.go.kr')
  ) r(code,label,abbreviation,evpn,office) where code=school.neis_office_code;
  if not found then return; end if;
  select id into work from public.school_menu_groups
    where workspace_id=target and slug='school-work';
  -- Preserve a custom structure, including intentional removal of the default group.
  if work is null then return; end if;
  select coalesce(max(sort_order),10)+10 into next_order
    from public.school_menu_items where workspace_id=target and group_id=work;
  for link in select * from (values
    (1,'업무포털','https://'||region.abbreviation||'.eduptl.kr'),
    (2,'EVPN',region.evpn),
    (3,region.label,region.office),
    (4,'학교 홈페이지',school.homepage_url)
  ) l(seq,label,url) order by seq loop
    if link.url is null or not private.valid_external_url(link.url) then continue; end if;
    if link.seq=1 then
      update public.school_menu_items i set group_id=work,sort_order=least(next_order,9999)
        from public.school_menu_groups g
        where g.id=i.group_id and g.slug='academic-affairs' and i.workspace_id=target
          and i.label=link.label and lower(rtrim(i.url,'/'))=link.url;
    end if;
    if not exists(select from public.school_menu_items i where i.workspace_id=target
      and (lower(btrim(i.label))=lower(link.label) or
           lower(rtrim(i.url,'/'))=lower(rtrim(link.url,'/')))) then
      insert into public.school_menu_items(workspace_id,group_id,item_type,label,url,sort_order)
      values(target,work,'external_link',link.label,link.url,least(next_order,9999));
    end if;
    next_order:=next_order+10;
  end loop;
  update public.schools set regional_links_seeded=true where id=target;
end;
$$;
create function private.seed_regional_links_trigger() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  perform private.seed_regional_links(new.id);
  return new;
end;
$$;
revoke all on function private.seed_regional_links(uuid), private.seed_regional_links_trigger()
  from public, anon, authenticated;
-- PostgreSQL invokes this after schools_seed_default_menu by trigger name.
create trigger schools_seed_regional_links after insert or update of neis_office_code, homepage_url
  on public.schools for each row when (new.neis_office_code is not null and not new.regional_links_seeded)
  execute function private.seed_regional_links_trigger();
do $$
declare target uuid;
begin
  for target in select id from public.schools where neis_office_code is not null and not regional_links_seeded loop
    perform private.seed_regional_links(target);
  end loop;
end;
$$;
