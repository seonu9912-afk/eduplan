import {describe,expect,it} from "vitest";
import {operatingPublishedTerms, publishedStudentTotal, strictPublished,type PublishedRow,type PublishedTerm} from "../../src/lib/published-curriculum-table";
import {operationsPreviewContext} from "../../src/app/recovery-preview/operations-fixture";
import type {CurriculumPublication} from "../../src/lib/school-publications";

const option=(subjectIds=["a","b"],requiredCount=1,semester=1)=>({grade:1,semester,subjectIds,requiredCount});
function term(choiceSets:NonNullable<CurriculumPublication["design"]>["choiceSets"],semester=1):PublishedTerm{
  return {grade:1,semester,plan:{id:"test",cohort_year:2027,confirmed_at:"2027-02-01",version:1,hours:[],design:{choiceSets}}};
}
function row(id:string,first:number|null,second:number|null=null):PublishedRow{
  return {id,name:id,group:"test",category:"교과",values:[first,second].map(actual=>({actual,base:null,free:null,weekly:null}))};
}

describe("published student hours",()=>{
  it("uses only the confirmed term and counts one equal elective",()=>{
    const rows=[row("core",40,36),row("a",16,16),row("b",16,24)];
    expect(publishedStudentTotal(rows,term([option()]),0)).toBe(56);
    expect(publishedStudentTotal(rows,term([option()],2),1)).toBe(76);
    expect(publishedStudentTotal(rows,term([option(["a","b"],1,2)],2),1)).toBeNull();
    expect(strictPublished([56,null])).toBeNull();
  });
  it("does not invent a value for missing, duplicate, or invalid choices",()=>{
    const rows=[row("a",16),row("b",16),row("c",16)];
    for(const choiceSets of [[option(["a","missing"])],[option(["a","a"])],
      [option(),option(["a","c"])],[option(["a","b"],2)],[option(["a","b"],1.5)]]){
      expect(publishedStudentTotal(rows,term(choiceSets),0)).toBeNull();
    }
    expect(publishedStudentTotal([row("a",0),row("b",0)],term([option()]),0)).toBe(0);
  });
  it("agrees with the editing table for equivalent decimal precision",()=>{
    expect(publishedStudentTotal([row("a",0.1+0.2),row("b",0.3)],term([option()]),0)).toBeCloseTo(0.3);
  });
});

describe("operating-year term editions",()=>{
  const publication=(id:string,cohort_year:number,version:number,starts_on:string|null,confirmed_at:string):CurriculumPublication=>
    ({id,cohort_year,version,starts_on,confirmed_at,hours:[]});
  const spring=publication("spring",2027,1,"2027-03-01","2027-02-20T00:00:00Z");
  const fall=publication("fall",2027,2,"2027-08-18","2027-08-10T00:00:00Z");
  const older=publication("older-cohort",2026,2,null,"2027-08-18T00:00:00Z");
  const next=publication("future",2027,3,"2028-03-01","2028-02-20T00:00:00Z");
  const c=operationsPreviewContext();
  it("chooses each grade's cohort and excludes fall updates from spring",()=>{
    const terms=operatingPublishedTerms({...c,curriculumPublications:[next,fall,older,spring]});
    expect(terms.map(t=>t.plan?.id??null)).toEqual(["spring","fall",null,"older-cohort",null,null]);
  });
  it("falls back only to publications by academic year end when no term dates are configured",()=>{
    const terms=operatingPublishedTerms({...c,semesters:[],curriculumPublications:[next,fall,older,spring]});
    expect(terms.map(t=>t.plan?.id??null)).toEqual(["fall","fall","older-cohort","older-cohort",null,null]);
  });
  it("selects the last confirmed version for equal effective dates",()=>{
    const another={...spring,id:"later",version:4,confirmed_at:"2027-02-21T00:00:00Z"};
    expect(operatingPublishedTerms({...c,curriculumPublications:[another,spring]})[0].plan?.id).toBe("later");
  });
});
