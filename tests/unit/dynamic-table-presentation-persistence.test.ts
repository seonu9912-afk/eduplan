import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterAll,beforeAll,describe,expect,it } from "vitest";
import { personalDraft } from "../../src/lib/dynamic-teaching-draft";
import { applyCellStyle, mergeVerticalCells } from "../../src/lib/dynamic-table-presentation";

const db=new PGlite();
const id=(n:number)=>`98de0000-0000-4000-8000-${String(n).padStart(12,"0")}`;
const course=id(20), user=id(21), school=id(22), year=id(23);
const file=(name:string)=>readFileSync(`supabase/migrations/${name}.sql`,"utf8");
const draft=personalDraft(()=>id(99));
draft.table.rows=[1,2,3].map(n=>({id:id(n),cells:{"base:title":n===3?"다른 단원":"같은 단원"}}));
const area={top:0,bottom:1,left:3,right:3};
beforeAll(async()=>{
 await db.exec(`
  create schema auth;create schema private;create schema extensions;
  create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('app.uid',true),'')::uuid$$;
  create function private.teaching_plan_write_access(uuid) returns boolean language sql stable as $$select auth.uid()='${user}' and $1='${course}'$$;
  create function extensions.jsonb_matches_schema(s json,p jsonb) returns boolean language sql immutable as
    $$select not ((p->'table') ? 'presentation') or s::jsonb#>'{properties,table,properties,presentation}' is not null$$;
  create table public.teaching_courses(id uuid primary key,workspace_id uuid,academic_year_id uuid,semester int,grade int,subject_id uuid,archived boolean,visibility text);
  insert into public.teaching_courses values('${course}','${school}','${year}',2,1,null,false,'private');
  create table private.dynamic_teaching_drafts(course_id uuid,semester int,version int,payload jsonb,updated_by uuid,updated_at timestamptz default now(),primary key(course_id,semester));
  create table private.teaching_template_catalog_versions(workspace_id uuid,academic_year_id uuid,version int,settings jsonb);
  create table public.achievement_standards(id uuid,workspace_id uuid);
  create table public.teaching_plans(course_id uuid,document jsonb);
  create table public.events(id uuid,workspace_id uuid,academic_year_id uuid);
  set app.uid='${user}';
 `);
 const original=file("20261202162430_dynamic_teaching_draft");
 await db.exec(original.slice(original.indexOf("create function private.save_dynamic_teaching_draft("),original.indexOf("create function public.read_dynamic_teaching_draft(")));
 const compatibility=file("20261202215635_dynamic_lesson_release");
 await db.exec(compatibility.slice(compatibility.lastIndexOf("do $migration$")));
 await db.exec(file("20261203033000_teaching_draft_presentation"));
 const catalog=file("20261202160026_teaching_template_catalog");
 await db.exec(catalog.slice(catalog.indexOf("create function private.validate_teaching_template_catalog("),catalog.indexOf("create function private.save_teaching_template_catalog(")));
 await db.exec(file("20261203033600_teaching_column_appearance"));
 await db.exec(file("20261203084200_teaching_cell_underline"));
},20000);
afterAll(()=>db.close());
const save=(payload:unknown,version:number)=>db.query<{v:{version:number;payload:typeof draft}}>(
  "select private.save_dynamic_teaching_draft($1,2,$2,$3::text::jsonb) v",[course,version,JSON.stringify(payload)]);

describe("optional presentation storage uses the existing writer",()=>{
 it("keeps v1 drafts and installed compatibility while preserving presentation on the next revision",async()=>{
   expect((await save(draft,0)).rows[0].v.version).toBe(1);
   const withMeta={...draft,table:mergeVerticalCells(draft.table,area)};
   const stored=(await save(withMeta,1)).rows[0].v;
   expect(stored.payload.table.presentation).toEqual(withMeta.table.presentation);
   expect(stored.payload.table.rows).toEqual(draft.table.rows);
   const fn=await db.query<{s:string}>("select pg_get_functiondef('private.save_dynamic_teaching_draft(uuid,integer,integer,jsonb)'::regprocedure) s");
   expect(fn.rows[0].s).toContain("if assignment is not null and not");
 });

 it("rejects disjoint rows, distinct source values and unauthorized writes",async()=>{
   const withMeta={...draft,table:mergeVerticalCells(draft.table,area)};
   const changed={...withMeta.table,rows:withMeta.table.rows.map((r,i)=>i===1?{...r,cells:{"base:title":"다른 값"}}:r)};
   await expect(save({...withMeta,table:changed},2)).rejects.toThrow(/같은 값의 연속 행/);
   const invalid=structuredClone(withMeta);
   invalid.table.presentation!.merges[0].rowIds=[id(1),id(3)];
   await expect(save(invalid,2)).rejects.toThrow(/같은 값의 연속 행/);
   const disabled=structuredClone(withMeta);
   disabled.table.columns[3].options.appearance={merge:false};
   await expect(save(disabled,2)).rejects.toThrow(/같은 값의 연속 행/);
   const catalog=await db.query<{s:string}>("select pg_get_functiondef('private.validate_teaching_template_catalog(jsonb)'::regprocedure) s");
   expect(catalog.rows[0].s).toContain('"appearance"');
   await db.exec("set app.uid='';");
   await expect(save(withMeta,2)).rejects.toThrow(/권한/);
   await db.exec(`set app.uid='${user}';`);
 });
 it("keeps underline with the stored cell and declares it a boolean in the installed SQL schema",async()=>{
   const table=applyCellStyle(draft.table,area,{underline:true});
   const stored=(await save({...draft,table},2)).rows[0].v.payload.table;
   expect(stored.presentation?.styles.map(entry=>entry.style.underline)).toEqual([true,true]);
   const fn=await db.query<{schema:string}>("select split_part(pg_get_functiondef('private.save_dynamic_teaching_draft(uuid,integer,integer,jsonb)'::regprocedure),'$schema$',2) schema");
   const contract=JSON.parse(fn.rows[0].schema);
   expect(contract.properties.table.properties.presentation.properties.styles.items.properties.style.properties.underline).toEqual({type:"boolean"});
   expect(stored.rows).toEqual(draft.table.rows);
 });

});
