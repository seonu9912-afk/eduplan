'use client';
import {unplacedAllocations} from '../lib/timetable-replanning.js';
import {manualPlacement,comparePlacements} from '../lib/weekly-review.js';
import LessonParticipants from './LessonParticipants';
import TimetableResourceConditions from './TimetableResourceConditions';
import {lessonHours, lessonParticipants} from '../lib/lesson-domain.js';
import {useEffect,useMemo,useState} from 'react';
import {Drawer} from '../../../src/components/ui/drawer';
import {Button} from '../../../src/components/ui/button';
import {confirmDialog} from '../../../src/components/ui/feedback-dialog';
import {ReaderViewSegment} from '../../../src/components/features/reader-controls';
import {TeacherWorkspace} from '../../../src/components/ui/teacher-workspace';
import {ArrowLeft,ArrowRight,CalendarClock,Check,CheckCircle2,ChevronDown,ClipboardList,Clock3,Copy,Download,Info,LayoutGrid,LockKeyhole,Plus,RotateCcw,Settings2,ShieldAlert,Shuffle,Trash2,Users, X} from 'lucide-react';
import {lessonsToTsv,parseLessonTsv,mergeLessonRows} from '../lib/lesson-table.js';
import AllocationTransfer from './AllocationTransfer';
import {AllocationSheet,ActivityBuilder,JointBuilder} from './AllocationSheet';
import TeacherHoursGrid from './TeacherHoursGrid.jsx';
import {BellAutoSetup,BellChangeCalculator} from './BellScheduleTools.jsx';
import {workloadPolicy,teacherQuality,teacherWorkloadReport} from '../lib/teacher-workload.js';
import {DEFAULT_BELL,DEFAULT_DAY_PERIODS,EMPTY_TIMETABLE_CONFIG,WDAYS,WDAY_NAMES,checkScheduledSlots,extractDemands,solveTimetable,timetableConfig,validateTimetableInput,dayPeriodRange,isOperatingPeriod} from '../lib/timetable-solver';

