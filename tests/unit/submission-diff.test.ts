import {it,expect} from "vitest";
import {compareSubmissions,earlierSubmissions,diffValue} from "../../src/lib/submission-diff";
import {emptyUnit,emptyAssessment} from "../../src/lib/teaching";
import type {SubmissionDetail,TeachingSubmission} from "../../src/lib/teaching-submissions";
const unit={...emptyUnit(),title:"문학",content:"기존 문장"};
const row=(id:string,version:number,scope:TeachingSubmission["scope"]="lesson"):TeachingSubmission=>({id,course_id:"course",version,scope,status:"submitted",submitted_at:"2026-11-01",reviewed_at:null,review_note:"",grade:2,semester:2,subject_name:"국어",teacher_name:"교사",current_version:null,can_submit:false});
const detail=(id:string,version:number,content:unknown,scope:SubmissionDetail["scope"]="lesson"):SubmissionDetail=>({id,version,scope,status:"submitted",events:[],course:{grade:2,semester:2,subject_name:"국어",teacher_name:"교사"},content});
it("matches units by ID, separates modification, addition and deletion",()=>{
 const removed=emptyUnit(),added=emptyUnit();
 const result=compareSubmissions(detail("a",1,[unit,removed]),detail("b",2,[{...unit,content:"새 문장"},added]),row("a",1),row("b",2));
 expect(result.kind).toBe("ready");if(result.kind==="ready"){expect(result.changes.map(c=>c.kind).sort()).toEqual(["added","modified","removed"]);expect(result.changes.find(c=>c.kind==="modified")).toMatchObject({before:"기존 문장",after:"새 문장"});}
});
it("preserves reorder and distinguishes undefined, null, empty values",()=>{
 const second=emptyUnit();
 const r=compareSubmissions(detail("a",1,[unit,second]),detail("b",2,[second,{...unit,assessment_method:""}]),row("a",1),row("b",2));
 expect(r.kind).toBe("ready");if(r.kind==="ready")expect(r.changes.map(c=>c.kind).sort()).toEqual(["added","reordered"]);
 expect(diffValue(undefined)).not.toBe(diffValue(null));expect(diffValue(null)).not.toBe(diffValue(""));
});
it("keeps unkeyed narrative lists intact and reports school rule version changes separately",()=>{
 const item={...emptyAssessment(),name:"과제",detail:{lessons:null,unit_content:"",methods:"",competencies:"",standard_levels:[{label:"A",description:"원문"}]}};
 const e={semester:2,mode:"weighted",status:"작성 중",notes:"",items:[item]};
 const a={...detail("a",1,e,"assessment_2"),assessment_rule_version:1};
 const b={...detail("b",2,{...e,items:[{...item,detail:{...item.detail,standard_levels:[{label:"A",description:"수정"}]}}]},"assessment_2"),assessment_rule_version:2};
 const r=compareSubmissions(a,b,row("a",1,"assessment_2"),row("b",2,"assessment_2"));
 expect(r.kind).toBe("ready");if(r.kind==="ready"){expect(r.changes).toHaveLength(2);expect(r.changes[0].before).toEqual(item.detail.standard_levels);expect(r.changes[1].group).toBe("학교 공통 기준");}
});
it("only compares earlier same course and scope, rejects wrong document scope",()=>{
 const a=row("a",1),b=row("b",2),c=row("c",3);
 expect(earlierSubmissions([c,b,{...row("other",1),course_id:"other"},row("assessment",1,"assessment_2"),a],b)).toEqual([a]);
 expect(compareSubmissions(detail("a",1,[unit]),detail("b",2,[unit]),a,{...b,course_id:"other"}).kind).toBe("error");
});
