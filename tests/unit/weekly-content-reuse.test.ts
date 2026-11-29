import {describe,it,expect} from "vitest";
import {emptyUnit} from "../../src/lib/teaching";
import {weekReuseOptions,reuseWeeklyContent} from "../../src/lib/weekly-content-reuse";
import type {TeachingWeek} from "../../src/lib/teaching-calendar-grid";
const w=(anchor:string,end:string):TeachingWeek=>({anchor,start:anchor,end,period:anchor,month:"9",week:"1",day:"",calendarNotes:[]});
const weeks=[w("2026-09-07","2026-09-11"),w("2026-09-14","2026-09-18"),w("2026-09-21","2026-09-25"),w("2026-06-01","2026-06-05")];
const terms=[{number:1,start_date:"2026-03-01",end_date:"2026-07-31"},{number:2,start_date:"2026-08-01",end_date:"2027-02-28"}];
const source=()=>({...emptyUnit(),start:weeks[0].start,end:weeks[0].end,title:"문학",content:"해석",method:"토의",standard_ids:[crypto.randomUUID()],lessons:3,note:"원본 비고"});
describe("weekly content reuse",()=>{
 it("fills only selected blank fields while preserving existing dates, links, scores and text",()=>{
  const s=source(),target={...emptyUnit(),start:weeks[1].start,end:weeks[1].end,title:"기존 단원",lessons:2,note:"기존 비고",assessment_links:[{assessment_id:crypto.randomUUID(),phase:"실시" as const}]};
  const units=[s,target];
  const result=reuseWeeklyContent(weeks,units,terms,weeks[0].anchor,["title","method","standard_ids"],[weeks[1].anchor,weeks[2].anchor,weeks[3].anchor]);
  expect(result).toHaveLength(3);expect(result[0]).toBe(s);
  expect(result[1]).toMatchObject({...target,method:"토의",standard_ids:s.standard_ids});
  expect(result[2]).toMatchObject({start:weeks[2].start,title:"문학",method:"토의",lessons:null,note:"",standard_ids:s.standard_ids});
  expect(result[2].standard_ids).not.toBe(s.standard_ids);
  expect(result[2].assessment_links??[]).toEqual([]);
  expect(result[2].content).toBe("");
  expect(target.method).toBe("");
 });
 it("does not overwrite multiple-week or duplicate rows and rejects cross-term copies",()=>{
  const s=source(),multi={...emptyUnit(),start:weeks[1].start,end:weeks[2].end},units=[s,multi];
  const rows=weekReuseOptions(weeks,units,terms,weeks[0].anchor,["title"]).rows;
  expect(rows.filter(r=>r.sameTerm).every(r=>r.conflict)).toBe(true);
  expect(reuseWeeklyContent(weeks,units,terms,weeks[0].anchor,["title"],weeks.map(w=>w.anchor))).toBe(units);
 });
 it("does not copy empty source values or create rows for unselected weeks",()=>{
  const units=[source()];
  expect(reuseWeeklyContent(weeks,units,terms,weeks[0].anchor,["assessment_method"],[weeks[1].anchor])).toBe(units);
 });
});
