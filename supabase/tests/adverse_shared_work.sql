-- Run on a migrated, isolated database. Every test record is rolled back.
begin;
create temp table work_test(k text primary key,v uuid);
grant all on work_test to authenticated;
insert into work_test select unnest(array['admin','author','colleague','outsider']),gen_random_uuid();
insert into auth.users(id,aud,role,email,email_confirmed_at,raw_user_meta_data)
 select v,'authenticated','authenticated',v||'@example.invalid',now(),'{}' from work_test;
create function pg_temp.key(k text) returns uuid language sql as $$select v from work_test where work_test.k=$1$$;
create function pg_temp.actor(k text) returns text language sql as $$select set_config('request.jwt.claim.sub',pg_temp.key(k)::text,true)$$;
create function pg_temp.cmd(cmd jsonb,request uuid default gen_random_uuid()) returns void language sql as
 $$select public.write_shared_work(pg_temp.key('school'),pg_temp.key('year'),request,cmd)$$;
create function pg_temp.state() returns jsonb language sql as $$select public.shared_work_year(pg_temp.key('school'),pg_temp.key('year'))$$;
create function pg_temp.ok(test boolean,label text) returns void language plpgsql as $$begin if test is distinct from true then raise exception 'FAIL %',label;end if;end$$;
set local role authenticated;
select pg_temp.actor('admin');
insert into work_test values('school',public.create_school('업무 검증 '||left(gen_random_uuid()::text,8),'서울','중학교'));
insert into work_test values('year',public.ensure_school_year(pg_temp.key('school'),2026));
reset role;
insert into public.workspace_members(workspace_id,user_id,role) select pg_temp.key('school'),v,'viewer' from work_test where k in ('author','colleague');
set local role authenticated;
select pg_temp.actor('outsider');
insert into work_test values('other school',public.create_school('다른 학교 '||left(gen_random_uuid()::text,8),'서울','중학교'));
select pg_temp.ok(pg_temp.state() is null,'cross-school read');
select pg_temp.actor('author');
do $tests$
declare
  first_item jsonb:='{"id":"legacy-text","date":"2026-03-03","department":"교무지원부","kind":"업무","text":"회의","resources":[{"name":"안건","url":"https://example.org/agenda"}]}';
  second_item jsonb:=first_item||'{"id":"second","text":"회의록"}';
  request uuid:=gen_random_uuid(); action jsonb:=jsonb_build_object('op','create','items',jsonb_build_array(first_item));
begin
  perform pg_temp.cmd(action,request);
  perform pg_temp.cmd(action,request);
  perform pg_temp.ok(jsonb_array_length(pg_temp.state()->'entries')=1,'idempotent create');
  -- A successful response lost in transit: retry must not increment version or history.
  perform pg_temp.ok((select e->>'version'='1' from jsonb_array_elements(pg_temp.state()->'entries') e where e->'item'->>'id'='legacy-text'),'retry leaves version');
  perform pg_temp.ok(jsonb_array_length(pg_temp.state()->'changes')=1,'retry leaves history');
  begin
    perform pg_temp.cmd(jsonb_build_object('op','create','items',jsonb_build_array(second_item)),request);
    raise exception 'FAIL changed payload with reused key';
  exception when raise_exception then if sqlerrm not like '요청이 변경%' then raise; end if; end;
  perform pg_temp.actor('colleague');
  begin
    perform pg_temp.cmd(action,request);
    raise exception 'FAIL another actor reused request';
  exception when raise_exception then if sqlerrm not like '요청이 변경%' then raise; end if; end;
  perform pg_temp.ok(jsonb_array_length(pg_temp.state()->'entries')=1,'changed payload and actor leave source');
  perform pg_temp.actor('author');
  perform pg_temp.actor('colleague');
  begin perform pg_temp.cmd(jsonb_build_object('op','delete','id','legacy-text','version',1)); raise exception 'FAIL colleague delete'; exception when insufficient_privilege then null; end;
  begin perform pg_temp.cmd('{"op":"settings","version":1,"departments":["교무부"],"operations":[]}'); raise exception 'FAIL settings'; exception when insufficient_privilege then null; end;
  begin
    perform pg_temp.cmd(jsonb_build_object('op','batch','items',jsonb_build_array(second_item,first_item||'{"id":"duplicate"}')));
    raise exception 'FAIL duplicate batch';
  exception when raise_exception then if sqlerrm not like '중복 일정%' then raise; end if; end;
  perform pg_temp.ok(jsonb_array_length(pg_temp.state()->'entries')=1,'atomic rejection');
  perform pg_temp.cmd(jsonb_build_object('op','batch','items',jsonb_build_array(second_item)));
  perform pg_temp.actor('author');
  perform pg_temp.cmd(jsonb_build_object('op','edit','version',1,'id','legacy-text','items',jsonb_build_array(first_item||'{"text":"새 회의"}')));
  begin perform pg_temp.cmd('{"op":"delete","id":"legacy-text","version":1}'); raise exception 'FAIL stale version'; exception when sqlstate 'PT409' then null; end;
  perform pg_temp.actor('outsider');
  begin perform pg_temp.cmd(action); raise exception 'FAIL cross-school write'; exception when insufficient_privilege then null; end;
  perform pg_temp.actor('admin');
  perform pg_temp.cmd('{"op":"settings","version":1,"departments":["교무지원부"],"operations":["등교 지도"]}');
  perform pg_temp.cmd('{"op":"delete","id":"legacy-text","version":2}');
  perform pg_temp.ok(exists(select from jsonb_array_elements(pg_temp.state()->'entries') e where e->'item'->>'id'='legacy-text' and (e->>'deleted')::boolean and e->'item'->>'text'='새 회의'),'deleted source retained');
end $tests$;
-- Revoke the author while an old client still holds a valid request and old version.
select pg_temp.actor('admin');
select public.manage_member(pg_temp.key('school'),pg_temp.key('author'),null);
select pg_temp.actor('author');
do $revoked$
begin
  perform pg_temp.ok(pg_temp.state() is null,'revoked member cannot read');
  begin
    perform pg_temp.cmd('{"op":"create","items":[{"id":"revoked","date":"2026-03-04","department":"교무지원부","kind":"업무","text":"전출 후 저장"}]}');
    raise exception 'FAIL revoked write';
  exception when insufficient_privilege then null; end;
end $revoked$;
reset role;
update private.work_years set writes_paused=true where academic_year_id=pg_temp.key('year');
set local role authenticated;
select pg_temp.actor('admin');
do $pause$
begin
  begin
    perform pg_temp.cmd('{"op":"delete","id":"second","version":1}');
    raise exception 'FAIL paused write';
  exception when raise_exception then if sqlerrm not like '이 학년도의 업무 저장%' then raise; end if; end;
  perform pg_temp.ok(exists(select from jsonb_array_elements(pg_temp.state()->'entries') e
    where e->'item'->>'id'='second' and e->>'deleted'='false' and e->>'version'='1'),'paused year preserved');
end $pause$;
rollback;
