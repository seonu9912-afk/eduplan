"use client";
import {useId, useLayoutEffect, useRef, useState, type ReactNode, type KeyboardEvent} from "react";
import {createPortal} from "react-dom";
import {CalendarDays, Check, ChevronDown} from "lucide-react";
import {choiceValues, exactChoice, matchesChoice, parseChoices, selectedValue, sheetChoices} from "@/lib/sheet-input";
import {cellText, isRange, isReference, type CellValue, type ColumnType, type ReferenceOption, type TableColumn} from "@/lib/dynamic-table";
import {convert, type ClipboardOptions} from "@/lib/dynamic-table-clipboard";

type Props = {
  column: TableColumn;
  type: ColumnType;
  value: CellValue;
  references: readonly ReferenceOption[];
  colors: ReadonlyMap<string,string>;
};
export function SheetValues({value, references, colors}: Props) {
  const ids = choiceValues(value);
  const note = isReference(value) && value.note;
  return <span className="dt-display-value dt-pills">
    {ids.map(id => <span className="dt-pill" data-tint={colors.get(id)} key={id}>
      {references.find(item => item.id === id)?.label ?? id}
    </span>)}
    {note && <span className="dt-choice-note">{note}</span>}
  </span>;
}

export function PickerTrigger({date, label, open}: {date:boolean; label:string; open:()=>void}) {
  return <button type="button" className="dt-picker-trigger" tabIndex={-1}
    aria-label={label + (date ? " 달력 열기" : " 목록 열기")}
    onClick={e=>{e.stopPropagation();open();}}>
    {date ? <CalendarDays size={14}/> : <ChevronDown size={15}/>}
  </button>;
}

type Finish = "Enter" | "Tab" | "Escape" | "blur" | "pick";
type EditorProps = Props & {
  initial?: string;
  month?: number;
  options: ClipboardOptions;
  change:(value:CellValue)=>void;
  finish:(reason:Finish, reverse?:boolean)=>void;
  report:(message:string)=>void;
  tint:(id:string,color:string)=>void;
  children?: ReactNode;
};

