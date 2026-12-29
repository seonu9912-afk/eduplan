import {it,expect} from "vitest";
import {submissionCrossCurricular,crossCurricularChanges} from "../../src/lib/submission-cross-curricular";
import {emptyUnit} from "../../src/lib/teaching";
const id="123e4567-e89b-42d3-a456-426614174000";
const settings={schema_version:1 as const,counting_note:"기준",topics:[{id,name:"인권",active:true,source_note:"근거",targets:[{grade:2,minimum_hours:6}]}]};
const detail={scope:"lesson" as const,cross_curricular_version:1,cross_curricular_snapshot:settings,content:[{...emptyUnit(),cross_curricular:[{topic_id:id,topic_name:"인권",hours:2,note:""}]}],course:{grade:2,semester:2,subject_name:"국어",teacher_name:"교사",classes:[]}};
it("uses only saved topic data, keeps absent historical metadata distinct",()=>{
 const r=submissionCrossCurricular(detail);expect(r.kind).toBe("ready");if(r.kind==="ready")expect(r.entries[0]).toMatchObject({topicName:"인권",target:6});
 const old=submissionCrossCurricular({...detail,cross_curricular_version:null,cross_curricular_snapshot:null});expect(old.kind).toBe("ready");if(old.kind==="ready"){expect(old.version).toBeNull();expect(old.entries[0].target).toBeNull();}
 expect(submissionCrossCurricular({...detail,cross_curricular_snapshot:null}).kind).toBe("error");
});
it("compares current settings without changing historical data",()=>{
 const current={...settings,topics:[{...settings.topics[0],name:"인권·존중",active:false,targets:[{grade:2,minimum_hours:8}]}]};
 expect(crossCurricularChanges(settings,current,[id],2)[0].changes).toEqual(["주제명 변경","사용 중지","학년별 연간 목표 변경"]);expect(settings.topics[0].name).toBe("인권");
});
