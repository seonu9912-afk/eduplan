import {describe,it,expect} from "vitest";
import {appendReferenceLevels,referenceLevelOptions,uniqueReferenceStandard} from "../../src/lib/reference-level-authoring";
import type {LevelSource,LevelStandard,SelectedStandard} from "../../src/lib/national-reference";
const r:LevelStandard={code:"[9국01-01]",standard_text:"대화의 의미를 이해한다.",area:"듣기·말하기",pdf_pages:[3],groups:[{levels:["A","B"],description:"참고 진술 1",pdf_pages:[3]},{levels:["C"],description:"참고 진술 2",pdf_pages:[4]}]};
const source:LevelSource={source:{title:"검증용 자료",subject:"국어",sha256:"a".repeat(64),grade_band:"중학교",pdf_page_offset:1},standards:[r],areas:[]};
const s:SelectedStandard={id:"123e4567-e89b-42d3-a456-426614174000",code:r.code,content:r.standard_text,curriculum_version:"2022 개정",school_type:"중학교",subject:"국어"};
describe("selective achievement level reference",()=>{
 it("requires one exact reference and never guesses from the code alone",()=>{
  expect(uniqueReferenceStandard([s],r,source)).toBe(s);
  expect(uniqueReferenceStandard([s,{...s,id:"other"}],r,source)).toBeUndefined();
  expect(uniqueReferenceStandard([{...s,curriculum_version:"2015 개정"}],r,source)).toBeUndefined();
  expect(uniqueReferenceStandard([{...s,school_type:undefined}],r,source)).toBeUndefined();
  expect(uniqueReferenceStandard([s],{...r,linked_code:"[9국01-02]"},source)).toBeUndefined();
 });
 it("only appends selected nonoverlapping levels and preserves authored rows",()=>{
  const rows=[{label:"A",description:"교사 작성",standard_id:s.id}];
  expect(referenceLevelOptions(r,s.id,rows).map(x=>x.eligible)).toEqual([false,true]);
  expect(appendReferenceLevels(r,source,[s],rows,[0,1])).toBe(rows);
  const next=appendReferenceLevels(r,source,[s],rows,[1]);
  expect(next).toEqual([...rows,{label:"C",description:"참고 진술 2",standard_id:s.id,origin:{kind:"extracted",source_sha256:source.source.sha256,title:source.source.title,code:r.code,standard_id:s.id,pdf_pages:[4],page_offset:1,original_label:"C",original_description:"참고 진술 2"}}]);
  expect(next[0]).toBe(rows[0]);
  expect(appendReferenceLevels(r,source,[s],rows,[0])).toBe(rows);
  expect(appendReferenceLevels(r,source,[s],rows,[1],1)).toBe(rows);
 });
 it("blocks extraction artifacts, empty or overlapping reference groups",()=>{
  const bad={...r,groups:[{levels:["A"],description:"\uE000",pdf_pages:[3]},{levels:["B"],description:"",pdf_pages:[3]},{levels:["C"],description:"원문",pdf_pages:[3]},{levels:["C","D"],description:"다른 원문",pdf_pages:[4]}]};
  expect(referenceLevelOptions(bad,s.id,[]).every(g=>!g.eligible)).toBe(true);
 });
});

it("uses the same fullwidth and grouped-level keys as the authoring template and refuses malformed provenance before import",()=>{
 const rows=[{label:"Ａ · Ｂ",description:"기존",standard_id:s.id}];
 expect(referenceLevelOptions(r,s.id,rows,source).map(x=>x.eligible)).toEqual([false,true]);
 const bad={...source,source:{...source.source,sha256:"missing"}};
 expect(referenceLevelOptions(r,s.id,[],bad).every(g=>!g.eligible)).toBe(true);
 expect(appendReferenceLevels(r,bad,[s],[],[1])).toEqual([]);
});