export function SheetPicker({column, type, value, initial, references, options, month, change, finish, report, colors, tint, children}: EditorProps) {
  const uid = useId();
  const input = useRef<HTMLTextAreaElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const done = useRef(false);
  const composing = useRef(false);
  const date = type.editor === "range" || type.editor === "date";
  const reference = isReference(value);
  const multiple = reference || !!column.options.multiple;
  const ids = choiceValues(value);
  const original = date ? cellText(column,value) : reference ? value.note : typeof value==="string" ? value : "";
  const [query,setQuery] = useState(initial ?? original);
  const [dirty,setDirty] = useState(initial !== undefined);
  const [index,setIndex] = useState(-1);
  const [problem,setProblem] = useState("");
  const choices = sheetChoices(column,references);
  const missing = ids.filter(id => !choices.some(o=>o.id===id)).map(id=>({id,label:id}));
  const all = [...missing,...choices];
  const text = dirty ? query.trim() : "";
  const matches = all.filter(o=>matchesChoice(o,text));
  const exact = exactChoice(all,text);
  const suggested=reference&&text&&matches.length===1?matches[0]:undefined;
  const current = matches[index] ?? exact ?? suggested;
  const [range,setRange] = useState(isRange(value) ? value : {start:original,end:""});

  useLayoutEffect(()=>{
    const field=input.current, box=panel.current, cell=field?.closest("td");
    if(!field || !box || !cell)return;
    function place(){
      const r=cell!.getBoundingClientRect();
      const bounds=cell!.closest(".dt-scroll")?.getBoundingClientRect();
      box!.style.visibility=bounds&&(r.right<=bounds.left||r.left>=bounds.right||r.bottom<=bounds.top||r.top>=bounds.bottom)?"hidden":"visible";
      const viewport=window.visualViewport;
      const width=viewport?.width ?? innerWidth, height=viewport?.height ?? innerHeight;
      const offset=viewport?.offsetTop ?? 0;
      const roomBelow=height+offset-r.bottom-12, roomAbove=r.top-offset-12;
      const above=roomBelow<215 && roomAbove>roomBelow;
      const w=Math.min(width-16,Math.max(r.width,date?205:reference?390:236));
      Object.assign(box!.style,{width:w+"px",left:Math.max(8,Math.min(r.left,width-w-8))+"px",
        maxHeight:Math.min(332,Math.max(80,above?roomAbove:roomBelow))+"px",
        top:above?"auto":r.bottom+3+"px", bottom:above?innerHeight-r.top+3+"px":"auto"});
    }
    place();
    const observer=new ResizeObserver(place);
    observer.observe(cell);
    window.addEventListener("scroll",place,true);
    window.addEventListener("resize",place);
    window.visualViewport?.addEventListener("resize",place);
    if(initial===undefined)field.select();
    return ()=>{
      observer.disconnect();
      window.removeEventListener("scroll",place,true);
      window.removeEventListener("resize",place);
      window.visualViewport?.removeEventListener("resize",place);
    };
  },[date,reference,initial]);

  useLayoutEffect(()=>{
    if(index>=0)document.getElementById(uid+"-"+index)?.scrollIntoView({block:"nearest"});
  },[index,uid]);

  function close(reason:Finish, reverse=false){
    done.current=true;
    finish(reason,reverse);
  }
  function write(next:CellValue) {
    if (!type.valid(next,column.options) || isReference(next) && next.ids.length>50 ||
        Array.isArray(next) && (next.length>100 || next.some(item=>item.length>300))) {
      throw Error(reference ? "성취기준은 50개까지 선택할 수 있어요." : "목록에서 유효한 항목을 선택하세요.");
    }
    change(next);
  }
  function commit(reason:Finish, reverse=false) {
    if(done.current)return;
    try {
      const typedValue=dirty&&text&&(reference||column.options.allowCustom)&&(!matches.length||exact);
      const chosen=reason==="blur"?exact:current;
      if(!date&&type.editor!=="text"&&((reason==="blur"&&!typedValue)||(!text&&index<0))){
        close(reason,reverse);return;
      }
      if(reason!=="Escape" && (dirty || index>=0)){
        if(date){
          const next=convert(query,column,type,month,options);
          if(!type.valid(next,column.options))throw Error("실제 날짜와 시작일·종료일 순서를 확인하세요.");
          write(next);
        }
        else if(chosen){
          const next=multiple?[...new Set([...ids,chosen.id])]:[chosen.id];
          write(selectedValue(column,value,next));
        }else if(reference){
          const parsed=convert(query,column,type,month,options);
          if(isReference(parsed))write({ids:[...new Set([...ids,...parsed.ids])],note:parsed.note||(!text?"":value.note)});
        }else if(type.editor==="text")write(query);
        else{
          const added=parseChoices(query,column);
          write(multiple && text ? [...new Set([...ids,...added])] : added);
        }
      }
      close(reason,reverse);
    } catch(err) {
      const message=err instanceof Error?err.message:"입력값을 확인하세요.";
      if(reason==="blur"){report(column.name+" · "+message);close("blur");}
      else setProblem(message);
    }
  }
  function reset(){
    setQuery("");setIndex(-1);setDirty(false);setProblem("");
    input.current?.focus({preventScroll:true});
  }
  function toggle(id:string){
    const next=multiple ? ids.includes(id)?ids.filter(item=>item!==id):[...ids,id] : [id];
    try{
      write(selectedValue(column,value,next));
      if(!multiple)close("pick");else reset();
    }catch(err){setProblem((err as Error).message);}
  }
  function keydown(e:KeyboardEvent<HTMLTextAreaElement>){
    if(e.nativeEvent.isComposing||composing.current||e.keyCode===229)return;
    if(e.altKey&&e.key==="Enter"&&!date){
      e.preventDefault();e.stopPropagation();
      const el=e.currentTarget;
      const start=el.selectionStart??query.length,end=el.selectionEnd??query.length;
      const next=query.slice(0,start)+"\n"+query.slice(end);
      setQuery(next);setDirty(true);setProblem("");
      requestAnimationFrame(()=>{el.setSelectionRange(start+1,start+1);});
      return;
    }
    if(e.key==="Escape"||e.key==="Tab"||e.key==="Enter"&&!e.altKey&&!e.ctrlKey&&!e.metaKey){
      e.preventDefault();e.stopPropagation();commit(e.key as Finish,e.shiftKey);
    }else if(!date && (e.key==="ArrowDown"||e.key==="ArrowUp")){
      e.preventDefault();
      if(matches.length)setIndex(i=>i<0?(e.key==="ArrowUp"?matches.length-1:0):(i+(e.key==="ArrowDown"?1:-1)+matches.length)%matches.length);
    }else if(!date&&multiple&&e.key===" "&&index>=0&&current){
      e.preventDefault();toggle(current.id);
    }
  }
  const listId=uid+"-items";
  return <div className="dt-picker" onBlur={e=>{
    const target=e.relatedTarget;
    if(target instanceof Node && (e.currentTarget.contains(target)||panel.current?.contains(target)))return;
    if(target instanceof Element && target.closest("[data-dt-sidepanel],[role=dialog],[role=alertdialog]"))return;
    if(!done.current)commit("blur");
  }}>
    <textarea ref={input} data-dt-primary rows={1} aria-label={column.name+(reference?" 설명":" 입력")}
      aria-controls={date?undefined:listId} aria-autocomplete={date?undefined:"list"}
      aria-activedescendant={index>=0?uid+"-"+index:undefined} aria-invalid={!!problem}
      value={query} maxLength={type.editor==="text"?60:15000} placeholder={date?"월/일":reference?"코드 또는 내용 입력":"입력 또는 선택"}
      onCompositionStart={()=>{composing.current=true;}}
      onCompositionEnd={()=>{composing.current=false;}}
      onKeyDown={keydown} onChange={e=>{
        const raw=e.target.value;
        setQuery(raw);setDirty(true);setIndex(-1);setProblem("");
        if(date){
          try{
            const parsed=convert(raw,column,type,month,options);
            if(!type.valid(parsed,column.options))throw Error();
            setRange(isRange(parsed)?{start:parsed.start,end:parsed.end===parsed.start?"":parsed.end}:{start:String(parsed??""),end:""});
          }catch{setRange({start:"",end:""});}
        }
      }}/>
    {createPortal(<div ref={panel} className="dt-flyout" data-dt-flyout="" onPointerDown={e=>{
      if(e.target instanceof Element && !e.target.closest("input,select,button,[data-dt-sidepanel]"))e.preventDefault();
    }} onKeyDown={e=>{
      if(e.key==="Escape"&&!e.defaultPrevented){e.preventDefault();e.stopPropagation();commit("Escape");}
    }}>
      {date ? <div className="dt-date-fields">
        {(type.editor==="range"?["start","end"] as const:["start"] as const).map(key=>
          <label key={key}>{key==="end"?"종료일":type.editor==="range"?"시작일":"날짜"}
            <input type="date" aria-label={column.name+(key==="start"?" 시작일":" 종료일")} value={range[key]}
              onKeyDown={e=>{if(e.key==="Enter"){e.preventDefault();commit("Enter");}}}
              onChange={e=>{
                const next={...range,[key]:e.target.value};
                setRange(next);setProblem("");setDirty(true);
                setQuery([next.start,next.end].filter(Boolean).join(" ~ "));
              }}/>
          </label>)}
        {range.start&&range.end&&range.start.slice(0,4)!==range.end.slice(0,4)&&<small>종료일은 {range.end.slice(0,4)}년입니다.</small>}
      </div> : <>
        <div role="listbox" id={listId} aria-label={column.name+" 목록"} aria-multiselectable={multiple}>
          {matches.map((item,i)=><div key={item.id} id={uid+"-"+i} role="option"
            aria-selected={ids.includes(item.id)} data-active={current?.id===item.id||undefined}
            onClick={()=>toggle(item.id)}>
            <Check size={15} aria-hidden="true"/>
            <span data-tint={colors.get(item.id)}>{item.label}</span>
          </div>)}
          {!matches.length && <small>{reference || column.options.allowCustom || type.editor==="text" ? "일치하는 항목 없음 · Enter로 직접 입력" : "일치하는 항목 없음"}</small>}
        </div>
        {reference&&dirty&&text&&<button type="button" onClick={()=>{
          try{write({...value,note:query});close("pick");}catch(err){setProblem((err as Error).message);}
        }}>글자로만 입력</button>}
        {ids.length>0 && <details className="dt-choice-colors"><summary>항목 색상 · 현재 보기</summary>
          {ids.map(id=><label key={id}><span>{all.find(o=>o.id===id)?.label??id}</span>
            <select value={colors.get(id)??""} onChange={e=>tint(id,e.target.value)}>
              <option value="">회색</option><option value="blue">파랑</option><option value="green">초록</option>
              <option value="gold">노랑</option><option value="red">빨강</option><option value="violet">보라</option>
            </select>
          </label>)}
        </details>}
        {children}
      </>}
      {problem && <small role="alert">{problem}</small>}
    </div>,document.body)}
  </div>;
}
