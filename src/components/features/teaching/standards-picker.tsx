"use client";
import { confirmDialog } from "@/components/ui/feedback-dialog";
import { useState } from "react";
import { registeredStandardSearch,standardSearchDefaults,standardFilterValues } from "@/lib/standard-search";
import { Search, Plus } from "lucide-react";
import {TableDataPanel} from "@/components/ui/dynamic-table-data-panel";
import { Button } from "@/components/ui/button";
import { Field, InlineNotice, useMutation } from "@/components/common";
import { Drawer } from "@/components/ui/drawer";
import { NationalReferenceBrowser } from "./national-reference-browser";
import { registerStandard } from "@/app/teaching-actions";
import type { Context, Row } from "@/lib/models";
export function StandardPicker({
  context: c,
  value,
  onChange,
  subject,
  grade,
  label,
  disabled = false,
  showDescriptions = false,
  sidePanel = false,
  inline = false,
  onDone,
  onResolvedStandard,
}: {
  context: Context;
  value: string[];
  onChange: (ids: string[]) => void;
  subject: string;
  grade: number;
  label: string;
  disabled?: boolean;
  showDescriptions?: boolean;
  sidePanel?: boolean;
  inline?: boolean;
  onDone?: () => void;
  onResolvedStandard?: (standard:Row<"achievement_standards">)=>void;
}) {
  const [open, setOpen] = useState(false),
    [query, setQuery] = useState(""),
    [version, setVersion] = useState(()=>standardSearchDefaults(c.schoolType,c.year?.year,grade,subject).version),
    [school,setSchool]=useState(c.schoolType as string),
    [filterSubject,setFilterSubject]=useState(subject),
    [gradeBand,setGradeBand]=useState(""),
    [register, setRegister] = useState(false),
    [reference,setReference]=useState(()=>c.teaching!.standards.length===0),
    [extra, setExtra] = useState<Row<"achievement_standards">[]>([]);
  const m = useMutation();
  const canAdd=value.length<50;
  const connect=(s:Row<"achievement_standards">)=>{
    setExtra(prev=>prev.some(x=>x.id===s.id)?prev:[...prev,s]);
    onResolvedStandard?.(s);
    if(!disabled&&canAdd&&!value.includes(s.id))onChange([...value,s.id]);
  };
  const standards = [
    ...c.teaching!.standards,
    ...extra.filter((s) => !c.teaching!.standards.some((t) => t.id === s.id)),
  ];
  const result=registeredStandardSearch(standards,value,{school,version,subject:filterSubject,gradeBand,query});
  const found=result.options;
  const resetFilters=()=>{const d=standardSearchDefaults(c.schoolType,c.year?.year,grade,subject);setSchool(d.school);setVersion(d.version);setFilterSubject(d.subject);setGradeBand("");setQuery("");};
  const remove=async (id:string)=>{if(!disabled&&(await confirmDialog("성취기준 연결을 해제할까요? 관련 평가요소의 기준 연결도 해제될 수 있으며 작성 문구는 유지됩니다.")))onChange(value.filter(x=>x!==id));};
  const pickerContent=<>
        <Button type="button" variant="outline" onClick={()=>setReference(v=>!v)}>{reference?"공통 자료 닫기":"국가 교육과정 자료에서 선택"}</Button>
        {(inline||open)&&reference&&<NationalReferenceBrowser context={c} subject={subject} grade={grade} mode="standards" editable={!disabled&&canAdd} onSelect={connect}/>}
        <p className="muted-small">학교 등록 자료 · 선택 {value.length}/50개</p>
        {!canAdd&&<p role="status" className="muted-small">최대 50개까지 연결할 수 있습니다. 기존 기준을 해제한 후 추가하세요.</p>}
        <section aria-label="현재 선택한 성취기준">
          <h4>선택한 성취기준 ({result.selected.length}개)</h4>
          <div className="standards-list">
            {result.selected.map(({id,standard:s})=><div key={id} className="national-reference-item"><strong>{s?.code??"등록 원본 확인 필요"}</strong>{s&&<><small>{[s.curriculum_version,s.school_type,s.subject,s.grade_band].join(" · ")}</small><p>{s.content}</p></>}{!disabled&&<Button type="button" size="sm" variant="outline" onClick={()=>remove(id)}>연결 해제</Button>}</div>)}
            {!result.selected.length&&<p className="muted-small">아직 연결된 성취기준이 없습니다.</p>}
          </div>
        </section>
        <div className="standard-filters">
          <input aria-label="성취기준 검색" placeholder="코드·본문·과목 검색" value={query} onChange={e=>setQuery(e.target.value)}/>
          <select aria-label="학교급 필터" value={school} onChange={e=>{setSchool(e.target.value);setGradeBand("");}}><option value="">모든 학교급</option>{standardFilterValues(standards.map(s=>s.school_type),school).map(v=><option key={v}>{v}</option>)}</select>
          <select aria-label="교육과정 버전 필터" value={version} onChange={e=>{setVersion(e.target.value);setGradeBand("");}}><option value="">모든 버전</option>{standardFilterValues([...standards.map(s=>s.curriculum_version),"2022 개정","2015 개정","기타"],version).map(v=><option key={v}>{v}</option>)}</select>
          <select aria-label="과목 필터" value={filterSubject} onChange={e=>{setFilterSubject(e.target.value);setGradeBand("");}}><option value="">모든 과목</option>{standardFilterValues(standards.map(s=>s.subject),filterSubject).map(v=><option key={v}>{v}</option>)}</select>
          <select aria-label="학년군 필터" value={gradeBand} onChange={e=>setGradeBand(e.target.value)}><option value="">모든 학년군</option>{standardFilterValues(standards.map(s=>s.grade_band),gradeBand).map(v=><option key={v}>{v}</option>)}</select>
          <Button type="button" size="sm" variant="outline" onClick={resetFilters}>현재 교과 기준</Button>
          <Button type="button" size="sm" variant="outline" onClick={()=>{setSchool("");setVersion("");setFilterSubject("");setGradeBand("");setQuery("");}}>전체 자료 보기</Button>
        </div>
        <p className="muted-small">검색 결과 {found.length}개</p>
        <div className="standards-list">
          {found.map((s) => (
            <label key={s.id}>
              <input
                type="checkbox"
                checked={value.includes(s.id)}
                disabled={disabled||(!canAdd&&!value.includes(s.id))}
                onChange={(e) => {if(disabled)return;if(e.target.checked){connect(s);}else onChange(value.filter(id=>id!==s.id));}}
              />
              <div>
                <strong>{s.code}</strong>
                <small>
                  {s.curriculum_version} · {s.school_type} · {s.subject} ·{" "}
                  {s.grade_band}
                </small>
                <p>{s.content}</p>
              </div>
            </label>
          ))}
          {!found.length && (
            <p className="muted">
              현재 조건에 해당하는 미선택 기준이 없습니다. 필터를 변경하거나 국가 자료를 확인하세요.
            </p>
          )}
        </div>
        <div className="teaching-actions">
          <Button
            type="button"
            variant="outline"
            disabled={disabled||!canAdd}
            onClick={() => setRegister(!register)}
          >
            <Plus size={15} /> 성취기준 직접 등록
          </Button>
          {(!inline || onDone) && (
            <Button type="button" onClick={() => { if (inline) onDone?.(); else setOpen(false); }}>
              선택 완료 ({value.length}개)
            </Button>
          )}
        </div>
        {register && !disabled && canAdd && (
          <form
            className="standard-registration"
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              m.execute(
                () =>
                  registerStandard({
                    workspace_id: c.workspace.id,
                    curriculum_version: f.get("curriculum_version"),
                    school_type: f.get("school_type"),
                    subject: f.get("subject"),
                    grade_band: f.get("grade_band"),
                    code: f.get("code"),
                    content: f.get("content"),
                  }),
                (s) => {
                  connect(s);
                  setRegister(false);
                  setQuery("");
                  resetFilters();
                },
                "성취기준을 등록하고 연결했습니다.",
              );
            }}
          >
            <div className="form-two">
              <Field label="교육과정 버전" id="standard-version">
                <select id="standard-version" name="curriculum_version" defaultValue={standardSearchDefaults(c.schoolType,c.year?.year,grade,subject).version}>
                  {["2022 개정", "2015 개정", "기타"].map((v) => (
                    <option key={v}>{v}</option>
                  ))}
                </select>
              </Field>
              <Field label="성취기준 학교급" id="standard-school">
                <select
                  id="standard-school"
                  name="school_type"
                  defaultValue={c.schoolType}
                >
                  {["초등학교", "중학교", "고등학교"].map((v) => (
                    <option key={v}>{v}</option>
                  ))}
                </select>
              </Field>
              <Field label="성취기준 과목" id="standard-subject">
                <input
                  id="standard-subject"
                  name="subject"
                  defaultValue={subject}
                  required
                  maxLength={120}
                />
              </Field>
              <Field label="성취기준 학년·학년군" id="standard-grade">
                <input
                  id="standard-grade"
                  name="grade_band"
                  defaultValue={`${grade}학년`}
                  required
                  maxLength={60}
                />
              </Field>
            </div>
            <Field label="성취기준 코드" id="standard-code">
              <input id="standard-code" name="code" required maxLength={80} />
            </Field>
            <Field label="성취기준 내용" id="standard-content">
              <textarea
                id="standard-content"
                name="content"
                required
                maxLength={5000}
                rows={4}
              />
            </Field>
            <Button disabled={m.pending}>등록 후 연결</Button>
          </form>
        )}
        <InlineNotice mutation={m} />
  </>;
  if (inline) return <div className="form-stack">{pickerContent}</div>;
  return (
    <div className="standard-control">
      {!sidePanel&&<div className={showDescriptions ? "standard-chips standard-chips-detailed" : "standard-chips"}>
        {[...new Set(value)].map((id) => (
          <span key={id} title={standards.find((s) => s.id === id)?.content}>
            {standards.find((s) => s.id === id)?.code ?? "연결 확인 필요"}
            {showDescriptions && <small>{standards.find((s) => s.id === id)?.content}</small>}
          </span>
        ))}
      </div>}
      <Button
        type="button"
        size="sm"
        variant="outline"
        onClick={() => {resetFilters();setOpen(true);}}
        aria-label={label}
      >
        <Search size={13} /> {sidePanel?"국가 자료 조회 · 직접 등록":"성취기준 "+(value.length ? value.length+"개" : "선택")}
      </Button>
      {sidePanel?<TableDataPanel open={open} onClose={()=>setOpen(false)} title="성취기준 선택" description="국가 공통 자료를 참고하거나 기존 학교 등록 자료를 선택하세요.">{pickerContent}</TableDataPanel>:<Drawer open={open} onOpenChange={setOpen} title="성취기준 선택" description="국가 공통 자료를 참고하거나 기존 학교 등록 자료를 선택하세요." size="lg" trackFormChanges={false}>{pickerContent}</Drawer>}
    </div>
  );
}
