"use client";
import {useState,type ReactNode} from "react";
import {addColumn,addRow,archiveColumn,archiveRow,restoreColumn,restoreRow,changeColumnType,moveItem,updateColumn,writeCell,cellText,tableIssues,defaultColumnRegistry,isReference,isRange,type CellValue,type ColumnType,type DynamicTable,type ReferenceOption,type TableColumn,type TableRow} from "@/lib/dynamic-table";
import "./dynamic-table.css";

type CellProps={column:TableColumn;row:TableRow;value:CellValue;change:(v:CellValue)=>void;references:readonly ReferenceOption[];type:ColumnType};
function Cell({column:c,value,change,references,type}:CellProps){
  const label=c.name;
  if(type.editor==="reference"){
    const v=isReference(value)?value:{ids:[],note:""};
    return <div className="dt-reference"><select multiple aria-label={label+" 선택"} value={v.ids} disabled={!references.length} onChange={e=>change({...v,ids:Array.from(e.currentTarget.selectedOptions,o=>o.value)})}>
      {v.ids.filter(id=>!references.some(r=>r.id===id)).map(id=><option key={id} value={id}>{id} (원본 확인)</option>)}
      {references.map(r=><option key={r.id} value={r.id}>{r.label}</option>)}</select>
      {!references.length&&<small>연결 데이터 없음</small>}
      <textarea aria-label={label+" 설명"} placeholder="추가 설명" value={v.note} onChange={e=>change({...v,note:e.target.value})}/>
    </div>;
  }
  if(type.editor==="range"){
    const v=isRange(value)?value:{start:"",end:""};
    return <div className="dt-range"><input aria-label={label+" 시작일"} type="date" value={v.start} onChange={e=>change({...v,start:e.target.value})}/><input aria-label={label+" 종료일"} type="date" value={v.end} onChange={e=>change({...v,end:e.target.value})}/></div>;
  }
  if(type.editor==="checkbox")return <input aria-label={label} type="checkbox" checked={value===true} onChange={e=>change(e.target.checked)}/>;
  if(type.editor==="select"){
    const values=Array.isArray(value)?value:[];
    const opts=[...new Set([...(c.options.choices??[]),...values])];
    return <select aria-label={label} multiple={!!c.options.multiple} value={c.options.multiple?values:values[0]??""} onChange={e=>change(c.options.multiple?Array.from(e.currentTarget.selectedOptions,o=>o.value):e.target.value?[e.target.value]:[])}>
      {!c.options.multiple&&<option value="">선택</option>}{opts.map(o=><option key={o}>{o}</option>)}
    </select>;
  }
  if(type.editor==="number")return <input aria-label={label} type="number" value={typeof value==="number"?value:""} min={c.type==="month"||c.type==="week"?1:c.type==="hours"?0:undefined} max={c.type==="month"?12:c.type==="week"?53:undefined} step={c.type==="hours"?"any":1} onChange={e=>change(e.target.value===""?null:e.target.valueAsNumber)}/>;
  if(type.editor==="date")return <input aria-label={label} type="date" value={typeof value==="string"?value:""} onChange={e=>change(e.target.value)}/>;
  return <textarea aria-label={label} rows={2} value={typeof value==="string"?value:""} onChange={e=>change(e.target.value)}/>;
}
export function DynamicTableEditor({table,onChange,mode="design",registry=defaultColumnRegistry,references={},renderCell,allowRows=false,rowAnchorPrefix}:{table:DynamicTable;onChange:(table:DynamicTable)=>void;mode?:"design"|"write"|"read";registry?:ReadonlyMap<string,ColumnType>;references?:Record<string,readonly ReferenceOption[]>;renderCell?:(props:CellProps)=>ReactNode;allowRows?:boolean;rowAnchorPrefix?:string}){
  const [open,setOpen]=useState<string|null>(null),[error,setError]=useState("");
  const types=[...registry.values()];
  const edit=(fn:()=>DynamicTable)=>{try{onChange(fn());setError("");}catch(e){setError(e instanceof Error?e.message:"표 수정 실패");}};
  const editable=mode!=="read", design=mode==="design";
  const issues=tableIssues(table,registry);const rowEdit=editable&&(design||allowRows);
  return <div className="dt-editor">
    {(design||rowEdit)&&<div className="dt-toolbar">
      {design&&<button type="button" onClick={()=>edit(()=>addColumn(table,{id:crypto.randomUUID(),name:"새 항목",type:"text",typeVersion:registry.get("text")?.version??1,width:160,options:{}}))}>＋ 열 추가</button>}
      <button type="button" onClick={()=>edit(()=>addRow(table,crypto.randomUUID()))}>＋ 행 추가</button>
      <small>{table.columns.length}개 열 · {table.rows.length}개 행</small>
    </div>}
    <div className="dt-scroll"><table className="dt-grid"><thead><tr>
      {rowEdit&&<th scope="col" className="dt-rowtools">행</th>}
      {table.columns.map((c,i)=><th key={c.id} scope="col" style={{minWidth:c.width,width:c.width}}>
        <div className="dt-heading">{design?<button type="button" aria-expanded={open===c.id} onClick={()=>setOpen(open===c.id?null:c.id)}>{c.name||"이름 없음"} <span aria-hidden="true">⌄</span></button>:c.name}{design&&<small>{registry.get(c.type)?.label??"미지원 유형"}</small>}</div>
        {design&&open===c.id&&<div className="dt-settings">
          <label>열 이름<input value={c.name} maxLength={160} onChange={e=>edit(()=>updateColumn(table,c.id,{name:e.target.value}))}/></label>
          <label>열 유형<select value={c.type} onChange={e=>{const t=registry.get(e.target.value);if(t)edit(()=>changeColumnType(table,c.id,t));}}>{!registry.has(c.type)&&<option value={c.type}>{c.type} (미지원)</option>}{types.map(t=><option key={t.id} value={t.id}>{t.label}</option>)}</select></label>
          <label>너비<input type="number" min={60} max={600} value={c.width} onChange={e=>edit(()=>updateColumn(table,c.id,{width:Math.max(60,Math.min(600,Number(e.target.value)))}))}/></label>
          <label><input type="checkbox" checked={!!c.options.required} onChange={e=>edit(()=>updateColumn(table,c.id,{options:{...c.options,required:e.target.checked}}))}/> 필수 작성</label>
          {c.type==="select"&&<><label>선택지 (쉼표로 구분)<input defaultValue={(c.options.choices??[]).join(", ")} onBlur={e=>edit(()=>updateColumn(table,c.id,{options:{...c.options,choices:[...new Set(e.target.value.split(",").map(v=>v.trim()).filter(Boolean))]}}))}/></label><label><input type="checkbox" checked={!!c.options.multiple} onChange={e=>edit(()=>updateColumn(table,c.id,{options:{...c.options,multiple:e.target.checked}}))}/> 복수 선택</label></>}
          <div className="dt-toolbar"><button type="button" disabled={i===0} onClick={()=>edit(()=>({...table,columns:moveItem(table.columns,i,i-1)}))}>←</button><button type="button" disabled={i===table.columns.length-1} onClick={()=>edit(()=>({...table,columns:moveItem(table.columns,i,i+1)}))}>→</button><button type="button" onClick={()=>{edit(()=>archiveColumn(table,c.id));setOpen(null);}}>열 보관</button></div>
        </div>}
      </th>)}
      {!table.columns.length&&!design&&<th>열 없음</th>}
    </tr></thead><tbody>
      {table.rows.map((r,i)=><tr key={r.id} id={rowAnchorPrefix?rowAnchorPrefix+r.id:undefined} tabIndex={rowAnchorPrefix?-1:undefined}>
        {rowEdit&&<th scope="row" className="dt-rowtools"><span>{i+1}</span><button type="button" aria-label={i+1+"행 위로"} disabled={i===0} onClick={()=>edit(()=>({...table,rows:moveItem(table.rows,i,i-1)}))}>↑</button><button type="button" aria-label={i+1+"행 아래로"} disabled={i===table.rows.length-1} onClick={()=>edit(()=>({...table,rows:moveItem(table.rows,i,i+1)}))}>↓</button><button type="button" aria-label={i+1+"행 보관"} onClick={()=>edit(()=>archiveRow(table,r.id))}>×</button></th>}
        {table.columns.map(c=>{const type=registry.get(c.type),refs=references[c.type]??[],v=r.cells[c.id];const props=type?{column:c,row:r,value:v??type.empty(),change:(next:CellValue)=>edit(()=>writeCell(table,r.id,c.id,next,registry)),references:refs,type}:null;return <td key={c.id}>{editable&&props&&type?.version===c.typeVersion?(renderCell?.(props)??<Cell {...props}/>):cellText(c,v,refs,registry)}</td>;})}
      </tr>)}
      {!table.rows.length&&<tr><td colSpan={Math.max(1,table.columns.length+(rowEdit?1:0))}>행을 추가하세요.</td></tr>}
    </tbody></table></div>
    {(design||rowEdit)&&(table.retiredColumns.length>0||table.retiredRows.length>0)&&<details><summary>보관함 · 열 {table.retiredColumns.length}개 / 행 {table.retiredRows.length}개</summary><div className="dt-toolbar">{design&&table.retiredColumns.map(c=><button key={c.id} type="button" onClick={()=>edit(()=>restoreColumn(table,c.id))}>{c.name} 복원</button>)}{table.retiredRows.map(r=><button key={r.id} type="button" onClick={()=>edit(()=>restoreRow(table,r.id))}>행 {r.id.slice(0,6)} 복원</button>)}</div></details>}
    {error&&<p role="alert">{error}</p>}
    {!!issues.length&&<p className="muted-small" role="status">입력 확인 {issues.length}건</p>}
  </div>;
}
