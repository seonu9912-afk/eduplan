import {describe,it,expect} from "vitest";
import {matchesStandardQuery,registeredStandardSearch,standardSearchDefaults} from "../../src/lib/standard-search";
const s=(id:string,subject="국어",version="2022 개정",school="중학교")=>({id,subject,curriculum_version:version,school_type:school,code:"[9국01-01]",content:"대화의 의미를 이해한다.",grade_band:"중학교",source:"등록 자료"});
describe("standard search",()=>{
 it("matches separate terms and bracket-free codes",()=>{
  expect(matchesStandardQuery("9국01-01 대화",["[9국01-01]","대화의 의미"])).toBe(true);
  expect(matchesStandardQuery("9국01-01 읽기",["[9국01-01]","대화의 의미"])).toBe(false);
 });
 it("keeps selected standards including missing and different versions independently",()=>{
  const records=[s("a"),s("b","국어","2015 개정"),s("c","사회"),s("d","국어","2022 개정","고등학교")];
  const filters=standardSearchDefaults("중학교",2026,2,"국어");
  const result=registeredStandardSearch(records,["b","missing"],filters);
  expect(result.options.map(s=>s.id)).toEqual(["a"]);
  expect(result.selected.map(r=>[r.id,r.standard?.id])).toEqual([["b","b"],["missing",undefined]]);
  expect(registeredStandardSearch(records,[],{...filters,school:"",version:"",subject:""}).options).toHaveLength(4);
 });
 it("retains distinct IDs rather than merging identical codes",()=>{
  const filters=standardSearchDefaults("중학교",2026,3,"국어");
  expect(filters.version).toBe("2015 개정");
  expect(registeredStandardSearch([s("one","국어","2015 개정"),s("two","국어","2015 개정")],[],filters).options).toHaveLength(2);
 });
});
