"use client";
import { useState } from "react";
import { Disclosure } from "@/components/ui/disclosure";
import { AssessmentPeriodField } from "./assessment-period-field";
import { AssessmentDesign } from "./assessment-design";
import { AssessmentScorePolicyFields } from "./assessment-score-policy-fields";
import { AssessmentStandardCoverage } from "./assessment-standard-coverage";
import { AssessmentComposition } from "./assessment-composition";
import { assessmentComposition } from "@/lib/assessment-composition";
import { AssessmentSchedule } from "./assessment-links";
import {
  copyAssessment,
  changeAssessmentStandards,
} from "@/lib/teaching-authoring";
import type { TeachingUnit } from "@/lib/teaching";
import type { LinkedCalendar } from "@/lib/teaching-calendar-context";
import { PageToolbar, ToolbarGroup } from "@/components/ui/page-toolbar";
import { Button } from "@/components/ui/button";
import { Plus, Copy, Trash2, ArrowUp, ArrowDown, ChevronLeft, ChevronRight } from "lucide-react";
import {
  emptyAssessment,
  type TeachingDocument,
  type AssessmentItem,
} from "@/lib/teaching";
import type { Context, Row } from "@/lib/models";
import { StandardPicker } from "./standards-picker";
import { RubricEditor } from "./rubric-editor";
import { EvaluationFields, AssessmentDetailFields } from "./report-fields";
import { SchoolAssessmentRulesReference } from "./school-assessment-rules-reference";
import type { ReportPolicy } from "@/lib/teaching-report";
import { emptyEvaluationDetail, type ReportFormat } from "@/lib/teaching-format";
import { schoolAssessmentValueLimit,setSchoolAssessmentValue } from "@/lib/school-assessment-fields";
import { authoringSectionEnabled } from "@/lib/school-teaching-format";
type Evaluation = TeachingDocument["evaluations"][number];
export function AssessmentEditor({
  context: c,
  policyInput,
  onRefreshPolicy,
  schoolFormat,
  showAllFields,
  course,
  value,
  units,
  calendar,
  onChangeUnits,
  onOpenLesson,
  lessonLinkSource,
  onOpenLessonPlan,
  onChange,
  editable,
  selectedId,
  onSelect,
}: {
  context: Context;
  policyInput?: ReportPolicy;
  schoolFormat?: ReportFormat|null;
  showAllFields?: boolean;
  onRefreshPolicy?: () => void;
  course: Row<"teaching_courses">;
  value: Evaluation;
  units: TeachingUnit[];
  calendar: LinkedCalendar;
  onChangeUnits: (units: TeachingUnit[]) => void;
  onOpenLesson: (id: string) => void;
  lessonLinkSource: "legacy" | "table" | "loading";
  onOpenLessonPlan: () => void;
  onChange: (v: Evaluation, undoable?: boolean) => void;
  editable: boolean;
  selectedId: string | null;
  onSelect: (id: string | null) => void;
}) {
  const [resolvedStandards,setResolvedStandards]=useState<Row<"achievement_standards">[]>([]);
  const standards=[...c.teaching!.standards,...resolvedStandards.filter(s=>!c.teaching!.standards.some(x=>x.id===s.id))];
  const rememberStandard=(s:Row<"achievement_standards">)=>setResolvedStandards(prev=>prev.some(x=>x.id===s.id)?prev:[...prev,s]);
  const [bulkMode,setBulkMode]=useState(false);
  const [selectedForDelete,setSelectedForDelete]=useState<string[]>([]);
  const [detailTab, setDetailTab] = useState<"basic" | "design" | "rubric" | "schedule">("basic");
  const explicitSelection = value.items.some(item => item.id === selectedId);
  const activeId = explicitSelection ? selectedId : value.items[0]?.id;
  const selectItem = (id: string | null) => { onSelect(id); setDetailTab("basic"); };
  const addItem = (type:AssessmentItem["type"]="수행평가",open=true) => { if(!editable||value.items.length>=200)return;const item = {...emptyAssessment(),type}; onChange({ ...value, items: [...value.items, item] }); if(open)selectItem(item.id); };
  const selectedItems=value.items.filter(item=>selectedForDelete.includes(item.id));
  const stopBulk=()=>{setBulkMode(false);setSelectedForDelete([]);};
  const deleteSelected=()=>{
    if(!editable||!selectedItems.length)return;
    if(!window.confirm("선택한 평가 항목 "+selectedItems.length+"개와 채점기준을 삭제할까요? 해당 평가의 수업 연결도 해제됩니다. 저장하기 전에는 실행 취소할 수 있습니다."))return;
    const ids=new Set(selectedItems.map(item=>item.id));
    onChange({...value,status:"작성 중",items:value.items.filter(item=>!ids.has(item.id))},true);
    selectItem(null);stopBulk();
  };
  const resetEvaluation=()=>{
    if(!editable)return;
    if(!window.confirm(value.semester+"학기 평가계획의 입력 내용을 모두 비울까요? 학교 공통 양식과 평가 방식, 다른 학기의 계획 및 기존 제출본은 유지됩니다. 저장하기 전에는 실행 취소할 수 있습니다."))return;
    onChange({...value,status:"작성 중",notes:"",items:[],...(value.detail?{detail:emptyEvaluationDetail()}:{})},true);
    selectItem(null);stopBulk();
  };
  const composition=assessmentComposition(value);
  const weighted=composition.weighted,sum=composition.sum??0;
  const update = (id: string, next: Partial<AssessmentItem>) =>
    onChange({
      ...value,
      items: value.items.map((a) => (a.id === id ? { ...a, ...next } : a)),
    });
  const move = (i: number, d: number) => {
    const items = [...value.items];
    [items[i], items[i + d]] = [items[i + d], items[i]];
    onChange({ ...value, items });
  };
  return (
    <section className="teaching-section assessment-workspace" data-selected={explicitSelection}>
      <div className="assessment-overview"><PageToolbar className="section-title">
        <div>
          <h2 className="ep-page-toolbar-title">{value.semester}학기 평가계획</h2>
          <p>
            정기시험·수행평가 혼합, 수행평가 100%, 서술형 평가를 지원합니다.
          </p>
        </div>
        {editable && (
          <Button
            variant="outline"
            onClick={()=>addItem()}
          >
            <Plus /> 평가 항목 추가
          </Button>
        )}
      </PageToolbar>
      <ToolbarGroup className="assessment-mode">
        <label>
          평가 운영 방식
          <select
            aria-label="평가 운영 방식"
            value={value.mode}
            disabled={!editable}
            onChange={(e) =>
              onChange({ ...value, mode: e.target.value as Evaluation["mode"] })
            }
          >
            <option value="weighted">반영비율 사용</option>
            <option value="descriptive">비율 없는 평가 (자유학기 등)</option>
          </select>
        </label>
        <div
          className={`ratio-summary ${weighted && composition.state!=="complete" ? "needs-review" : ""}`}
          role="status"
        >
          {weighted
            ? `입력된 반영비율 합계 ${Number(sum.toFixed(6))}% / 100%${composition.missingRatios?" · 미입력 "+composition.missingRatios+"개":""}`
            : "점수·비율 합계 검토 제외"}
          {weighted && <div className="assessment-ratio-bar" aria-hidden="true">{value.items.map((item,i) => <span key={item.id} style={{width: `${Math.max(0,item.ratio ?? 0)/Math.max(100,sum)*100}%`, opacity: [1,.72,.48,.3][i%4]}} />)}</div>}
          <small>
            {weighted
              ? "합계가 맞지 않아도 초안 저장은 가능합니다."
              : "평가 내용과 성취 수준 중심으로 작성합니다. 이전 점수 입력은 보존됩니다."}
          </small>
        </div>
      </ToolbarGroup>
      <Disclosure compact className="assessment-authoring-options" label="학기 평가 구성 · 학교 공통 기준 및 작성 항목">
      <AssessmentComposition value={value} editable={editable} onChange={onChange} onSelect={selectItem} onAdd={type=>addItem(type,false)}/>
      {c.year && <SchoolAssessmentRulesReference
        key={c.workspace.id+":"+c.year.id}
        workspace={c.workspace.id}
        yearId={c.year.id}
        year={c.year.year}
        evaluation={value}
        editable={editable}
        onApplyBands={score_bands=>onChange({...value,detail:{...(value.detail??emptyEvaluationDetail()),score_bands}})}
      />}
      <EvaluationFields
        schoolFormat={schoolFormat}
        showAllFields={showAllFields}
        policyInput={policyInput}
        onRefreshPolicy={onRefreshPolicy}
        context={c} subject={course.subject_name} grade={course.grade}
        value={value.detail}
        onChange={(detail) => onChange({ ...value, detail })}
        editable={editable}
        weighted={weighted}
      />
      </Disclosure>
      {!value.items.length && (
        <div className="teaching-empty">
          <h3>평가를 수업과 연결하세요</h3>
          <p>평가 항목마다 관련 성취기준과 평가 요소를 작성합니다.</p>
          {editable && (
            <Button
              onClick={()=>addItem()}
            >
              첫 평가 추가
            </Button>
          )}
        </div>
      )}
      {authoringSectionEnabled(schoolFormat,"additional",showAllFields)&&<Disclosure compact label="평가계획 공통 유의사항" className="assessment-common-notes">
      <label className="assessment-notes">
        평가계획 공통 유의사항
        <textarea
          aria-label="평가계획 공통 유의사항"
          value={value.notes}
          maxLength={5000}
          rows={4}
          disabled={!editable}
          onChange={(e) => onChange({ ...value, notes: e.target.value })}
        />
      </label>
      </Disclosure>}
      </div>
      <div className="assessment-split">
      <aside className="assessment-item-list" aria-label="평가 항목 목록">
        <PageToolbar className="assessment-list-heading"><h3>평가 항목 {value.items.length}개</h3>{editable && <Button size="sm" variant="outline" onClick={()=>addItem()}><Plus size={14}/> 추가</Button>}</PageToolbar>
        {editable&&<div className="row-tools">
          <Button type="button" size="sm" variant="ghost" disabled={!value.items.length} onClick={()=>bulkMode?stopBulk():setBulkMode(true)}>{bulkMode?"선택 취소":"선택 삭제"}</Button>
          <Button type="button" size="sm" variant="ghost" onClick={resetEvaluation}>내용 초기화</Button>
        </div>}
        {editable&&bulkMode&&<div className="assessment-bulk-delete">
          <label><input type="checkbox" checked={value.items.length>0&&selectedItems.length===value.items.length} onChange={e=>setSelectedForDelete(e.target.checked?value.items.map(item=>item.id):[])}/> 전체 선택</label>
          {value.items.map((item,index)=><label key={item.id} style={{display:"flex",alignItems:"center",gap:6}}><input type="checkbox" checked={selectedForDelete.includes(item.id)} onChange={e=>setSelectedForDelete(ids=>e.target.checked?[...ids,item.id]:ids.filter(id=>id!==item.id))}/>{index+1}. {item.name||"새 평가 항목"}</label>)}
          <Button type="button" size="sm" variant="outline" disabled={!selectedItems.length} onClick={deleteSelected}><Trash2 size={14}/> {selectedItems.length}개 삭제</Button>
        </div>}
        {value.items.map((item,index) => <button type="button" key={item.id} aria-pressed={activeId === item.id} className="assessment-list-item" onClick={() => selectItem(item.id)}>
          <span className="assessment-list-meta">{item.type} {index+1}{weighted && item.ratio !== null && <b>{item.ratio}%</b>}</span>
          <span className="assessment-list-name">{item.name || "새 평가 항목"}<ChevronRight size={15}/></span>
          <small>{[item.period || "시기 미정",weighted && item.points !== null ? `${item.points}점 만점` : ""].filter(Boolean).join(" · ")}</small>
        </button>)}
      </aside>
      <div className="assessment-detail-area">
      {value.items.map((a, i) => (
        <article
          className="assessment-card"
          key={a.id}
          id={`assessment-${a.id}`}
          tabIndex={-1}
          hidden={activeId !== a.id}
        >
          <Button className="assessment-back" variant="ghost" size="sm" onClick={() => selectItem(null)}><ChevronLeft size={16}/> 평가 항목 목록</Button>
          <PageToolbar className="assessment-card-heading">
            <div className="assessment-title-block"><h3>
              {i + 1}. {a.name || "새 평가 항목"}
            </h3><p>{[a.type,a.period,weighted && a.ratio !== null ? `${a.ratio}% 반영` : ""].filter(Boolean).join(" · ")}</p></div>
            {editable && <Disclosure compact className="assessment-manage" label="항목 관리"><div className="row-tools">
              <button
                aria-label={`${i + 1}번 평가 위로`}
                disabled={!editable || i === 0}
                onClick={() => move(i, -1)}
              >
                <ArrowUp />
              </button>
              <button
                aria-label={`${i + 1}번 평가 아래로`}
                disabled={!editable || i === value.items.length - 1}
                onClick={() => move(i, 1)}
              >
                <ArrowDown />
              </button>
              <button
                aria-label={`${i + 1}번 평가 복제`}
                disabled={!editable}
                onClick={() => {
                  const copy = copyAssessment(a);
                  const items = [...value.items];
                  items.splice(i + 1, 0, copy);
                  onChange({ ...value, items });
                  selectItem(copy.id);
                }}
              >
                <Copy />
              </button>
              <button
                aria-label={`${i + 1}번 평가 삭제`}
                disabled={!editable}
                onClick={() => {
                  if (
                    window.confirm(
                      "이 평가과제와 채점기준을 삭제할까요? 수업 내용은 유지되고 이 과제의 연결만 해제됩니다.",
                    )
                  )
                    onChange({
                      ...value,
                      items: value.items.filter((v) => v.id !== a.id),
                    },true);
                }}
              >
                <Trash2 />
              </button>
            </div></Disclosure>}
          </PageToolbar>
          <nav className="assessment-detail-tabs" aria-label="평가 항목 작성 영역">{([["basic","기본 정보"],["design","과제 설계"],["rubric","채점기준"],["schedule","수업 연계"]] as const).map(([id,label]) => <button type="button" key={id} aria-pressed={detailTab === id} onClick={() => setDetailTab(id)}>{label}</button>)}</nav>
          <div className="assessment-detail-pane" hidden={detailTab !== "basic"}>
          <div className="assessment-fields">
            <label>
              평가 유형
              <select
                aria-label={`${i + 1}번 평가 유형`}
                value={a.type}
                disabled={!editable}
                onChange={(e) =>
                  update(a.id, {
                    type: e.target.value as AssessmentItem["type"],
                  })
                }
              >
                {["정기시험", "수행평가", "기타"].map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </select>
            </label>
            <label>
              평가영역·평가명
              <input
                aria-label={`${i + 1}번 평가명`}
                value={a.name}
                maxLength={200}
                disabled={!editable}
                onChange={(e) => update(a.id, { name: e.target.value })}
              />
            </label>
            <AssessmentPeriodField label={`${i+1}번 평가 시기`} value={a.period} editable={editable}
              onChange={period=>update(a.id,{period})}/>
            <Disclosure compact label={a.start||a.end?"저장된 상세 날짜":"상세 날짜 (선택)"} className="assessment-period-dates">
              <p className="muted-small">월 단위 계획만으로도 작성할 수 있어요. 날짜가 정해진 경우에만 입력하세요.</p>
              <div className="assessment-fields">
                <label>시작일<input aria-label={`${i+1}번 평가 시작일`} type="date" value={a.start}
                  disabled={!editable} onChange={e=>update(a.id,{start:e.target.value})}/></label>
                <label>종료일<input aria-label={`${i+1}번 평가 종료일`} type="date" value={a.end}
                  disabled={!editable} onChange={e=>update(a.id,{end:e.target.value})}/></label>
              </div>
            </Disclosure>
            <label>
              횟수
              <input
                aria-label={`${i + 1}번 평가 횟수`}
                type="number"
                min={1}
                max={100}
                value={a.count ?? ""}
                disabled={!editable}
                onChange={(e) =>
                  update(a.id, {
                    count:
                      e.target.value === "" ? null : Number(e.target.value),
                  })
                }
              />
            </label>
            {weighted && (
              <>
                <label>
                  반영비율 (%)
                  <input
                    aria-label={`${i + 1}번 반영비율`}
                    type="number"
                    min={0}
                    max={100}
                    step="0.1"
                    value={a.ratio ?? ""}
                    disabled={!editable}
                    onChange={(e) =>
                      update(a.id, {
                        ratio:
                          e.target.value === "" ? null : Number(e.target.value),
                      })
                    }
                  />
                </label>
                <label>
                  영역 배점
                  <input
                    aria-label={`${i + 1}번 영역 배점`}
                    type="number"
                    min={0}
                    max={10000}
                    step="0.1"
                    value={a.points ?? ""}
                    disabled={!editable}
                    onChange={(e) =>
                      update(a.id, {
                        points:
                          e.target.value === "" ? null : Number(e.target.value),
                      })
                    }
                  />
                </label>
                {(a.type==="정기시험"||a.type==="수행평가")&&<>
                  {(["response","essay"] as const).map(category=>{
                    const isResponse=category==="response";
                    const label=isResponse?"서답형 전체":"서·논술형";
                    const points=isResponse?a.response_points:a.written_points;
                    const mode=(isResponse?a.response_points_mode:a.written_points_mode)??(points==null?"undecided":"exact");
                    const patch=(mode:"exact"|"minimum"|"undecided",points:number|null)=>isResponse?{response_points_mode:mode,response_points:points}:{written_points_mode:mode,written_points:points};
                    return <div key={category} className="assessment-wide report-field-grid">
                      <label>{label} 배점 입력 방식<select aria-label={label+" 배점 입력 방식"} value={mode} disabled={!editable} onChange={e=>{const next=e.target.value as typeof mode;update(a.id,patch(next,next==="undecided"?null:points??null));}}><option value="undecided">미정</option><option value="exact">확정 배점</option><option value="minimum">최소 배점 (이상)</option></select></label>
                      {mode!=="undecided"&&<label>{label} {mode==="minimum"?"최소 ":""}배점<input aria-label={label+" 배점"} type="number" min={0} max={10000} step="any" value={points??""} disabled={!editable} onChange={e=>{const n=e.target.value===""?null:e.target.valueAsNumber;if(n===null||Number.isFinite(n)&&n>=0&&n<=10000)update(a.id,patch(mode,n));}}/><small>해당 문항이 없으면 확정 0점으로 입력하세요.</small></label>}
                      {mode!=="undecided"&&points!=null&&a.points!=null&&points>a.points&&<p role="alert" className="notice notice-error">{label} 배점은 총배점을 초과할 수 없습니다.</p>}
                      {mode!=="undecided"&&points!=null&&a.points!=null&&a.points>0&&points<=a.points&&a.ratio!=null&&<p className="muted-small">학기말 {label} 반영 비율: {Number((a.ratio*points/a.points).toFixed(6))}%{mode==="minimum"?" 이상":""}</p>}
                    </div>;
                  })}
                  {a.response_points!=null&&(a.response_points_mode??"exact")==="exact"&&a.written_points!=null&&a.written_points_mode!=="undecided"&&a.written_points>a.response_points&&<p role="alert" className="assessment-wide notice notice-error">서·논술형 배점은 확정 서답형 전체 배점을 초과할 수 없습니다.</p>}
                  <p className="assessment-wide muted-small">서답형 전체에 포함되는 서·논술형 배점은 별도 기록합니다. 두 점수를 합산하지 않으며, 서·논술형 이외의 배점을 선택형으로 추정하지 않습니다.</p>
                </>}
              </>
            )}
            <label className="assessment-wide">
              평가 요소
              <textarea
                aria-label={`${i + 1}번 평가 요소`}
                value={a.element}
                maxLength={3000}
                rows={3}
                disabled={!editable}
                onChange={(e) => update(a.id, { element: e.target.value })}
              />
            </label>
            <label className="assessment-wide">
              평가 방법
              <textarea
                aria-label={`${i + 1}번 평가 방법`}
                value={a.method}
                maxLength={2000}
                rows={3}
                disabled={!editable}
                onChange={(e) => update(a.id, { method: e.target.value })}
              />
            </label>
            <div className="assessment-wide">
              <span className="field-label">관련 성취기준</span>
              <StandardPicker
                context={c}
                value={a.standard_ids}
                onChange={(standard_ids) =>
                  update(a.id, changeAssessmentStandards(a, standard_ids))
                }
                subject={course.subject_name}
                grade={course.grade}
                label={`${i + 1}번 평가 성취기준 선택`}
                disabled={!editable}
                showDescriptions
                onResolvedStandard={rememberStandard}
              />
            </div>
            <label className="assessment-wide">
              성적처리·평가 유의사항
              <textarea
                aria-label={`${i + 1}번 평가 유의사항`}
                value={a.notes}
                maxLength={3000}
                rows={3}
                disabled={!editable}
                onChange={(e) => update(a.id, { notes: e.target.value })}
              />
            </label>
          </div>
          {!!value.school_fields?.length&&<fieldset className="assessment-school-fields">
            <legend>학교 추가 항목</legend>
            {value.school_fields.map(field=><label key={field.id}>{field.name}
              <textarea aria-label={`${i + 1}번 세부 작성 ${field.name}`} rows={2} maxLength={schoolAssessmentValueLimit}
                disabled={!editable} value={a.school_values?.[field.id]??""} onChange={e=>update(a.id,{school_values:setSchoolAssessmentValue(a.school_values,field.id,e.target.value)})}/>
            </label>)}
          </fieldset>}
          <AssessmentScorePolicyFields item={a} weighted={weighted} editable={editable} onChange={score_policy=>update(a.id,{score_policy})}/>
          <AssessmentDetailFields
            context={c} subject={course.subject_name} grade={course.grade}
            item={a}
            standards={standards.filter((s) =>
              a.standard_ids.includes(s.id),
            )}
            name={`${i + 1}번 평가`}
            onChange={(detail) => update(a.id, { detail })}
            editable={editable}
            weighted={weighted}
          />
          </div>
          <div className="assessment-detail-pane" hidden={detailTab !== "design"}>
          <AssessmentStandardCoverage item={a} units={units} standards={standards} editable={editable} onChange={next=>update(a.id,next)} onRubric={()=>setDetailTab("rubric")} onSchedule={()=>setDetailTab("schedule")}/>
          <AssessmentDesign
            item={a}
            name={`${i + 1}번 평가`}
            editable={editable}
            onChange={(next) => update(a.id, next)}
          />
          </div>
          <div className="assessment-detail-pane" hidden={detailTab !== "schedule"}>
          <AssessmentSchedule
            item={a}
            units={units}
            calendar={calendar}
            editable={editable && lessonLinkSource==="legacy"}
            onChange={onChangeUnits}
            onOpen={onOpenLesson}
            tableOwnsLinks={lessonLinkSource==="table"}
            onOpenTable={onOpenLessonPlan}
          />
          </div>
          <div className="assessment-detail-pane" hidden={detailTab !== "rubric"}>
            <RubricEditor
              name={`${i + 1}번 평가`}
              expectedPoints={a.points}
              value={a.rubric}
              stages={a.stages ?? []}
              standards={standards.filter((s) =>
                a.standard_ids.includes(s.id),
              )}
              weighted={weighted}
              editable={editable}
              onChange={(rubric) => update(a.id, { rubric })}
            />
          </div>
        </article>
      ))}
      </div>
      </div>

    </section>
  );
}
