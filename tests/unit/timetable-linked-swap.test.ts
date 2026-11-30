import { describe, expect, it } from "vitest";
import { assertNoLinkedSwap, linkedOverrideEntries, proposeDatedSwap } from "../../src/lib/timetable-touch-editing";
import type { Context } from "../../src/lib/models";
import { timetableDocumentSchema } from "../../src/lib/timetable-bridge";

const makeEntry=(date:string,period:number,swapId?:string)=>({date,period,scope:"class" as const,scopeId:"c1",id:date+period,action:"replace",subjectId:"s",teacherId:"t",room:"",...(swapId?{swapId}:{})});
const first=makeEntry("2027-03-02",1,"pair");
const second=makeEntry("2027-03-03",2,"pair");
const unrelated=makeEntry("2027-03-03",3);
const doc=timetableDocumentSchema.parse({year:2027,classes:[],teachers:[],subjects:[],groups:[],rooms:[],weekly:[],dayRules:[],overrides:[first,second,unrelated]});
describe("linked date-specific swaps",()=>{
 it("preserves pair identifiers through the persisted document schema",()=>{
  expect(doc.overrides[0].swapId).toBe("pair");
 });
 it("returns both ends of a linked swap for restoration",()=>{
  expect(linkedOverrideEntries(doc,doc.overrides[0])).toEqual([doc.overrides[0],doc.overrides[1]]);
  expect(linkedOverrideEntries(doc,doc.overrides[2])).toEqual([doc.overrides[2]]);
 });
 it("prevents replacing just one end of a linked swap",()=>{
  expect(()=>assertNoLinkedSwap(doc,"class","c1","2027-03-02",1)).toThrow("교환을 먼저 해제");
  expect(()=>assertNoLinkedSwap(doc,"class","c1","2027-03-03",2)).toThrow("교환을 먼저 해제");
  expect(()=>assertNoLinkedSwap(doc,"class","c1","2027-03-03",3)).not.toThrow();
  expect(()=>assertNoLinkedSwap(doc,"group","c1","2027-03-02",1)).not.toThrow();
 });
});

it("does not overwrite an existing cover or replacement when proposing a linked swap",()=>{
  const prior=structuredClone(doc);
  expect(()=>proposeDatedSwap({} as Context,doc,"c1","2027-03-03",3,"2027-03-04",2)).toThrow("기존 변경을 먼저 해제");
  expect(()=>proposeDatedSwap({} as Context,doc,"c1","2027-03-04",2,"2027-03-03",3)).toThrow("기존 변경을 먼저 해제");
  expect(doc).toEqual(prior);
});
