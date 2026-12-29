import {it,expect} from "vitest";
import {checkExportSnapshot,combinedSubmissionReport,compilationContents,orderedExportEntries,missingExportGrades,type ExportEntry} from "../../src/lib/final-submission-export";
import {defaultReportFormat} from "../../src/lib/teaching-format";
import type {SubmissionDetail,TeachingSubmission} from "../../src/lib/teaching-submissions";
const row:TeachingSubmission={id:"s",course_id:"c",version:3,scope:"lesson",status:"accepted",submitted_at:"",reviewed_at:null,review_note:"",grade:2,semester:2,subject_name:"국어",teacher_name:"교사",current_version:null,can_submit:false,submitted_classes:[]};
const detail:SubmissionDetail={id:"s",version:3,scope:"lesson",status:"accepted",events:[],course:{grade:2,semester:2,subject_name:"국어",teacher_name:"교사",classes:[]},content:[],teaching_format_version:0,teaching_format_source:"default",teaching_format_snapshot:defaultReportFormat(),cross_curricular_version:0,cross_curricular_snapshot:null};
it("holds changed versions, missing snapshots and non-accepted originals",()=>{const v={format:0,cross:0,rules:0,policy:0};expect(checkExportSnapshot(detail,row,v)).toEqual([]);expect(checkExportSnapshot(detail,row,{...v,cross:1})).toHaveLength(1);expect(checkExportSnapshot({...detail,teaching_format_snapshot:null},row,v)).toHaveLength(1);expect(checkExportSnapshot({...detail,status:"reviewing"},row,v)).toHaveLength(1);});
const entry=(id:string,grade:number,subject:string,scope:ExportEntry["scope"]="lesson",courseId=id):ExportEntry=>({id,version:3,label:subject+" "+scope,classes:grade+"-1",grade,subject,teacher:"교사",courseId,scope,sections:[{title:id,orientation:"landscape",blocks:[]}]});
it("preserves orientation, deduplicates IDs and places exceptions in a separate front section",()=>{
 const e=entry("s",2,"국어");
 const r=combinedSubmissionReport("부분 취합본",[e,e],[{label:"수학",reason:"미제출"}],[],"2026-11-30");
 expect(r.sections).toHaveLength(4);
 expect(r.sections[3].orientation).toBe("landscape");
 expect(r.sections[1].title).toBe("목차");
 expect(JSON.stringify(r.sections[2])).toContain("미제출");
 expect(compilationContents([e,e],true)).toEqual([{id:"s",version:3,label:e.label,firstSection:4,lastSection:4}]);
});
it("orders by numeric grade, Korean subject and paired course scope without mutating input",()=>{
 const lesson=entry("lesson",1,"국어","lesson","course");
 lesson.sections.push({title:"추가 구역",orientation:"portrait",blocks:[]});
 const assessment=entry("assessment",1,"국어","assessment_2","course");
 const rows=[entry("later",2,"국어"),entry("math",1,"수학"),assessment,lesson];
 expect(orderedExportEntries(rows).map(x=>x.id)).toEqual(["lesson","assessment","math","later"]);
 expect(rows[0].id).toBe("later");
 const toc=compilationContents(rows,false);
 expect(toc.map(x=>[x.firstSection,x.lastSection])).toEqual([[3,4],[5,5],[6,6],[7,7]]);
 const report=combinedSubmissionReport("취합본",rows,[],[],"2026-11-30");
 expect(report.sections.map(x=>x.title)).toEqual(["취합본","목차","lesson","추가 구역","assessment","math","later"]);
 for(const item of toc)expect(report.sections[item.firstSection-1].title).toBe(item.id);
 expect(JSON.stringify(report.sections[1])).toContain("3–4");
});
it("keeps notes for warning-only compilations and handles zero included documents",()=>{
 const report=combinedSubmissionReport("부분 취합본",[],[],[{label:"국어",reason:"참고"}],"2026-11-30");
 expect(report.sections.map(x=>x.title)).toEqual(["부분 취합본","목차","취합 제외 및 출력 참고사항"]);
 expect(JSON.stringify(report.sections[1])).toContain("포함 문서 없음");
 expect(compilationContents([],true)).toEqual([]);
});


it("flags a wholly absent grade even when another grade has curriculum targets",()=>{const targets=[{grade:1,semester:2},{grade:2,semester:1}];expect(missingExportGrades([1,2,3],targets,2,"all")).toEqual([2,3]);expect(missingExportGrades([1,2,3],targets,2,"1")).toEqual([]);});