const genId=()=>`lesson-${Math.random().toString(36).slice(2,10)}`;
const tabNames=[['assign','수업 배정',ClipboardList],['rules','편성 조건',ShieldAlert],['bell','일과표',Clock3],['variation','일과 변동 계산',CalendarClock],['solve','자동 생성',Shuffle]];
const weekdays=WDAYS.map(day=>({day,label:`${WDAY_NAMES[day]}요일`}));
const labelFor=(arr,id)=>arr.find(x=>x.id===id)?.label||id||'미지정';
const csv=rows=>'\ufeff'+rows.map(r=>r.map(x=>{const raw=String(x??'');const safe=/^\s*[=+@-]/.test(raw)?`'${raw}`:raw;return `"${safe.replaceAll('"','""')}"`;}).join(',')).join('\r\n');
function exportCsv(filename,rows){const url=URL.createObjectURL(new Blob([csv(rows)],{type:'text/csv;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download=filename;a.click();setTimeout(()=>URL.revokeObjectURL(url),500);}
const newLesson=(plan)=>({id:genId(),scope:'class',scopeId:plan.classes?.[0]?.id||'',subjectId:plan.subjects?.[0]?.id||'',teacherId:'',room:'',hours:3,block:1,syncKey:'',fixedDay:0,fixedPeriod:0});
const labelClass=(plan,x)=>x.scope==='group'?`활동반 · ${labelFor(plan.groups||[],x.scopeId)}`:labelFor(plan.classes||[],x.scopeId);
function Report({result}){return <div className={`tt-result ${result.ok?'success':'error'}`} role="status"><div className="tt-report-title">{result.ok?<><CheckCircle2 size={18}/> 필수조건을 만족하는 편성안을 만들었어요.</>:<><ShieldAlert size={18}/> 자동편성 조건을 확인해 주세요.</>}</div>{result.errors?.map((message,i)=><p key={i}>{message}</p>)}{result.ok&&<p>{result.stats.taskCount}개 수업 묶음 · {result.stats.placedHours}개 수업 칸 · {result.stats?.modelStatus?`최적화 ${result.stats.modelStatus} · `:result.stats?.nodes!==undefined?`탐색 ${Number(result.stats.nodes).toLocaleString()}회 · `:""}{result.stats?.durationMs??0}ms</p>}{result.warnings?.length>0&&<details><summary>확인할 사항 {result.warnings.length}건</summary><ul>{result.warnings.slice(0,35).map((m,i)=><li key={i}>{m}</li>)}</ul></details>}</div>}
export default function TimetableStudio({canWrite=true,unified=false,plan,space,editPlan,notify,onOpenManual,onEditSlot,settingsResources=null,composeFocus=null,year,onDirtyChange,controlledSection=undefined,onSectionChange=undefined}) {
  const editable=canWrite&&plan.status!=='confirmed';
  const cfg=useMemo(()=>({...timetableConfig(plan),gradePeriods:space.gradePeriods??plan.timetableConfig?.gradePeriods}),[plan.timetableConfig,space.gradePeriods]);
  const [localTab,setLocalTab]=useState('assign');
  const [bellCalculatorOpen,setBellCalculatorOpen]=useState(false);
  const tab=controlledSection??localTab;
  const setTab=next=>{if(onSectionChange)onSectionChange(next);else setLocalTab(next);};
  const structured=controlledSection!==undefined;
  const [draft,setDraft]=useState(null);
  const [replan,setReplan]=useState('all');
  const [variant,setVariant]=useState(0);
  const [autoOpen,setAutoOpen]=useState(false);
  const [previewSource,setPreviewSource]=useState("current");
  const [preview,setPreview]=useState(null);
  const [view,setView]=useState('class');
  const [moving,setMoving]=useState(false),[moveId,setMoveId]=useState('');
  const [planName,setPlanName]=useState(''),[savedId,setSavedId]=useState('');
  const [viewId,setViewId]=useState('');
  useEffect(()=>{if(composeFocus){setView(composeFocus.kind);setViewId(composeFocus.id);setPreviewSource('current');}},[composeFocus]);
  const [teacher,setTeacher]=useState('');
  const [roomInput,setRoomInput]=useState('');
  const [showDetails,setShowDetails]=useState(false);
  const [weekScope,setWeekScope]=useState('');
  const [busy,setBusy]=useState(false);
  const [filterTeacher,setFilterTeacher]=useState('');
  const [groupLabel,setGroupLabel]=useState('');
  const [groupClassIds,setGroupClassIds]=useState([]);
  const [assignView,setAssignView]=useState('matrix');
  const [matrixDirty,setMatrixDirty]=useState(false);
  const [advancedOpen,setAdvancedOpen]=useState(false);
  const [assignTarget,setAssignTarget]=useState('');
  const [quick,setQuick]=useState({scopeValue:'',subjectId:'',hours:3,block:1,room:''});
  const [bulkOpen,setBulkOpen]=useState(false);
  const [bulkText,setBulkText]=useState('');
  const [bulkMode,setBulkMode]=useState('update');
  useEffect(()=>{onDirtyChange?.(!!bulkText.trim()||matrixDirty);return ()=>onDirtyChange?.(false);},[bulkText,matrixDirty,onDirtyChange]);

  const conditionTeacherId=(plan.teachers||[]).some(x=>x.id===teacher)?teacher:plan.teachers?.[0]?.id||"";
  const unavailable=new Set((cfg.unavailable||[]).map(x=>`${x.teacherId}|${x.weekday}|${x.period}`));
  const showingPreview=tab!=="review"&&tab!=="audit"&&preview?.ok&&(!structured||previewSource==="preview");
  const currentSlots=showingPreview?preview.slots:plan.weekly||[];
  const unplaced=useMemo(()=>unplacedAllocations(cfg.lessons??[],currentSlots),[cfg.lessons,currentSlots]);
  const scopeOptions=[...(plan.classes||[]).map(c=>({value:`class:${c.id}`,label:c.label})),...(plan.groups||[]).map(g=>({value:`group:${g.id}`,label:`활동반 · ${g.label}`}))];
  const selectedRooms=plan.rooms||[];
  const selectorItems=view==='class'?(plan.classes||[]):view==='group'?(plan.groups||[]):view==='teacher'?(plan.teachers||[]):selectedRooms.map(id=>({id,label:plan.roomLabels?.[id]||id}));
  const activeId=selectorItems.some(x=>x.id===viewId)?viewId:selectorItems[0]?.id||'';
  const selectedTeacherId=(plan.teachers||[]).some(t=>t.id===assignTarget)?assignTarget:(plan.teachers||[])[0]?.id||'';
  const selectedTeacher=(plan.teachers||[]).find(t=>t.id===selectedTeacherId);
  const filteredAssignments=(cfg.lessons||[]).filter(d=>assignView==='teacher'?lessonParticipants(d).some(p=>p.teacherId===selectedTeacherId):assignView==='class'?(!assignTarget||d.scopeId===assignTarget):true);
  const shownAssignments=assignView==='teacher'?[...filteredAssignments].sort((a,b)=>labelClass(plan,a).localeCompare(labelClass(plan,b),'ko',{numeric:true})):filteredAssignments;
  const teacherChoices=(plan.teachers||[]).map(t=>({...t,subject:(space.staffMembers||[]).find(x=>x.id===t.id)?.subject||''}));
  const chooseAssignmentTeacher=id=>{setAssignTarget(id);setQuick(q=>({...q,subjectId:''}));};
  const defaultSubject=(()=>{const subject=(space.staffMembers||[]).find(t=>t.id===selectedTeacherId)?.subject||'';return (plan.subjects||[]).find(s=>s.label===subject)?.id||(plan.subjects||[]).find(s=>subject.includes(s.label))?.id||(plan.subjects||[])[0]?.id||'';})();
  const quickScopeValue=scopeOptions.some(x=>x.value===quick.scopeValue)?quick.scopeValue:scopeOptions[0]?.value||'';
  const quickSubjectId=(plan.subjects||[]).some(x=>x.id===quick.subjectId)?quick.subjectId:defaultSubject;
  const addQuickLesson=()=>{
    if(!editable)return;
    if(!selectedTeacherId)return notify('먼저 교사를 선택하거나 교원 목록을 불러와 주세요.');
    if(!quickScopeValue||!quickSubjectId)return notify('학급과 과목을 먼저 설정해 주세요.');
    const hours=Number(quick.hours),block=Number(quick.block)||1;
    if(!Number.isInteger(hours)||hours<1||hours>30)return notify('주당 시수는 1~30시간의 정수로 입력하세요.');
    const [scope,scopeId]=quickScopeValue.split(':');
    saveLessons([...(cfg.lessons||[]),{...newLesson(plan),scope,scopeId,teacherId:selectedTeacherId,subjectId:quickSubjectId,hours,block,room:quick.room}]);
    const index=scopeOptions.findIndex(x=>x.value===quickScopeValue);
    setQuick(q=>({...q,scopeValue:scopeOptions[(index+1)%scopeOptions.length]?.value||quickScopeValue}));
    notify(`${selectedTeacher?.label||'선택 교사'} · ${labelFor(scopeOptions.map(x=>({id:x.value,label:x.label})),quickScopeValue)} ${hours}시간 배정했습니다.`);
  };
  const clipboardPreview=useMemo(()=>bulkOpen&&bulkText.trim()?parseLessonTsv(bulkText,plan,cfg.lessons||[]):null,[bulkOpen,bulkText,plan,cfg.lessons]);
  const copyAssignments=async()=>{try{await navigator.clipboard.writeText(lessonsToTsv(plan,cfg.lessons||[]));notify('전체 수업 배정표를 복사했습니다. 스프레드시트에 붙여넣을 수 있어요.');}catch{notify('클립보드 접근이 차단되었습니다. 표 내보내기로 파일을 저장해 주세요.');}};
  const applyBulk=async()=>{if(!editable)return;if(!clipboardPreview?.rows.length||clipboardPreview.errors.length)return notify('표 오류를 먼저 수정해 주세요.');const next=mergeLessonRows(cfg.lessons||[],clipboardPreview.rows,bulkMode);if(!(await confirmDialog({title:`수업 배정표 ${clipboardPreview.rows.length}행을 반영할까요?`,description:`${bulkMode==='replace'?'기존 배정 전체를 교체':'ID 기준으로 추가·수정'}합니다. 현재 기본 시간표는 그대로 유지됩니다.`,confirmLabel:'반영',tone:bulkMode==='replace'?'destructive':'default'})))return;saveLessons(next);setBulkText('');setBulkOpen(false);notify(`수업 배정표 ${clipboardPreview.rows.length}행을 반영했습니다. 자동편성 전에 조건을 검토해 주세요.`);};
  const byTeacher=useMemo(()=>Object.fromEntries(lessonHours(plan,cfg.lessons||[]).teacherCredit),[plan,cfg.lessons]);
  const serverLimitErrors=useMemo(()=>{
    const errors=[];
    if((plan.classes||[]).length>=9){
      if((plan.classes||[]).length>28)errors.push(`서버 자동편성은 최대 28학급까지 지원합니다 (현재 ${(plan.classes||[]).length}학급).`);
      if((plan.teachers||[]).length>90)errors.push(`서버 자동편성은 최대 90명의 교사까지 지원합니다 (현재 ${(plan.teachers||[]).length}명).`);
      if((plan.subjects||[]).length>90)errors.push(`서버 자동편성은 최대 90개 교과까지 지원합니다 (현재 ${(plan.subjects||[]).length}개).`);
      if((cfg.lessons||[]).length>800)errors.push(`서버 자동편성은 최대 800건의 수업 배당까지 지원합니다 (현재 ${(cfg.lessons||[]).length}건).`);
    }
    return errors;
  },[plan.classes,plan.teachers,plan.subjects,cfg.lessons]);
  const inputValidation=useMemo(()=>{
    const base=validateTimetableInput(plan,cfg);
    return {...base,errors:[...base.errors,...serverLimitErrors]};
  },[plan,cfg,serverLimitErrors]);
  const countLessons=cfg.lessons?.reduce((n,x)=>n+Number(x.hours||0),0)||0;
  const inputSignature=JSON.stringify({replan,config:cfg,groupSplits:plan.groupSplits,groups:plan.groups,classes:plan.classes,subjects:plan.subjects,teachers:plan.teachers,rooms:plan.rooms,weekly:plan.weekly});
  useEffect(()=>{if(preview?.ok&&preview.inputSignature!==inputSignature)setPreview(null);},[inputSignature,preview]);
  const appliedErrors=useMemo(()=>checkScheduledSlots(plan,plan.weekly||[],cfg).slice(0,15),[plan,cfg]);
  const quality=teacherQuality(cfg);
  const workload=useMemo(()=>teacherWorkloadReport(plan,currentSlots,cfg),[plan,currentSlots,cfg]);
  const changeQuality=(key,value)=>change('teacherQuality',{...teacherQuality(cfg),[key]:Number(value)});
  const change=(field,value)=>{if(!editable)return;editPlan(p=>({...p,timetableConfig:{...timetableConfig(p),[field]:value}}));setPreview(null);};
  const changeDayRange=(day,edge,value)=>{
    if(!editable)return;
    editPlan(p=>{
      const before=timetableConfig(p),current=dayPeriodRange(before,day);
      const start=edge==='start'?value:Math.min(current.start,value);
      const end=edge==='end'?value:Math.max(current.end,value);
      return {...p,timetableConfig:{
        ...before,starts:{...before.starts,[day]:start},periods:{...before.periods,[day]:end},
      }};
    });
    setPreview(null);
  };
  const saveLessons=lessons=>change('lessons',lessons);
  const saveLesson=(id,patch)=>saveLessons((cfg.lessons||[]).map(x=>x.id===id?{...x,...patch}:x));
  const addLesson=()=>{if(!editable)return;saveLessons([...(cfg.lessons||[]),{...newLesson(plan),teacherId:assignView==='teacher'?selectedTeacherId:''}]);setTab('assign');};
  const switchTab=async next=>{if(structured&&(matrixDirty||bulkText.trim()))return notify('수업 배정표의 변경을 적용하거나 취소한 후 이동해 주세요.');if(matrixDirty&&!(await confirmDialog({title:'적용하지 않은 변경이 있습니다',description:'시수표에 적용하지 않은 변경을 버리고 다른 단계로 이동할까요?',confirmLabel:'이동',tone:'destructive'})))return;setTab(next);};
  const switchAssignView=next=>{if(next===assignView)return;if(matrixDirty||bulkText.trim())return notify('시수표 또는 붙여넣기 변경을 먼저 적용하거나 취소해 주세요.');setAssignView(next);setAssignTarget('');};
  const importWeekly=async()=>{
    if(!editable)return;
    if((cfg.lessons||[]).length&&!(await confirmDialog({title:'수업 배정표를 기본 시간표에서 다시 추출할까요?',description:'수동으로 입력한 배정표는 바뀌지만 기본 시간표는 그대로 유지됩니다.',confirmLabel:'추출하여 교체',tone:'destructive'})))return;
    const rows=extractDemands(plan);if(!rows.length)return notify('먼저 기본 시간표에 수업을 배치해 주세요.');
    saveLessons(rows);notify(`${rows.length}개 수업 배정으로 가져왔어요. 교사와 연속수업 조건을 확인해 주세요.`);
  };
  const toggleUnavailable=(id,day,period)=>{
    if(!editable||!id)return;
    const exists=(cfg.unavailable||[]).some(x=>x.teacherId===id&&Number(x.weekday)===day&&Number(x.period)===period);
    change('unavailable',exists?(cfg.unavailable||[]).filter(x=>!(x.teacherId===id&&Number(x.weekday)===day&&Number(x.period)===period)):[...(cfg.unavailable||[]),{teacherId:id,weekday:day,period}]);
  };
  const updateBell=(id,field,value)=>change('bell',(cfg.bell||DEFAULT_BELL).map(r=>r.id===id?{...r,[field]:value}:r));
  const addGroup=()=>{if(!editable)return;if(!groupLabel.trim()||!groupClassIds.length)return notify('활동반 이름과 참여 학급을 선택하세요.');editPlan(p=>({...p,groups:[...(p.groups||[]),{id:`group-${Math.random().toString(36).slice(2,9)}`,label:groupLabel.trim(),classIds:[...groupClassIds]}]}),'활동반을 등록했습니다.');setGroupLabel('');setGroupClassIds([]);};
  const addRoom=()=>{if(!editable)return;const value=roomInput.trim();if(!value)return;if(selectedRooms.includes(value))return notify('이미 등록한 특별실입니다.');editPlan(p=>({...p,rooms:[...(p.rooms||[]),value]}));setRoomInput('');};
  const createPreview=async()=>{
    if(!editable)return;
    if(serverLimitErrors.length){setPreview({ok:false,errors:serverLimitErrors,warnings:[]});return;}
    setBusy(true);
    try{
      let result;
      const [kind,...parts]=replan.split(':');
      const solveConfig={...cfg,lastApplied:null,savedPlans:undefined,replanScope:kind==='all'?undefined:{kind,id:parts.join(':')}};

      if((plan.classes||[]).length>=9){
        // Only allocation IDs and constraints are sent to the workspace's solver.
        // No student records or personally identifying teacher labels are needed.
        const minimal={classes:(plan.classes||[]).map(({id,grade})=>({id,grade})),
          subjects:(plan.subjects||[]).map(({id,kind})=>({id,kind})),
          teachers:(plan.teachers||[]).map(({id})=>({id})),weekly:plan.weekly||[],groups:plan.groups||[],groupSplits:plan.groupSplits,rooms:plan.rooms||[]};
        const response=await fetch('/api/timetable-solve',{method:'POST',headers:{'content-type':'application/json'},
          body:JSON.stringify({workspaceId:space.workspaceId,yearId:space.academicYearId,plan:minimal,config:solveConfig,variant,limitSeconds:65})});
        result=await response.json();
        if(!response.ok&&!result?.errors)throw Error(`서버 자동편성 요청 실패 (${response.status})`);
      }else{
        result=solveTimetable(plan,{variant,config:solveConfig,maxNodes:85000,limitMs:2500});
      }
      setPreview({...result,inputSignature});
      if(result.ok){setPreviewSource('preview');setAutoOpen(false);notify('자동편성 초안을 생성했습니다. 아직 기본 시간표는 변경되지 않았습니다.');}
    }catch(e){setPreview({ok:false,errors:[e.message||'편성 도중 오류가 발생했습니다.'],warnings:[]});}
    finally{setBusy(false);}
  };
  const apply=async()=>{
    if(!editable||!preview?.ok||!preview.slots.length)return;
    if(plan.status==='confirmed')return notify('확정 상태에서는 변경할 수 없습니다. 편성 재개 후 다시 시도하세요.');
    if(preview.inputSignature!==inputSignature)return notify('자동편성 조건이 바뀌었습니다. 시간표를 다시 생성해 주세요.');
    if(teacherWorkloadReport(plan,preview.slots,cfg).hardViolations)return notify('교사별 하루·연속수업 제한을 초과하는 초안입니다. 편성 기준을 확인하고 다시 생성해 주세요.');
    if(!(await confirmDialog({title:'현재 기본 시간표를 자동편성 초안으로 바꿀까요?',description:'기존 시간표는 자동편성 이전 상태로 보관해 되돌릴 수 있습니다. 날짜별 변경과 학사행사는 유지됩니다.',confirmLabel:'편성안 적용'})))return;
    editPlan(p=>({...p,weekly:preview.slots.map(x=>({...x})),timetableConfigured:true,timetableConfig:{...timetableConfig(p),lastApplied:{at:new Date().toISOString(),previous:(p.weekly||[]).map(x=>({...x}))}}}));
    setPreview(null);notify('시간표를 적용했어요. 기존 편성은 이 화면의 되돌리기에서 복원할 수 있습니다.');
  };
  const undo=async()=>{
    if(!editable||!cfg.lastApplied?.previous)return;
    if(!(await confirmDialog({title:'자동편성 이전의 기본 시간표로 되돌릴까요?',description:'현재 기본 시간표 배치가 이전 상태로 교체됩니다.',confirmLabel:'되돌리기',tone:'destructive'})))return;
    editPlan(p=>({...p,weekly:(p.timetableConfig.lastApplied.previous||[]).map(x=>({...x})),timetableConfig:{...timetableConfig(p),lastApplied:{redo:p.weekly}}}));
    setPreview(null);notify('자동편성 이전 시간표를 복원했어요.');
  };
  function applyWeekly(rows){
    editPlan(p=>({...p,weekly:rows,timetableConfigured:true,timetableConfig:{...timetableConfig(p),lastApplied:{previous:p.weekly}}}));
    setPreview(null);setMoveId('');
  }
  const destinations=useMemo(()=>{
    const result=new Map();
    if(!moving||!moveId)return result;
    for(const day of WDAYS){const {start,end}=dayPeriodRange(cfg,day);
      for(let period=start;period<=end;period++){
        try{manualPlacement(plan,cfg,moveId,day,period);result.set(day+'-'+period,'');}
        catch(error){result.set(day+'-'+period,error.message);}
      }
    }
    return result;
  },[moving,moveId,plan,cfg]);
  function clickPlacement(day,period,scope,id,slot){
    if(!moving){onEditSlot?.(day,period,scope,id);return;}
    if(!moveId){if(slot)setMoveId(slot.id);return;}
    try{applyWeekly(manualPlacement(plan,cfg,moveId,day,period));setMoving(false);}
    catch(error){notify(error.message);}
  }
  const named=(cfg.savedPlans??[]).find(entry=>entry.id===savedId);
  const comparison=useMemo(()=>named?comparePlacements(plan.weekly??[],named.weekly):[],[named,plan.weekly]);
  const describeSlot=s=>s?[labelClass(plan,s),labelFor(plan.subjects??[],s.subjectId),WDAY_NAMES[s.weekday]+' '+s.period+'교시',
    ...lessonParticipants(s).map(person=>labelFor(plan.teachers??[],person.teacherId)),s.room&&(plan.roomLabels?.[s.room]??s.room),s.locked&&'고정'].filter(Boolean).join(' · '):'배치 없음';
  const selectNamed=()=>{
    if(!named)return;
    const errors=checkScheduledSlots(plan,named.weekly,cfg);
    if(errors.length)return notify(errors[0]);
    setPreview({ok:true,slots:named.weekly,errors:[],warnings:[],stats:{taskCount:new Set(named.weekly.map(item=>item.allocationId??item.id)).size,placedHours:named.weekly.length},inputSignature});
    setPreviewSource('preview');
  };
  const filteredSlots=currentSlots.filter(s=>view==='class'?(s.scope==='class'&&s.scopeId===activeId||s.scope==='group'&&(plan.groups||[]).find(g=>g.id===s.scopeId)?.classIds?.includes(activeId)):view==='group'?s.scope==='group'&&s.scopeId===activeId:view==='teacher'?lessonParticipants(s).some(p=>p.teacherId===activeId):s.room===activeId);
  const displayed=Object.fromEntries(filteredSlots.map(s=>[`${s.weekday}-${s.period}`,s]));
  const maxPeriod=Math.max(...WDAYS.map(w=>Number(cfg.periods[w]||0)),1);
  const selectRow=(row)=>{setDraft({...row});setShowDetails(true)};
  const rowChange=(field,value)=>{setDraft(d=>({...d,[field]:value}));};
  const commitDraft=()=>{if(!draft)return;saveLesson(draft.id,draft);setDraft(null);setShowDetails(false);};
  const workloadPanel=!!workload.total&&<div className="tt-workload-audit"><div className="tt-panel-head"><div><h3>{tab!=='audit'&&preview?.ok?'자동편성안 교사 수업 부담':'기존 시간표 교사 수업 부담'}</h3><p>월~금 하루 수업시수와 점심시간 전후의 최대 연속수업을 확인해요. 기존 시간표의 문제는 새로 자동편성하기 전까지 그대로 남아 있습니다.</p></div><strong className={workload.flagged?'tt-workload-warning':'tt-workload-ok'}>{workload.flagged} / {workload.total}명 확인 필요</strong></div><div className="tt-table-scroll"><table className="tt-table tt-workload-table"><thead><tr><th>교사</th>{weekdays.map(({label})=><th key={label}>{label[0]}</th>)}<th>최대 연속</th><th>최대 편차</th><th>확인</th></tr></thead><tbody>{workload.rows.map(row=><tr key={row.id} className={row.issues.length?'tt-workload-flag':''}><th>{row.label}</th>{row.counts.map((n,i)=><td key={i} className={n>quality.maxDailyLessons?'tt-workload-hot':''}>{n}</td>)}<td className={row.maxRun>quality.maxConsecutiveLessons?'tt-workload-hot':''}>{row.maxRun}</td><td className={row.spread>quality.targetDailySpread?'tt-workload-hot':''}>{row.spread}</td><td>{row.issues.length?<span title={row.issues.join(' / ')}>점검</span>:<span>양호</span>}</td></tr>)}</tbody></table></div><p className="tt-caption">※ 담당 시수가 없는 교사는 집계에서 제외돼요. 이 수치는 수업시수만 집계한 것으로, 담임·보직·행정업무·생활지도·출장 등의 노동 부담을 모두 반영한 지표는 아닙니다.</p></div>;
  const gridSlots=new Map();
  for(const slot of filteredSlots){const key=slot.weekday+'-'+slot.period;const list=gridSlots.get(key)||[];list.push(slot);gridSlots.set(key,list);}
  const editingAllowed=editable&&tab!=='review'&&!showingPreview&&!busy;
  const noun=view==='teacher'?'교원':view==='room'?'특별실':view==='group'?'활동반':'학급';
  const previewValid=preview?.ok&&preview.inputSignature===inputSignature;
  const assignmentTable=<div className="tt-table-scroll"><table className="tt-table tt-assignment-table"><thead><tr><th>담당 교사</th><th>대상 학급</th><th>교과·활동</th><th>주당</th><th>연속</th><th>특별실</th><th>고정·공통</th><th></th></tr></thead><tbody>{shownAssignments.map(d=><tr key={d.id}><td><select disabled={!editable} aria-label="담당 교사" value={d.teacherId||''} onChange={e=>saveLesson(d.id,{teacherId:e.target.value})}><option value="">미지정</option>{(plan.teachers||[]).map(t=><option key={t.id} value={t.id}>{t.label}</option>)}</select></td><td><select disabled={!editable} aria-label="수업 대상" value={`${d.scope}:${d.scopeId}`} onChange={e=>{const [scope,scopeId]=e.target.value.split(':');saveLesson(d.id,{scope,scopeId});}}>{scopeOptions.map(s=><option key={s.value} value={s.value}>{s.label}</option>)}</select></td><td><select disabled={!editable} aria-label="과목" value={d.subjectId} onChange={e=>saveLesson(d.id,{subjectId:e.target.value})}>{(plan.subjects||[]).map(s=><option key={s.id} value={s.id}>{s.label}</option>)}</select></td><td><input disabled={!editable} aria-label="주당 시수" type="number" min="1" max="30" value={d.hours} onChange={e=>saveLesson(d.id,{hours:Number(e.target.value),blocks:undefined})}/></td><td><select disabled={!editable} aria-label="연속 수업 길이" value={d.blocks?.join('+')||d.block||1} onChange={e=>saveLesson(d.id,e.target.value.includes('+')?{block:2,blocks:[2,1,1]}:{block:Number(e.target.value),blocks:undefined})}><option value="1">1교시</option><option value="2">{d.hours===4?'2+2':'2교시'}</option>{d.hours===4&&<option value="2+1+1">2+1+1</option>}<option value="3">3교시</option></select></td><td><select disabled={!editable} aria-label="특별실" value={d.room||''} onChange={e=>saveLesson(d.id,{room:e.target.value})}><option value="">일반 교실</option>{selectedRooms.map(s=><option key={s} value={s}>{plan.roomLabels?.[s]||s}</option>)}</select></td><td><button disabled={!editable} className="tt-btn slim" onClick={()=>selectRow(d)}>{d.syncKey||d.fixedDay?`${d.syncKey||''} ${d.fixedDay?`${WDAY_NAMES[d.fixedDay]}${d.fixedPeriod}교시`:''}`:'설정'}</button></td><td><button disabled={!editable} className="tt-icon danger" aria-label="배정 삭제" onClick={()=>saveLessons((cfg.lessons||[]).filter(x=>x.id!==d.id))}><Trash2 size={15}/></button></td></tr>)}</tbody></table></div>;
  const periodPanel=<section className="tt-panel tt-basic-periods"><div className="tt-panel-head"><h3>요일별 운영 교시</h3><span className="tt-week-total">주당 {WDAYS.reduce((sum,day)=>{const range=dayPeriodRange(cfg,day);return sum+range.end-range.start+1;},0)}교시</span></div><div className="tt-table-scroll"><table className="tt-grid tt-period-table"><thead><tr><th>구분</th>{weekdays.map(({day,label})=><th key={day}>{label}</th>)}</tr></thead><tbody>{[['start','시작 교시'],['end','종료 교시']].map(([edge,label])=><tr key={edge}><th>{label}</th>{weekdays.map(({day,label:dayLabel})=><td key={day}><select disabled={!editable} aria-label={dayLabel+' '+label} value={dayPeriodRange(cfg,day)[edge]} onChange={e=>changeDayRange(day,edge,Number(e.target.value))}>{Array.from({length:12},(_,i)=><option value={i+1} key={i}>{i+1}교시</option>)}</select></td>)}</tr>)}<tr><th>교시 수</th>{WDAYS.map(day=>{const r=dayPeriodRange(cfg,day);return <td key={day}><strong>{r.end-r.start+1}</strong></td>;})}</tr></tbody></table></div></section>;
  const groupPanel=<section className="tt-panel tt-basic-groups"><div className="tt-panel-head"><div><h3>합반·활동반 구성</h3><p>함께 수업하는 학급을 선택하세요. 분반 학생군은 아래에서 묶음과 참여 범위를 지정하세요.</p></div></div>{!(plan.groups||[]).length&&<p className="tt-empty">등록된 활동반이 없습니다.</p>}<div className="tt-chips">{(plan.groups||[]).map(g=><span key={g.id}>{g.label} · {g.classIds?.length||0}학급{editable&&<button aria-label={`${g.label} 삭제`} onClick={()=>{if((cfg.lessons||[]).some(x=>x.scope==='group'&&x.scopeId===g.id))return notify('수업 배정에 사용 중인 활동반은 삭제할 수 없어요.');editPlan(p=>({...p,groups:(p.groups||[]).filter(x=>x.id!==g.id),weekly:(p.weekly||[]).filter(x=>!(x.scope==='group'&&x.scopeId===g.id))}));}}><X size={13}/></button>}</span>)}</div><div className="tt-class-checks">{(plan.classes||[]).map(c=><label key={c.id}><input type="checkbox" disabled={!editable} checked={groupClassIds.includes(c.id)} onChange={e=>setGroupClassIds(a=>e.target.checked?[...a,c.id]:a.filter(x=>x!==c.id))}/>{c.label}</label>)}</div><div className="tt-input-row"><input disabled={!editable} value={groupLabel} onChange={e=>setGroupLabel(e.target.value)} aria-label="활동반 이름" placeholder="활동반 이름" onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();addGroup();}}}/><button className="tt-btn" disabled={!editable} onClick={addGroup}><Plus size={15}/> 활동반 추가</button></div></section>;
  const bellPanel=<section className="tt-panel tt-basic-bell"><div className="tt-panel-head"><div><h3>기본 일과표</h3></div><div className="tt-actions"><button type="button" className="tt-btn" disabled={!editable} onClick={()=>setBellCalculatorOpen(true)}><Clock3 size={15}/> 자동 계산</button><button type="button" className="tt-btn" disabled={!editable} onClick={async()=>{if(await confirmDialog({title:'기본 일과표로 초기화할까요?',description:'직접 수정한 시작·종료 시각이 기본값으로 바뀝니다.',confirmLabel:'초기화',tone:'destructive'}))change('bell',DEFAULT_BELL.map(x=>({...x})));}}><RotateCcw size={15}/> 기본값</button></div></div><Drawer open={bellCalculatorOpen} onOpenChange={setBellCalculatorOpen} size="md" title="일과표 자동 계산" description="시작 시각과 수업·휴식 시간을 입력해 일과표를 계산합니다.">{bellCalculatorOpen&&<BellAutoSetup rows={cfg.bell||DEFAULT_BELL} onApply={rows=>{change('bell',rows);setBellCalculatorOpen(false);}} disabled={!editable}/>}</Drawer>
        <div className="tt-table-scroll"><table className="tt-table tt-bell-table"><thead><tr><th>구분</th><th>종류</th><th>시작</th><th>종료</th><th>운영 시간</th></tr></thead><tbody>{(cfg.bell||DEFAULT_BELL).map(row=><tr key={row.id}><td><input disabled={!editable} aria-label={`${row.label} 명칭`} value={row.label} onChange={e=>updateBell(row.id,'label',e.target.value)}/></td><td><span className="tt-kind">{row.type==='lesson'?'수업':row.type==='lunch'?'점심':'일과'}</span></td><td><input disabled={!editable} aria-label={`${row.label} 시작`} type="time" value={row.start} onChange={e=>updateBell(row.id,'start',e.target.value)}/></td><td><input disabled={!editable} aria-label={`${row.label} 종료`} type="time" value={row.end} onChange={e=>updateBell(row.id,'end',e.target.value)}/></td><td className="tt-bell-duration">{(()=>{const minutes=v=>{const [h,m]=String(v||'').split(':').map(Number);return h*60+m;};const d=minutes(row.end)-minutes(row.start);return Number.isFinite(d)&&d>=0?d+'분':'—';})()}</td></tr>)}</tbody></table></div><p className="tt-caption">점심·조회는 수업시수에 합산하지 않습니다.</p>{!structured&&<div className="tt-foot"><span>특별 운영일·요일교체는 학사일정과 날짜별 변경에서 관리합니다.</span>
      <div className="tt-actions">{!structured&&<button className="tt-btn" type="button" onClick={()=>setTab('variation')}>일과 변동 계산기 <CalendarClock size={15}/></button>}
      <button className="tt-btn primary" onClick={()=>setTab(structured?'assign':'solve')}>{structured?"다음 · 수업 배당":"다음 · 자동 생성"} <ArrowRight size={15}/></button></div></div>}</section>;
  return <div className="tt-studio">
    {structured&&<div className={tab==='settings'?'tt-settings-layout':'tt-settings-resource-host'} hidden={!['settings','special'].includes(tab)}>
      {tab==='settings'&&<div className="tt-settings-left">{unified?<p className="tt-calendar-period-note">요일별·학년별 운영 교시는 학사일정에서 관리합니다. 아래에서는 교시별 시작·종료 시각을 설정합니다.</p>:periodPanel}{bellPanel}</div>}
      <div className="tt-settings-right">
        {settingsResources}
        {tab==='settings'&&<><TimetableResourceConditions plan={plan} config={cfg}
          onRoom={(id,count)=>change('roomCapacities',{...cfg.roomCapacities,[id]:count})}
          onSplit={(id,value)=>editPlan(p=>{
            const groupSplits={...p.groupSplits};
            if(value)groupSplits[id]=value;else delete groupSplits[id];
            return {...p,groupSplits};
          })}/></>}
      </div>
      {tab==='settings'&&<div className="tt-settings-footer"><small>특별 운영일·요일교체는 학사일정에서 관리합니다.</small><button className="tt-btn primary" onClick={()=>void switchTab('assign')}>다음 · 수업 배당 <ArrowRight size={15}/></button></div>}
    </div>}
    {!structured&&tab==='audit'&&<section className="tt-panel">{workloadPanel||<p>기본 시간표에 배정된 수업이 없습니다.</p>}{appliedErrors.length>0&&<div className="tt-result error"><strong>기본 시간표 배정 점검</strong>{appliedErrors.map((error,i)=><p key={i}>{typeof error==='string'?error:JSON.stringify(error)}</p>)}</div>}</section>}
    {!structured&&<div className="tt-topline"><div className="tt-steps">{tabNames.map(([id,label,Icon],i)=><button key={id} className={tab===id?'active':''} type="button" onClick={()=>void switchTab(id)}><Icon size={16}/><span>{label}</span></button>)}</div><div className="tt-status"><span>{(cfg.lessons||[]).length}건 수업 배정</span><strong>{countLessons}시간/주</strong></div></div>}
    {tab==='groups'&&<><JointBuilder plan={plan} cfg={cfg} editPlan={editPlan} canWrite={editable}/><ActivityBuilder plan={plan} cfg={cfg} editPlan={editPlan} canWrite={editable}/>{groupPanel}</>}
    {tab==='assign'&&!(assignView==='matrix'&&structured)&&<details className="tt-panel"><summary>배당 엑셀 파일</summary>
      <button className="tt-btn" type="button" onClick={async()=>{
        try {
          const {allocationWorkbook}=await import('../../../src/lib/timetable-workbook');
          const bytes=await allocationWorkbook(plan),url=URL.createObjectURL(new Blob([bytes]));
          const a=document.createElement('a');a.href=url;a.download=`EduPlan_${year}_수업배당.xlsx`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
        } catch {notify('배당 파일을 만들지 못했어요.');}
      }}>엑셀 내보내기</button>
      {editable&&<label>엑셀 가져오기<input type="file" accept=".xlsx" onChange={async e=>{
        const file=e.target.files?.[0];e.target.value='';if(!file)return;
        try{
          const {readAllocationWorkbook}=await import('../../../src/lib/timetable-workbook');
          const rows=await readAllocationWorkbook(await file.arrayBuffer(),plan);
          if(await confirmDialog({title:'엑셀 수업 배당을 반영할까요?',description:'파일의 배당 ID에 해당하는 행이 현재 배정표에 반영됩니다.',confirmLabel:'반영'}))saveLessons(rows);
        }catch(error){notify(error.message);}
      }}/></label>}
    </details>}
    {structured&&tab==='assign'&&<div className="tt-stage-count"><span>{(cfg.lessons||[]).length}건 수업 배정</span><strong>{countLessons}시간/주</strong></div>}
    {tab==='assign'&&<section className="tt-panel">
      <div className="tt-panel-head"><div><h3>수업 배당</h3></div>{!(assignView==='matrix'&&structured)&&<div className="tt-actions"><button className="tt-btn" disabled={!editable||matrixDirty||!!bulkText.trim()} onClick={()=>void importWeekly()}><Copy size={15}/> 기본 시간표에서 추출</button>{assignView!=='matrix'&&assignView!=='teacher'&&<button className="tt-btn primary" disabled={!editable} onClick={addLesson}><Plus size={15}/> 수업 추가</button>}</div>}</div>
      <div className="tt-assign-bar"><div role="group" className="tt-assignment-views" aria-label="수업 배정 보기"><button className={assignView==='matrix'?'active':''} onClick={()=>switchAssignView('matrix')}>전체 시수표</button><button className={assignView==='teacher'?'active':''} onClick={()=>switchAssignView('teacher')}>교사별 배정</button><button className={assignView==='class'?'active':''} onClick={()=>switchAssignView('class')}>학급별 검토</button><button className={assignView==='all'?'active':''} onClick={()=>switchAssignView('all')}>전체 표</button></div>{assignView==='class'&&<select value={assignTarget} onChange={e=>setAssignTarget(e.target.value)} aria-label="배정 학급 필터"><option value="">모든 학급</option>{scopeOptions.map(x=><option key={x.value} value={x.value.split(':').slice(1).join(':')}>{x.label}</option>)}</select>}<span className="tt-assign-count">{assignView==='matrix'?`${(plan.teachers||[]).length}명 교사 · ${(plan.classes||[]).length}학급`:`${filteredAssignments.length} / ${(cfg.lessons||[]).length}행`}</span>{!(assignView==='matrix'&&structured)&&<><button className="tt-btn" onClick={copyAssignments}><Copy size={15}/> 전체 표 복사</button><button className="tt-btn" onClick={()=>exportCsv(`EduPlan_${year}_수업배정표.csv`,[['ID','대상','과목','교사','주당시수','연속교시','특별실','공통시간','고정요일','고정교시'],...(cfg.lessons||[]).map(d=>[d.id,labelClass(plan,d),labelFor(plan.subjects||[],d.subjectId),labelFor(plan.teachers||[],d.teacherId),d.hours,d.block||1,d.room||'',d.syncKey||'',d.fixedDay||'',d.fixedPeriod||''])])}><Download size={15}/> CSV</button>{editable&&<button className="tt-btn" onClick={async()=>{if(bulkOpen&&bulkText.trim()){if(!(await confirmDialog({title:'붙여넣은 내용을 취소할까요?',description:'아직 반영하지 않은 붙여넣기 텍스트가 지워집니다.',confirmLabel:'취소',tone:'destructive'})))return;setBulkText("");}setBulkOpen(x=>!x);}}>붙여넣기 편집</button>}</>}</div>
      <AllocationTransfer plan={plan} lessons={cfg.lessons||[]} onApply={saveLessons} disabled={!editable||matrixDirty} notify={notify}/>
      {assignView==='matrix'&&structured&&<AllocationSheet
        plan={plan}
        cfg={cfg}
        editPlan={editPlan}
        onDirty={setMatrixDirty}
        canWrite={editable}
        userId={space.userId}
        references={space.allocationReferences}
        draftReferences={space.allocationDraftReferences}
        toolbarActions={<>
          <button className="tt-btn" type="button" disabled={!editable||matrixDirty||!!bulkText.trim()} onClick={()=>void importWeekly()}><Copy size={14}/> 기본 시간표에서 추출</button>
          <button className="tt-btn" type="button" onClick={async()=>{
            try {
              const {allocationWorkbook}=await import('../../../src/lib/timetable-workbook');
              const bytes=await allocationWorkbook(plan),url=URL.createObjectURL(new Blob([bytes]));
              const a=document.createElement('a');a.href=url;a.download=`EduPlan_${year}_수업배당.xlsx`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
            } catch {notify('배당 파일을 만들지 못했어요.');}
          }}>엑셀 내보내기</button>
          {editable&&<label className="tt-btn" style={{cursor:'pointer'}}>엑셀 가져오기<input type="file" accept=".xlsx" style={{display:'none'}} onChange={async e=>{
            const file=e.target.files?.[0];e.target.value='';if(!file)return;
            try{
              const {readAllocationWorkbook}=await import('../../../src/lib/timetable-workbook');
              const rows=await readAllocationWorkbook(await file.arrayBuffer(),plan);
              if(await confirmDialog({title:'엑셀 수업 배당을 반영할까요?',description:'파일의 배당 ID에 해당하는 행이 현재 배정표에 반영됩니다.',confirmLabel:'반영'}))saveLessons(rows);
            }catch(error){notify(error.message);}
          }}/></label>}
          <button className="tt-btn" type="button" onClick={copyAssignments}><Copy size={14}/> 전체 표 복사</button>
          <button className="tt-btn" type="button" onClick={()=>exportCsv(`EduPlan_${year}_수업배정표.csv`,[['ID','대상','과목','교사','주당시수','연속교시','특별실','공통시간','고정요일','고정교시'],...(cfg.lessons||[]).map(d=>[d.id,labelClass(plan,d),labelFor(plan.subjects||[],d.subjectId),labelFor(plan.teachers||[],d.teacherId),d.hours,d.block||1,d.room||'',d.syncKey||'',d.fixedDay||'',d.fixedPeriod||''])])}><Download size={14}/> CSV</button>
          {editable&&<button className="tt-btn" type="button" onClick={async()=>{if(bulkOpen&&bulkText.trim()){if(!(await confirmDialog({title:'붙여넣은 내용을 취소할까요?',description:'아직 반영하지 않은 붙여넣기 텍스트가 지워집니다.',confirmLabel:'취소',tone:'destructive'})))return;setBulkText("");}setBulkOpen(x=>!x);}}>붙여넣기 편집</button>}
        </>}
      />}
      {assignView==='matrix'&&!structured&&<TeacherHoursGrid plan={plan} lessons={cfg.lessons||[]} staff={space.staffMembers||[]} onApply={saveLessons} onDirtyChange={setMatrixDirty} notify={notify}/>}
      {assignView==='teacher'&&<TeacherWorkspace teachers={teacherChoices.map(t=>({...t,summary:(byTeacher[t.id]||0)+'시간'}))} value={selectedTeacherId} onChange={chooseAssignmentTeacher} detail={`주당 ${byTeacher[selectedTeacherId]||0}시간 · ${filteredAssignments.length}개 배정`}><div className="ep-teacher-assignment-body"><h4>배정된 수업</h4>{shownAssignments.length?assignmentTable:<p className="tt-empty">배정된 수업이 없습니다.</p>}<h4>수업 추가</h4><div className="tt-quick-entry" aria-label="교사 수업 빠른 배정"><label>담당 학급·활동반<select disabled={!editable} aria-label="빠른 배정 대상 학급" value={quickScopeValue} onChange={e=>setQuick(q=>({...q,scopeValue:e.target.value}))}>{scopeOptions.map(x=><option key={x.value} value={x.value}>{x.label}</option>)}</select></label><label>담당 과목<select disabled={!editable} aria-label="빠른 배정 과목" value={quickSubjectId} onChange={e=>setQuick(q=>({...q,subjectId:e.target.value}))}>{(plan.subjects||[]).map(x=><option key={x.id} value={x.id}>{x.label}</option>)}</select></label><label>주당 시수<input disabled={!editable} aria-label="빠른 배정 주당 시수" type="number" min="1" max="30" value={quick.hours} onChange={e=>setQuick(q=>({...q,hours:e.target.value}))} onKeyDown={e=>{if(e.key==='Enter'&&!e.nativeEvent?.isComposing){e.preventDefault();addQuickLesson();}}}/></label><label>연속 수업<select disabled={!editable} aria-label="빠른 배정 연속 수업" value={quick.block} onChange={e=>setQuick(q=>({...q,block:Number(e.target.value)}))}><option value="1">1교시</option><option value="2">2교시</option><option value="3">3교시</option></select></label><label>특별실<select disabled={!editable} aria-label="빠른 배정 특별실" value={quick.room} onChange={e=>setQuick(q=>({...q,room:e.target.value}))}><option value="">일반 교실</option>{selectedRooms.map(room=><option key={room} value={room}>{plan.roomLabels?.[room]||room}</option>)}</select></label><button type="button" className="tt-btn primary" disabled={!editable||!selectedTeacherId||!scopeOptions.length} onClick={addQuickLesson}><Plus size={15}/> 배정 추가</button></div><p className="tt-quick-tip">추가 후 다음 학급이 선택됩니다.</p></div></TeacherWorkspace>}
      {bulkOpen&&<div className="tt-bulk-box"><div><strong>스프레드시트에서 수업 배정표 붙여넣기</strong><p>표 복사 → 엑셀에서 수정 → 아래에 붙여넣기. ID를 보존하면 해당 행을 안전하게 수정할 수 있어요.</p></div><textarea disabled={!editable} aria-label="수업 배정표 붙여넣기" rows={7} value={bulkText} onChange={e=>setBulkText(e.target.value)} placeholder="ID↹대상↹과목↹교사↹주당시수↹연속교시↹특별실↹공통시간↹고정요일↹고정교시"/><div className="tt-bulk-controls"><label><input type="radio" name="tt-bulk-mode" value="update" checked={bulkMode==='update'} onChange={()=>setBulkMode('update')}/> ID 기준 추가·수정</label><label><input type="radio" name="tt-bulk-mode" value="replace" checked={bulkMode==='replace'} onChange={()=>setBulkMode('replace')}/> 전체 교체</label><span>{clipboardPreview?clipboardPreview.errors.length?`입력 오류 ${clipboardPreview.errors.length}건`:`유효한 입력 ${clipboardPreview.rows.length}행`:'아직 붙여넣은 자료 없음'}</span><button className="tt-btn primary" disabled={!editable||!clipboardPreview?.rows.length||!!clipboardPreview.errors.length} onClick={()=>void applyBulk()}>검증 후 적용</button></div>{clipboardPreview?.errors.length>0&&<div className="tt-bulk-errors" role="alert">{clipboardPreview.errors.slice(0,12).map((x,i)=><p key={i}>{x}</p>)}{clipboardPreview.errors.length>12&&<p>그 밖에 {clipboardPreview.errors.length-12}건의 오류가 있습니다.</p>}</div>}</div>}
      {assignView==='matrix'&&<div className="tt-advanced-toggle"><button type="button" className="tt-btn" onClick={()=>setAdvancedOpen(x=>!x)}><ChevronDown size={15}/> {advancedOpen?'상세 배정표 접기':'상세 배정표 열기 · 특별실/연속수업/활동반 수정'}</button><span>하나의 학급 수업이 여러 묶음으로 분리된 경우 아래에서 수정합니다.</span></div>}
      {assignView!=='teacher'&&(assignView!=='matrix'||advancedOpen)&&assignmentTable}
      {assignView!=='teacher' && assignView!=='matrix'&&!!(plan.teachers||[]).length&&<div className="tt-teacher-summary"><span>교사별 배정 시수</span><div>{(plan.teachers||[]).map(t=><span className="tt-teacher-pill" key={t.id}>{t.label} <b>{byTeacher[t.id]||0}시간</b></span>)}</div></div>}
      {!cfg.lessons?.length&&<div className="tt-empty">아직 수업 배정이 없어요. <b>기본 시간표에서 추출</b>하거나 수업을 하나씩 추가해 주세요.</div>}
      <div className="tt-foot"><span>여러 학급을 같은 시간에 묶으려면 ‘고정·공통’에서 동일한 공통시간 이름을 지정하세요.</span><button className="tt-btn primary" onClick={()=>void switchTab('rules')}>다음 · 편성 조건 <ArrowRight size={15}/></button></div>
    </section>}
    {(tab==='rules'||(!structured&&(tab==='settings'||tab==='settings-groups')))&&<div className="tt-stack">{!structured&&periodPanel}
      {tab==='rules'&&<><section className="tt-panel"><div className="tt-panel-head"><div><h3>교사 수업 부담 기준</h3><p>충돌 없이 배치하는 것뿐 아니라 교사의 하루 수업 부담도 고려해요. 학교에 맞게 변경할 수 있는 운영 기준이며 법정 기준은 아닙니다.</p></div></div>
        <div className="tt-days tt-quality-settings">
          <label><span>하루 최대 수업</span><select disabled={!editable} aria-label="교사 하루 최대 수업시수" value={quality.maxDailyLessons} onChange={e=>changeQuality('maxDailyLessons',e.target.value)}>{[3,4,5,6,7].map(n=><option key={n} value={n}>{n}교시</option>)}</select></label>
          <label><span>연속 수업 최대</span><select disabled={!editable} aria-label="교사 최대 연속 수업시수" value={quality.maxConsecutiveLessons} onChange={e=>changeQuality('maxConsecutiveLessons',e.target.value)}>{[2,3,4,5].map(n=><option key={n} value={n}>{n}교시</option>)}</select></label>
          {[['daily','하루 상한'],['consecutive','연속 상한']].map(([key,label])=><label key={key}><span>{label} 적용 방식</span>
            <select disabled={!editable} value={workloadPolicy(cfg,key)} onChange={e=>change('workloadPolicies',{...cfg.workloadPolicies,[key]:e.target.value})}>
              <option value="required">필수</option><option value="preferred">선호</option><option value="off">미사용</option>
            </select></label>)}
          <label><span>요일별 시수 편차 권장</span><select disabled={!editable} aria-label="교사 요일별 시수 편차" value={quality.targetDailySpread} onChange={e=>changeQuality('targetDailySpread',e.target.value)}>{[0,1,2,3,4].map(n=><option key={n} value={n}>{n}교시 이내</option>)}</select></label>
        </div><p className="tt-caption">하루·연속 수업 상한은 자동편성에서 필수조건으로 적용하며, 점심시간은 연속 수업을 끊는 휴식으로 계산해요. 요일별 편차는 균형을 맞추는 최적화 목표입니다. 주당 배정시수가 상한을 초과한다면 먼저 교사별 시수를 조정해야 합니다.</p></section>
      <section className="tt-panel tt-condition-workbench"><div className="tt-panel-head"><h3>교사별 수업 불가능 시간</h3></div><TeacherWorkspace teachers={teacherChoices.map(t=>({...t,summary:(cfg.unavailable||[]).filter(x=>x.teacherId===t.id).length+'칸'}))} value={conditionTeacherId} onChange={setTeacher} detail={`배정 불가 ${(cfg.unavailable||[]).filter(x=>x.teacherId===conditionTeacherId).length}교시`}><div className="tt-table-scroll"><table className="tt-grid"><thead><tr><th>교시</th>{weekdays.map(({day,label})=><th key={day}>{label}</th>)}</tr></thead><tbody>{Array.from({length:maxPeriod},(_,i)=>i+1).map(period=><tr key={period}><th>{period}</th>{WDAYS.map(day=>{const id=conditionTeacherId;const closed=!isOperatingPeriod(cfg,day,period);const isBlocked=unavailable.has(`${id}|${day}|${period}`);return <td key={day}><button disabled={!editable||closed||!id} className={`tt-unavailable ${closed?'closed':isBlocked?'blocked':''}`} onClick={()=>toggleUnavailable(id,day,period)} aria-pressed={isBlocked} aria-label={`${WDAY_NAMES[day]} ${period}교시 ${isBlocked?'수업 가능으로':'수업 불가능으로'} 변경`}>{closed?'—':isBlocked?'×':''}</button></td>;})}</tr>)}</tbody></table></div><p className="tt-caption">흰색: 배정 가능 · ×: 배정 불가 · 회색: 미운영</p></TeacherWorkspace></section>
      </>}
      {!structured&&<>{groupPanel}
      {(!structured||!unified)&&<section className="tt-panel"><div className="tt-panel-head"><div><h3>특별실</h3><p>같은 특별실에 같은 시간 두 수업이 배정되지 않도록 확인해요.</p></div></div><div className="tt-chips">{selectedRooms.map(s=><span key={s}>{plan.roomLabels?.[s]||s}{!unified&&editable&&<button aria-label={`${s} 삭제`} onClick={()=>{if((cfg.lessons||[]).some(x=>x.room===s))return notify('수업 배정에 사용 중인 특별실은 먼저 수업 배정에서 해제해 주세요.');editPlan(p=>({...p,rooms:(p.rooms||[]).filter(r=>r!==s)}));}}><X size={13}/></button>}</span>)}</div>{!unified&&<div className="tt-input-row"><input disabled={!editable} aria-label="특별실 이름" placeholder="예: 과학실, 체육관" value={roomInput} onChange={e=>setRoomInput(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();addRoom();}}}/><button className="tt-btn" disabled={!editable} onClick={addRoom}><Plus size={15}/> 추가</button></div>}</section>}</>}{tab==='rules'&&<div className="tt-next"><button className="tt-btn primary" onClick={()=>setTab(structured?'solve':'bell')}>{structured?"다음 · 자동 생성":"다음 · 일과표"} <ArrowRight size={15}/></button></div>}</div>}
    {!structured&&(tab==='bell'||tab==='settings')&&bellPanel}
    {tab==='variation'&&<BellChangeCalculator rows={cfg.bell||DEFAULT_BELL} config={cfg}/>}
    {tab==='exceptions'&&<details className="tt-operation-calculator"><summary>일과 변동 계산기</summary><BellChangeCalculator rows={cfg.bell||DEFAULT_BELL} config={cfg}/></details>}
    {structured&&['solve','timetable','review'].includes(tab)&&<section className="tt-panel tt-compose-workbench">
      <div className="tt-compose-toolbar">
        <ReaderViewSegment variant="page" className="tt-compose-tabs" label="시간표 조회 방식"
          options={[
            {value:'class',label:'학급별'}, {value:'teacher',label:'교사별'},
            {value:'room',label:'특별실별'}, {value:'group',label:'활동반별'},
          ]}
          value={view}
          onChange={id=>{setView(id);setViewId('');setMoving(false);setMoveId('');}}
        />
        {tab!=='review'&&<div className="tt-actions"><button type="button" className="tt-btn" disabled={!editable||!cfg.lastApplied?.previous||busy} onClick={()=>void undo()}><RotateCcw size={15}/> 되돌리기</button><button type="button" className="tt-btn primary" disabled={!editable||busy} onClick={()=>setAutoOpen(true)}><Shuffle size={15}/> 자동편성</button></div>}
      </div>
      {tab!=='review'&&<><div className="tt-actions"><button type="button" className="tt-btn" disabled={!editingAllowed||!['class','group'].includes(view)} aria-pressed={moving} onClick={()=>{setMoving(!moving);setMoveId('');}}>{moving?'이동 선택 취소':'수업 이동·교환'}</button>
        {moving&&<span role="status">{moveId?'목적 교시를 선택하세요. 배정된 칸은 서로 교환됩니다.':'이동할 수업을 선택하세요.'}</span>}
        <button type="button" className="tt-btn" disabled={!editable||!cfg.lastApplied?.redo||busy} onClick={()=>applyWeekly(cfg.lastApplied.redo)}>다시 실행</button></div>
      {unplaced.length>0&&<details className="tt-preview-details"><summary>미배치 수업 {unplaced.reduce((sum,entry)=>sum+entry.remaining,0)}교시</summary>
        <ul>{unplaced.map(({row,remaining})=><li key={row.id}><button type="button" className="tt-btn slim" onClick={()=>{setView(row.scope);setViewId(row.scopeId);setMoving(false);setMoveId('');}}>{labelClass(plan,row)} · {labelFor(plan.subjects||[],row.subjectId)} · {labelFor(plan.teachers||[],row.teacherId)} · {remaining}교시</button></li>)}</ul>
      </details>}
      <details className="tt-preview-details"><summary>이름을 붙여 편성안 보관·비교</summary>
        <label>편성안 이름<input disabled={!editable} maxLength={60} value={planName} onChange={e=>setPlanName(e.target.value)}/></label>
        <button type="button" className="tt-btn" disabled={!editable||!planName.trim()||busy} onClick={()=>{
          const name=planName.trim(),id=crypto.randomUUID();
          if(cfg.savedPlans?.some(p=>p.name===name))return notify('다른 이름을 입력하세요.');
          change('savedPlans',[...(cfg.savedPlans??[]),{id,name,weekly:currentSlots}]);setSavedId(id);setPlanName('');
        }}>보이는 배치 보관</button>
        <label>보관한 편성안<select value={savedId} onChange={e=>setSavedId(e.target.value)}><option value="">선택</option>{(cfg.savedPlans??[]).map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
        <button type="button" className="tt-btn" disabled={!named||busy} onClick={selectNamed}>비교할 편성안 열기</button>
        {named&&<details><summary>현재 {(plan.weekly??[]).length}교시 · 선택 {named.weekly.length}교시 · 변경 {comparison.length}개</summary>
          {comparison.length>0&&<div className="tt-table-scroll"><table className="tt-table"><thead><tr><th>현재 배치</th><th>선택한 편성안</th></tr></thead>
            <tbody>{comparison.map(row=><tr key={row.id}><td>{describeSlot(row.before)}</td><td>{describeSlot(row.after)}</td></tr>)}</tbody></table></div>}
        </details>}
      </details>
      {previewValid&&<div className="tt-preview-bar">
        <ReaderViewSegment variant="page" className="tt-compose-tabs" label="현재 시간표와 초안 비교"
          options={[{value:'current',label:'현재 시간표'}, {value:'preview',label:'자동편성 초안'}]}
          value={previewSource}
          onChange={setPreviewSource}
        />
        <span>초안은 아직 적용되지 않았습니다.</span><div className="tt-actions"><button type="button" className="tt-btn" onClick={()=>setPreview(null)}>초안 취소</button><button type="button" className="tt-btn primary" disabled={!editable||busy} onClick={()=>void apply()}><Check size={15}/> 편성안 적용</button></div></div>}
      </>}
      <TeacherWorkspace noun={noun} searchPlaceholder={view==='teacher'?'이름·교과 검색':noun+' 검색'} teachers={view==='teacher'?teacherChoices:selectorItems} value={activeId} onChange={id=>{setViewId(id);setMoveId('');}} detail={`${filteredSlots.length}개 배정 · ${showingPreview?'자동편성 초안':'현재 기본 시간표'}`}>
        <div className="tt-table-scroll"><table className="tt-grid tt-schedule tt-edit-schedule"><thead><tr><th>교시</th>{weekdays.map(({day,label})=><th key={day}>{label}</th>)}</tr></thead><tbody>{Array.from({length:maxPeriod},(_,i)=>i+1).map(period=><tr key={period}><th>{period}</th>{WDAYS.map(day=>{const slots=gridSlots.get(day+'-'+period)||[],closed=!isOperatingPeriod(cfg,day,period);return <td key={day} data-move-available={destinations.get(day+'-'+period)===''||undefined} className={closed?'tt-closed':''}>{slots.length?slots.map((slot,i)=><button type="button" key={slot.id||i} className="tt-edit-slot filled" disabled={!editingAllowed} title={destinations.get(day+'-'+period)||undefined} onClick={()=>clickPlacement(day,period,slot.scope,slot.scopeId,slot)}><b>{labelFor(plan.subjects||[],slot.subjectId)}</b><small>{view==='class'||view==='group'?labelFor(plan.teachers||[],slot.teacherId):labelClass(plan,slot)}{slot.room?' · '+(plan.roomLabels?.[slot.room]||slot.room):''}</small></button>):closed?<span>—</span>:<button type="button" className="tt-edit-slot empty" disabled={!editingAllowed||!['class','group'].includes(view)} aria-label={WDAY_NAMES[day]+period+'교시 배정'} title={destinations.get(day+'-'+period)||undefined} onClick={()=>clickPlacement(day,period,view==='group'?'group':'class',activeId)}>{editingAllowed&&['class','group'].includes(view)?<Plus size={15}/>: '—'}</button>}</td>;})}</tr>)}</tbody></table></div>
        <p className="tt-caption">{showingPreview?'초안은 조회만 할 수 있습니다. 적용한 뒤 칸을 직접 수정할 수 있습니다.':view==='teacher'||view==='room'?'배정된 수업을 누르면 수정할 수 있습니다. 새 배정은 학급별 또는 활동반별에서 추가하세요.':'시간표 칸을 눌러 수업을 배정하거나 수정하세요.'}</p>
      </TeacherWorkspace>
      {tab!=='review'&&previewValid&&<details className="tt-preview-details"><summary>자동편성 결과 및 교사별 수업 부담</summary><Report result={preview}/>{showingPreview&&workloadPanel}<button type="button" className="tt-btn" onClick={()=>exportCsv(`EduPlan_${year}_자동편성_미리보기.csv`,[['요일','교시','학급·활동반','과목','교사','특별실'],...preview.slots.map(x=>[WDAY_NAMES[x.weekday],x.period,labelClass(plan,x),labelFor(plan.subjects||[],x.subjectId),labelFor(plan.teachers||[],x.teacherId),plan.roomLabels?.[x.room]||x.room])])}><Download size={15}/> 미리보기 CSV</button></details>}
      <Drawer open={autoOpen} onOpenChange={value=>{if(!busy)setAutoOpen(value);}} size="md" title="자동편성" description="현재 수업 배당과 편성 조건으로 새로운 시간표 초안을 생성합니다.">
        <div className="tt-auto-controls form-stack"><p>요청 {countLessons}시간 · 배정 {(cfg.lessons||[]).length}건 · 기존 {(plan.weekly||[]).length}칸</p><label>재편성 범위<select value={replan} onChange={e=>setReplan(e.target.value)}>
        <option value="all">전체 · 수동 고정 보존</option>
        <optgroup label="학급">{plan.classes.map(c=><option key={c.id} value={'class:'+c.id}>{c.label}</option>)}</optgroup>
        <optgroup label="교원">{plan.teachers.map(t=><option key={t.id} value={'teacher:'+t.id}>{t.label}</option>)}</optgroup>
      </select></label><label>편성 대안 <select value={variant} disabled={busy} onChange={e=>setVariant(Number(e.target.value))}>{['종합 균형','교원 부담 분산','학급·교과 분산','기존 배치 변경 최소화'].map((label,i)=><option key={i} value={i}>{label}</option>)}</select></label>{inputValidation.errors.length>0&&<div className="tt-result error"><strong>설정 점검</strong>{inputValidation.errors.map((error,i)=><p key={i}>{error}</p>)}</div>}{preview&&!preview.ok&&<Report result={preview}/>}<button type="button" className="tt-btn primary" disabled={!editable||busy||!!inputValidation.errors.length} onClick={createPreview}>{busy?'편성 중…':'시간표 생성'}</button><p className="tt-caption">생성만으로 현재 시간표는 바뀌지 않습니다. 초안 검토 후 적용하고 학교에 저장하세요.</p></div>
      </Drawer>
    </section>}
    {!structured&&tab==='solve'&&<div className="tt-stack"><section className="tt-panel"><div className="tt-panel-head"><div><h3>제약조건 기반 자동편성</h3><p>교사별 하루 수업 상한·연속수업 제한·요일별 균형과 기존 공통시간·특별실 조건을 함께 고려해 시간표 초안을 만듭니다.</p></div><div className="tt-actions"><button className="tt-btn" onClick={()=>void undo()} disabled={!editable||!cfg.lastApplied}><RotateCcw size={15}/> 적용 전으로 복원</button><button className="tt-btn primary" onClick={createPreview} disabled={!editable||busy||!!inputValidation.errors.length}>{busy?'편성 중…':'시간표 생성'} <Shuffle size={15}/></button></div></div><div className="tt-stats"><div><span>요청 수업시수</span><strong>{countLessons}시간</strong></div><div><span>배정표</span><strong>{(cfg.lessons||[]).length}개</strong></div><div><span>기존 배치</span><strong>{(plan.weekly||[]).length}칸</strong></div><div><span>제약 오류</span><strong className={inputValidation.errors.length?'danger':''}>{inputValidation.errors.length}건</strong></div></div><div className="tt-input-row"><label>편성안 탐색 <select value={variant} onChange={e=>setVariant(Number(e.target.value))}>{['종합 균형','교원 부담 분산','학급·교과 분산','기존 배치 변경 최소화'].map((label,i)=><option key={i} value={i}>{label}</option>)}</select></label><p>대안을 바꿔 다시 계산할 수 있습니다. 9학급 이상은 서버의 수학적 최적화 엔진에서 계산하며 입력 자료는 저장하지 않습니다.</p></div>{inputValidation.errors.length>0&&<div className="tt-result error"><strong>설정 점검</strong>{inputValidation.errors.slice(0,12).map((e,i)=><p key={i}>{e}</p>)}</div>}{preview&&<Report result={preview}/>}
        {workloadPanel}
        <div className="tt-actions bottom"><button className="tt-btn primary" disabled={!editable||!preview?.ok||!preview.slots.length||preview.inputSignature!==inputSignature} onClick={()=>void apply()}><Check size={15}/> 이 편성안 적용</button><button className="tt-btn" disabled={!preview?.ok} onClick={()=>exportCsv(`EduPlan_${year}_자동편성_미리보기.csv`,[['요일','교시','학급·활동반','과목','교사','특별실'],...((preview?.slots||[]).map(s=>[WDAY_NAMES[s.weekday],s.period,labelClass(plan,s),labelFor(plan.subjects||[],s.subjectId),labelFor(plan.teachers||[],s.teacherId),s.room]))])}><Download size={15}/> 미리보기 CSV</button></div><p className="tt-caption">초안 생성은 기존 시간표를 변경하지 않습니다. ‘이 편성안 적용’을 눌러야 변경되며, 기존 시간표는 한 번 되돌릴 수 있도록 보관합니다.</p></section>
      <section className="tt-panel"><div className="tt-panel-head"><div><h3>{preview?.ok?'자동편성 미리보기':'현재 기본 시간표'}</h3><p>같은 수업 데이터를 학급·교사·특별실별로 전환하여 확인해요.</p></div><div className="tt-actions"><select aria-label="시간표 조회 방식" value={view} onChange={e=>{setView(e.target.value);setViewId('');}}><option value="class">학급별</option><option value="teacher">교사별</option><option value="room">특별실별</option></select><select aria-label="조회 대상" value={activeId} onChange={e=>setViewId(e.target.value)}>{selectorItems.map(x=><option key={x.id} value={x.id}>{x.label}</option>)}</select></div></div><div className="tt-table-scroll"><table className="tt-grid tt-schedule"><thead><tr><th>교시</th>{weekdays.map(({day,label})=><th key={day}>{label}</th>)}</tr></thead><tbody>{Array.from({length:maxPeriod},(_,i)=>i+1).map(period=><tr key={period}><th>{period}</th>{WDAYS.map(day=>{const s=displayed[`${day}-${period}`],disabled=!isOperatingPeriod(cfg,day,period);return <td key={day} className={disabled?'tt-closed':''}>{disabled?'—':s?<div className="tt-slot"><b>{labelFor(plan.subjects||[],s.subjectId)}</b><small>{view==='class'?labelFor(plan.teachers||[],s.teacherId):labelClass(plan,s)}{s.room?` · ${plan.roomLabels?.[s.room]||s.room}`:''}</small></div>:<span className="tt-free">—</span>}</td>;})}</tr>)}</tbody></table></div><div className="tt-foot"><span>기본 시간표 편집에서 수동 수정하고, 시간표 운영에서 날짜별 교환·보강을 처리할 수 있어요.</span><button className="tt-btn" onClick={onOpenManual}>기본 시간표 열기 <ArrowRight size={15}/></button></div></section></div>}
    <Drawer
      open={Boolean(showDetails&&draft)}
      onOpenChange={open=>{if(!open){setShowDetails(false);setDraft(null);}}}
      size="md"
      title="수업별 상세 조건"
      description={draft?`${labelClass(plan,draft)} · ${labelFor(plan.subjects||[],draft.subjectId)}`:'고정 시간과 공통시간'}
      footer={draft?<>
        <Button type="button" variant="ghost" onClick={()=>{setDraft(null);setShowDetails(false);}}>취소</Button>
        <Button type="button" disabled={!editable} onClick={commitDraft}>설정 저장</Button>
      </>:undefined}
    >
      {draft&&<div className="form-stack">
        <LessonParticipants row={draft} teachers={plan.teachers||[]} change={rowChange}/>
        <label>공통시간 이름
          <input disabled={!editable} placeholder="예: 1학년 금요일 공통활동" value={draft.syncKey||''} onChange={e=>rowChange('syncKey',e.target.value)}/>
        </label>
        <p className="tt-caption">서로 다른 수업 배정 행에 같은 이름을 쓰면 해당 수업들이 같은 교시에 배정돼요. 각 행의 주당 시수와 연속수업 길이는 같아야 합니다.</p>
        <div className="form-two">
          <label>첫 묶음 고정 요일
            <select disabled={!editable} value={draft.fixedDay||0} onChange={e=>rowChange('fixedDay',Number(e.target.value))}>
              <option value={0}>자동 선택</option>
              {weekdays.map(({day,label})=><option value={day} key={day}>{label}</option>)}
            </select>
          </label>
          <label>첫 묶음 시작 교시
            <select disabled={!editable} value={draft.fixedPeriod||0} onChange={e=>rowChange('fixedPeriod',Number(e.target.value))}>
              <option value={0}>자동 선택</option>
              {Array.from({length:12},(_,i)=><option value={i+1} key={i}>{i+1}교시</option>)}
            </select>
          </label>
        </div>
      </div>}
    </Drawer>
  </div>;
}
