"use client";
import {useState} from "react";
import {Button} from "@/components/ui/button";
import {Dialog,DialogContent,DialogDescription,DialogTitle} from "@/components/ui/dialog";
import type {ColumnType,TableColumn} from "@/lib/dynamic-table";
import type {ColumnAppearance} from "@/lib/dynamic-column-appearance";
import type {CellStyle} from "@/lib/dynamic-table-presentation";

const descriptions:Record<string,string>={
 text:"한 번 클릭하여 바로 내용을 작성합니다.",number:"숫자만 입력합니다.",month:"1~12 사이의 월을 입력합니다.",week:"주차를 숫자로 입력합니다.",hours:"시수 또는 차시를 입력합니다.",date:"날짜를 선택합니다.",range:"시작일과 종료일을 선택합니다.",
 standards:"성취기준 DB에서 복수 선택하거나 설명을 직접 작성합니다.",assessment:"평가계획의 평가 영역을 선택하고 설명을 직접 작성합니다.",calendar:"비고를 직접 작성하고 학교 학사일정에서 행사명과 날짜를 가져옵니다. 가져온 내용은 작성 당시의 기록으로 유지됩니다.",select:"설정한 선택지에서 항목을 선택합니다.",checkbox:"예·아니오 값을 선택합니다."
};
const emptyColumn:TableColumn={id:"",name:"",type:"text",typeVersion:1,width:160,options:{}};
type Props={column?:TableColumn;types:ColumnType[];canConfigure:boolean;canEdit:boolean;canArchive:boolean;canPrintOff:boolean;hasValues:boolean;canMerge:boolean;onClose:()=>void;onApply:(c:TableColumn)=>string|null;onMerge?:()=>void;onUnmerge?:()=>void;onMove?:(step:number)=>void;onArchive?:()=>void;moveLeft:boolean;moveRight:boolean};
export function ColumnSettingsDialog({column,types,canConfigure,canEdit,canArchive,canPrintOff,hasValues,canMerge,onClose,onApply,onMerge,onUnmerge,onMove,onArchive,moveLeft,moveRight}:Props){
 const [draft,setDraft]=useState<TableColumn>(()=>structuredClone(column??emptyColumn));
 const [choices,setChoices]=useState((column?.options.choices??[]).join(", "));
 const [error,setError]=useState("");
 const appearance=draft.options.appearance??{}, style=appearance.style??{};
 const patch=(next:Partial<TableColumn>)=>setDraft(c=>({...c,...next}));
 const option=(next:Partial<TableColumn["options"]>)=>setDraft(c=>({...c,options:{...c.options,...next}}));
 const view=(next:Partial<ColumnAppearance>)=>setDraft(c=>({...c,options:{...c.options,appearance:{...c.options.appearance,...next}}}));
 const cellStyle=(next:Partial<CellStyle>)=>setDraft(c=>({...c,options:{...c.options,appearance:{...c.options.appearance,style:{...c.options.appearance?.style,...next}}}}));
 const dirty=JSON.stringify(draft)!==JSON.stringify(column??emptyColumn)||choices!==(column?.options.choices??[]).join(", ");
 const close=()=>{if(!dirty||window.confirm("적용하지 않은 열 설정을 취소할까요?"))onClose();};
 const apply=()=>{
  const name=draft.name.trim();
  if(!name){setError("열 이름을 입력하세요.");return;}
  if(!Number.isInteger(draft.width)||draft.width<60||draft.width>600){setError("열 너비는 60~600px 사이의 정수로 입력하세요.");return;}
  const list=[...new Set(choices.split(",").map(v=>v.trim()).filter(Boolean))];
  if(draft.type==="select"&&(list.length>100||list.some(v=>v.length>160))){setError("선택지는 최대 100개, 각 160자까지 입력할 수 있습니다.");return;}
  if(column&&hasValues&&draft.type!==column.type){setError("입력한 값이 있는 열은 유형을 변경할 수 없습니다.");return;}
  if(draft.type==="select"&&hasValues&&choices!==(column?.options.choices??[]).join(", ")){setError("값이 입력된 선택형 열의 선택지 변경은 새 열에서 진행하세요.");return;}
  if(draft.type==="select"&&hasValues&&draft.options.multiple!==column?.options.multiple){setError("값이 입력된 열의 복수 선택 설정은 변경할 수 없습니다.");return;}
  const next={...draft,name,options:{...draft.options,...(draft.type==="select"?{choices:list}:{})}};
  const message=onApply(next);if(message)setError(message);
 };
 return <Dialog open onOpenChange={open=>{if(!open)close();}}><DialogContent className="dt-column-dialog" showCloseButton={false}>
  <DialogTitle>{column?column.name+" · 열 설정":"새 열 추가"}</DialogTitle>
  <DialogDescription>{canConfigure?"이 열의 입력 기능과 기본 표시 방식을 설정합니다.":"학교 배부 양식의 열 구성은 담당자가 관리합니다."}</DialogDescription>
  <div className="dt-column-dialog-body">
   <fieldset disabled={!canConfigure}><label>열 이름<input value={draft.name} maxLength={160} placeholder="예: 평가방법" onChange={e=>patch({name:e.target.value})}/></label>
   <label>열 유형<select value={draft.type} disabled={!canConfigure||hasValues} onChange={e=>{const t=types.find(t=>t.id===e.target.value);if(t){patch({type:t.id,typeVersion:t.version,options:{appearance:draft.options.appearance}});setChoices("");}}}>{!types.some(t=>t.id===draft.type)&&<option value={draft.type}>{draft.type}</option>}{types.map(t=><option key={t.id} value={t.id}>{t.label}</option>)}</select></label>
   <small>{descriptions[draft.type]??"해당 유형의 편집 도구를 사용합니다."}{hasValues&&canConfigure&&" 기존 값이 있는 열의 유형은 변경할 수 없습니다."}</small>
   {draft.type==="select"&&<><label>선택지 (쉼표로 구분)<input value={choices} disabled={hasValues} onChange={e=>setChoices(e.target.value)}/></label><label className="dt-option-check"><input type="checkbox" disabled={hasValues} checked={!!draft.options.multiple} onChange={e=>option({multiple:e.target.checked})}/> 복수 선택</label></>}
   <h4>기본 표시 및 서식</h4><div className="dt-column-settings-pair"><label>열 너비 (px)<input type="number" min={60} max={600} value={Number.isFinite(draft.width)?draft.width:""} onChange={e=>patch({width:e.target.valueAsNumber})}/></label><label>글자 색상<select value={style.color??""} onChange={e=>cellStyle({color:(e.target.value||undefined) as CellStyle["color"]})}><option value="">기본</option><option value="ink">검정</option><option value="red">빨강</option><option value="blue">파랑</option><option value="green">초록</option><option value="violet">보라</option></select></label></div>
   <div className="dt-column-settings-pair"><label>가로 정렬<select value={style.h??""} onChange={e=>cellStyle({h:(e.target.value||undefined) as CellStyle["h"]})}><option value="">자동</option><option value="left">왼쪽</option><option value="center">가운데</option><option value="right">오른쪽</option></select></label><label>세로 정렬<select value={style.v??""} onChange={e=>cellStyle({v:(e.target.value||undefined) as CellStyle["v"]})}><option value="">자동</option><option value="top">위</option><option value="middle">가운데</option><option value="bottom">아래</option></select></label></div>
   <label>상위 헤더<input maxLength={80} value={appearance.group??""} onChange={e=>view({group:e.target.value})} placeholder="예: 수업-평가 계획"/></label>
   <div className="dt-column-settings-pair">
   <label className="dt-option-check"><input type="checkbox" checked={!!style.bold} onChange={e=>cellStyle({bold:e.target.checked})}/> 글자 굵게</label>
   <label className="dt-option-check"><input type="checkbox" checked={!!style.bullet} onChange={e=>cellStyle({bullet:e.target.checked})}/> 글머리 기호</label>
   <label className="dt-option-check"><input type="checkbox" checked={appearance.wrap!==false} onChange={e=>view({wrap:e.target.checked})}/> 자동 줄바꿈</label>
   <label className="dt-option-check"><input type="checkbox" checked={appearance.merge!==false} onChange={e=>view({merge:e.target.checked})}/> 병합 허용</label>
   <label className="dt-option-check"><input type="checkbox" checked={appearance.print!==false} disabled={!canPrintOff&&appearance.print!==false} onChange={e=>view({print:e.target.checked})}/> 출력 포함</label>
   <label className="dt-option-check"><input type="checkbox" checked={!!draft.options.required} onChange={e=>option({required:e.target.checked})}/> 필수 작성</label></div>
   </fieldset>
   {column&&canEdit&&<div className="dt-column-operation"><h4>현재 열의 셀 병합</h4><small>동일한 값이 이어지는 셀만 묶습니다. 원본 주차 행은 유지됩니다.</small><div><Button type="button" size="sm" variant="outline" disabled={!canMerge||dirty} onClick={onMerge}>같은 값 자동 병합</Button><Button type="button" size="sm" variant="outline" disabled={dirty} onClick={onUnmerge}>이 열 병합 해제</Button></div></div>}
   {column&&canConfigure&&<div className="dt-column-operation"><h4>열 관리</h4><div><Button type="button" size="sm" variant="outline" disabled={!moveLeft||dirty} onClick={()=>onMove?.(-1)}>왼쪽으로</Button><Button type="button" size="sm" variant="outline" disabled={!moveRight||dirty} onClick={()=>onMove?.(1)}>오른쪽으로</Button><Button type="button" size="sm" variant="outline" disabled={!canArchive||dirty} onClick={()=>{if(window.confirm("이 열을 보관할까요? 입력값은 보존됩니다."))onArchive?.();}}>열 보관</Button></div></div>}
   {error&&<p role="alert">{error}</p>}
  </div>
  <div className="dt-column-dialog-actions"><Button type="button" variant="outline" onClick={close}>{canConfigure?"취소":"닫기"}</Button>{canConfigure&&<Button type="button" disabled={!!column&&!dirty} onClick={apply}>적용</Button>}</div>
 </DialogContent></Dialog>;
}
