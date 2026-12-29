import {readFileSync} from "node:fs";
import {PGlite} from "@electric-sql/pglite";
import {beforeAll,afterAll,it,expect} from "vitest";

const db=new PGlite();
const school="00000000-0000-4000-8000-000000000001", year="00000000-0000-4000-8000-000000000002";
const teacher="00000000-0000-4000-8000-000000000003";
beforeAll(async()=>{
  await db.exec(`
    create role anon; create role authenticated; create schema private;
    create table timetable_documents(workspace_id uuid,academic_year_id uuid,document jsonb,version int);
    create table staff_appointments(workspace_id uuid,academic_year_id uuid,id uuid);
    create table editor_archive(version int);
    create function private.read_timetable_document(uuid,uuid) returns jsonb language sql as
      $$ select jsonb_build_object('document',document) from public.timetable_documents where workspace_id=$1 and academic_year_id=$2 $$;
    create function private.save_timetable_document(uuid,uuid,int,jsonb) returns jsonb language plpgsql as $$
      begin
        if not exists(select 1 from public.timetable_documents where workspace_id=$1 and academic_year_id=$2 and version=$3) then return 'false'; end if;
        insert into public.editor_archive values($3);
        update public.timetable_documents set version=version+1,document=$4 where workspace_id=$1 and academic_year_id=$2;
        return 'true';
      end $$;
    insert into timetable_documents values('${school}','${year}','{"weekly":[]}',1);
    insert into staff_appointments values('${school}','${year}','${teacher}');
  `);
  await db.exec(readFileSync("supabase/migrations/20261203111924_timetable_v2_writer.sql","utf8"));
});
afterAll(()=>db.close());
it("rejects a legacy whole-document replacement and rolls back its archive",async()=>{
  const doc={weekly:[{id:"a",additionalTeachers:[{teacherId:teacher}]}]};
  const save=(version:number,body:unknown)=>db.query("select public.save_timetable_document_v2($1,$2,$3,$4) as ok",[school,year,version,JSON.stringify(body)]);
  expect((await save(1,doc)).rows).toEqual([{ok:true}]);
  expect((await save(1,{})).rows).toEqual([{ok:false}]);
  await expect(db.query("select private.save_timetable_document($1,$2,2,'{}')",[school,year])).rejects.toThrow(/최신 편집기/);
  await expect(save(2,{weekly:[{teacherId:teacher,additionalTeachers:[{teacherId:teacher}]}]})).rejects.toThrow(/참여 교원/);
  await expect(save(2,{weekly:[{additionalTeachers:[{teacherId:year}]}]})).rejects.toThrow(/참여 교원/);
  expect((await db.query("select version,document from public.timetable_documents")).rows).toEqual([{version:2,document:{...doc,timetableModelVersion:2}}]);
  expect((await db.query("select version from editor_archive")).rows).toEqual([{version:1}]);
  expect((await save(2,doc)).rows).toEqual([{ok:true}]);
});
