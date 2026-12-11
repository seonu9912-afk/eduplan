"use client";
import type {Context} from "@/lib/models";
import type {CurriculumPublication} from "@/lib/school-publications";
import {type CurriculumDocument,evaluateCell,isValidWeekCount,validateDocument} from "@/lib/curriculum-design";
import {buildCurriculumTableModel} from "@/lib/curriculum-engine";
import {CurriculumWorksheet} from "./curriculum-worksheet";
import "./curriculum-enhanced.css";
import "./curriculum-display.css";

/** Only use the editor's calculator for a complete, self-consistent published snapshot.
 * Never read the current draft or infer a missing historical week rule. */
export function publishedModel(c:Context,p:CurriculumPublication){
 const raw=p.design;
 if(!raw||raw.format!=="eduplan-curriculum-v2"||!raw.weeks||!Array.isArray(raw.cells))return null;
 const doc=raw as unknown as CurriculumDocument;
 if(doc.cohortYear!==p.cohort_year)return null;
 const ids=new Set(p.hours.map(h=>h.subject_id));
 if(!ids.size||[...ids].some(id=>!c.subjects.some(s=>s.id===id)))return null;
 const subjects=c.subjects.filter(s=>ids.has(s.id)).map(s=>({...s,name:p.subject_names?.[s.id]??s.name}));
 const context={...c,subjects};
 const hours=new Map(p.hours.map(h=>[h.subject_id+"|"+h.grade+"|"+h.semester,h.hours]));
 const cellKeys=new Set<string>();
 for(const cell of doc.cells){
  if(!cell||!Array.isArray(cell.adjustments)||!Number.isFinite(cell.weekly)||!Number.isFinite(cell.manual))return null;
  const key=cell.subjectId+"|"+cell.grade+"|"+cell.semester;
  if(cellKeys.has(key))return null;
  cellKeys.add(key);
  const y=p.cohort_year+cell.grade-1;
  const rule=doc.termWeeks?.[y+":"+cell.semester]??doc.weeks[String(y)];
  if(!rule||!isValidWeekCount(rule.count))return null;
  const calculation=evaluateCell(doc,cell);
  if(!calculation.valid||calculation.total!==(hours.get(key)??0))return null;
 }
 if([...hours.keys()].some(key=>!cellKeys.has(key)))return null;
 const filtered:CurriculumDocument={...doc,cells:doc.cells.filter(cell=>ids.has(cell.subjectId)),excludedSubjectIds:doc.excludedSubjectIds?.filter(id=>ids.has(id)),
  creativeActivityGroups:doc.creativeActivityGroups&&Object.fromEntries(Object.entries(doc.creativeActivityGroups).filter(([id])=>ids.has(id))),
  sportsClubActivities:doc.sportsClubActivities&&Object.fromEntries(Object.entries(doc.sportsClubActivities).filter(([id])=>ids.has(id))),
  autonomyGroupKeys:doc.autonomyGroupKeys&&Object.fromEntries(Object.entries(doc.autonomyGroupKeys).filter(([id])=>ids.has(id))),
  choiceSets:doc.choiceSets?.map((choice,i)=>({...choice,id:choice.id??"published-choice-"+i,name:choice.name??"선택과목군"}))};
 if(validateDocument(context,filtered).length)return null;
 const plan:Context["plans"][number]={id:p.id,cohort_year:p.cohort_year,school_id:null,source:"publication",unit:p.unit??"hours",updated_at:p.confirmed_at,version:p.version,workspace_id:c.workspace.id};
 const credits=p.unit==="credits";
 const model=buildCurriculumTableModel({context,view:"cohort",cohort:p.cohort_year,currentYear:c.year?.year??p.cohort_year,displayGrades:c.grades,plans:[plan],documents:{[p.id]:filtered},credits,paired:!credits,viewMode:"semester"});
 return {context,model,doc:filtered,credits};
}

export function PublishedCurriculumWorksheet({context,publication,operating}:{context:Context;publication:CurriculumPublication;operating:boolean}){
 const result=publishedModel(context,publication);
 const title=publication.cohort_year+"학년도 입학생 · "+publication.version+"차";
 if(!result)return <p className="oc-publication-note">{title}: 기존 공개본에 전체 편성 계산 자료가 없거나 현재 과목 목록과 일치하지 않아 위 공개 시수표를 유지합니다.</p>;
 const noop=()=>{};
 return <section className="cv2 cv2-paired-editor oc-published-worksheet" aria-label={title+" 교육과정 전체 편성표"}>
  {operating&&<h3>{title}</h3>}
  <CurriculumWorksheet context={result.context} model={result.model} view="cohort" cohort={publication.cohort_year} currentYear={context.year?.year??publication.cohort_year} displayGrades={context.grades} credits={result.credits} paired={!result.credits} readOnly editable={false} catalogEditable={false} pendingEdit={false} wideMobile states={{[publication.id]:{doc:result.doc,locked:false,saving:false}}} issueCellKeys={new Map()} onChangeValue={noop} onPaste={()=>false} onDraftChange={noop} onTermWeeksChange={noop} onOpenAdjust={noop} onSubjectSaved={noop} tableId={"published-curriculum-"+publication.id}/>
 </section>;
}
