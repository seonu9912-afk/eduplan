"use client";

import { useState } from "react";
import { ContentSkeleton } from "@/components/ui/content-skeleton";
import { menuIcons } from "@/components/ui/menu-icons";
import { BookOpen, CalendarDays, Check, ChevronLeft, ChevronRight, Plus, Printer, Settings2, Users } from "lucide-react";
import { PageToolbar, ToolbarIconGroup, ToolbarIconButton } from "@/components/ui/page-toolbar";
import { ReaderYearPicker, ReaderViewSegment, ReaderMoreMenu } from "@/components/features/reader-controls";
import { MobileNavIndicator } from "@/components/ui/mobile-nav-indicator";
import { ManagementTabs } from "@/components/ui/management-tabs";
import Link from "next/link";
import { Brand } from "@/components/brand";
import { Button } from "@/components/ui/button";
import { Disclosure } from "@/components/ui/disclosure";
import { SearchField } from "@/components/ui/search-field";
import { Confirm, Empty, Field, Modal, Notice, SaveStatus } from "@/components/common";
import { useToast } from "@/components/ui/work-toast";
import { alertDialog, confirmDialog } from "@/components/ui/feedback-dialog";

const examples = ["국어", "수학", "영어", "과학", "사회"];

export function DesignPreview() {
  const toast = useToast();
  const [query, setQuery] = useState("");
  const [toolbarYear, setToolbarYear] = useState(2026);
  const [toolbarView, setToolbarView] = useState<"month" | "week">("month");
  const [toolbarQuery, setToolbarQuery] = useState("");
  const [step, setStep] = useState(1);
  const [mobileIndex,setMobileIndex] = useState(2);
  const [dialog, setDialog] = useState<"form" | "sheet" | "confirm" | null>(null);
  const [pendingDemo, setPendingDemo] = useState(false);
  const [dialogOutcome, setDialogOutcome] = useState("");
  const visible = examples.filter(value => value.includes(query.trim()));
  return <div className="app-shell">
    <header className="app-header"><div className="header-inner"><Brand /><span className="mobile-school-title">디자인 검증</span><div className="header-right"><Link href="/recovery-preview/operations">돌아가기</Link></div></div></header>
    <nav className="main-nav" aria-label="디자인 검증 메뉴"><div className="nav-inner"><span className="nav-item active">공통 UI</span></div></nav>
    <main id="main-content" className="workspace-content" data-surface="wide">
      <div className="page-heading"><div><h1>디자인 시스템</h1><p>가상 자료로 공통 컴포넌트를 확인합니다. 실제 학교 데이터에는 저장하지 않습니다.</p></div></div>
      <div className="form-stack">
        <section className="panel"><div className="panel-heading"><h2>담당 업무 관리</h2></div><div style={{padding:"var(--ui-management-panel-padding)",display:"grid",gap:"var(--ui-management-section-gap)"}}>
          <ManagementTabs label="관리 규격 예시" value={step} onChange={setStep} items={[{id:1,label:"기본 설정",icon:Settings2},{id:2,label:"과목 선택",icon:BookOpen},{id:3,label:"수업 배당",icon:Users},{id:4,label:"일정 편성",icon:CalendarDays},{id:5,label:"편성 점검",icon:Check}]}/>
          <div className="ep-management-workbar"><span className="ep-status" data-tone="warning" role="status">저장 필요</span><div className="heading-actions"><Button onClick={()=>toast.success("저장되었습니다.")}>저장</Button><Disclosure compact label={<span aria-label="더보기">···</span>}><Button variant="outline" onClick={()=>setStep(1)}>처음으로</Button></Disclosure></div></div>
          <p>선택된 단계: {step}</p>
        </div></section>
        <section className="panel"><div className="panel-heading"><h2>공통 툴바</h2></div><div className="reader-surface" style={{padding:"var(--ui-panel-padding)"}}>
          <PageToolbar data-testid="shared-toolbar-preview" mobileSearch="toggle" slots={{
            period:<ReaderYearPicker value={toolbarYear} years={[2025,2026,2027]} label="예시 학년도 선택" onChange={setToolbarYear}/>,
            navigation:<><ToolbarIconButton aria-label="예시 이전 학년도" disabled={toolbarYear<=2025} onClick={()=>setToolbarYear(y=>y-1)}><ChevronLeft/></ToolbarIconButton><ToolbarIconButton aria-label="예시 다음 학년도" disabled={toolbarYear>=2027} onClick={()=>setToolbarYear(y=>y+1)}><ChevronRight/></ToolbarIconButton></>,
            search:<SearchField aria-label="툴바 예시 검색" placeholder="검색" value={toolbarQuery} onValueChange={setToolbarQuery}/>,
            menu:<ReaderViewSegment variant="page" options={[{value:"month",label:"월간"},{value:"week",label:"주간"}] as const} value={toolbarView} onChange={setToolbarView} label="예시 조회 방식"/>,
            icons:<ToolbarIconGroup aria-label="예시 기능 도구"><ToolbarIconButton aria-label="예시 추가" onClick={()=>toast.info("툴바 추가 예시")}><Plus/></ToolbarIconButton><ToolbarIconButton aria-label="예시 인쇄" onClick={()=>toast.info("툴바 인쇄 예시")}><Printer/></ToolbarIconButton></ToolbarIconGroup>,
            actions:<Button onClick={()=>toast.success("저장되었습니다.")}>저장</Button>,
            more:<ReaderMoreMenu label="툴바 예시 더보기">{close=><Button variant="ghost" onClick={()=>{setToolbarQuery("");close();}}>검색 초기화</Button>}</ReaderMoreMenu>,
          }}/>
        </div></section>
        <section className="panel"><div className="panel-heading"><h2>버튼과 상태</h2></div><div style={{padding:"var(--ui-panel-padding)",display:"grid",gap:"var(--ui-space-3)"}}>
          <div className="heading-actions">
            <Button onClick={()=>setDialog("form")}>편집 창 열기</Button>
            <Button variant="outline" onClick={()=>setDialog("sheet")}>상세 조회</Button>
            <Button variant="ghost" onClick={()=>toast.info("안내를 확인했습니다.")}>가벼운 행동</Button>
            <Button variant="destructive" onClick={()=>setDialog("confirm")}>삭제 확인</Button>
            <Button
              loading={pendingDemo}
              onClick={() => {
                setPendingDemo(true);
                window.setTimeout(() => {
                  setPendingDemo(false);
                  toast.success("저장되었습니다.");
                }, 700);
              }}
            >
              처리 중 체험
            </Button>
            <Button disabled>비활성</Button>
          </div>
          <div className="heading-actions"><SaveStatus state="dirty">미저장</SaveStatus><SaveStatus state="saving">저장 중</SaveStatus><SaveStatus state="saved">저장됨</SaveStatus><SaveStatus state="error">저장 실패</SaveStatus></div>
          {dialogOutcome && <Notice message={dialogOutcome} inline />}
        </div></section>
        <section className="panel">
          <div className="panel-heading"><h2>빈 화면과 작업 알림</h2></div>
          <Empty icon={<CalendarDays/>} title="등록된 일정이 없습니다." description="새로운 일정을 등록해 보세요."/>
          <div className="heading-actions" style={{padding:"var(--ui-panel-padding)",flexWrap:"wrap"}}>
            <Button onClick={()=>toast.success("저장되었습니다.")}>성공 토스트</Button>
            <Button variant="outline" onClick={()=>toast.info("변경 사항이 없습니다.")}>안내 토스트</Button>
            <Button variant="outline" onClick={()=>toast.warning("필수 항목을 입력해 주세요.")}>경고 토스트</Button>
            <Button variant="outline" onClick={()=>toast.error("자료를 저장하지 못했습니다.")}>오류 토스트</Button>
            <Button variant="outline" onClick={()=>toast.info("긴 안내 메시지가 표시될 때도 화면 너비를 초과하지 않고 자연스럽게 줄바꿈되어 가독성을 유지합니다.")}>긴 메시지 토스트</Button>
            <Button variant="outline" onClick={async()=>{
              const ok = await confirmDialog({
                title: "변경 사항을 저장하시겠습니까?",
                description: "입력한 내용이 학교 업무계획에 반영됩니다.",
                confirmLabel: "저장",
              });
              setDialogOutcome(ok ? "일반 확인 선택" : "일반 확인 취소");
              if (ok) toast.success("저장되었습니다.");
            }}>일반 확인 팝업</Button>
            <Button variant="destructive" onClick={async()=>{
              const ok = await confirmDialog({
                title: "선택한 일정을 삭제하시겠습니까?",
                description: "삭제한 일정은 되돌릴 수 없습니다.",
                confirmLabel: "삭제",
                tone: "destructive",
              });
              setDialogOutcome(ok ? "삭제 확인 선택" : "삭제 확인 취소");
              if (ok) toast.success("삭제되었습니다.");
            }}>위험 확인 팝업</Button>
            <Button variant="outline" onClick={async()=>{
              await alertDialog({
                title: "주차표를 먼저 저장해 주세요",
                description: "현재 학기의 주차표를 저장한 후 학기를 변경할 수 있습니다.",
              });
              setDialogOutcome("안내 팝업 확인");
            }}>안내 팝업</Button>
          </div>
        </section>
        <section className="panel"><div className="panel-heading"><h2>메뉴 아이콘</h2></div><div className="mobile-menu-tiles" style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(90px,1fr))",gap:"var(--ui-space-3)",padding:"var(--ui-panel-padding)"}}>{[{label:"홈",icon:menuIcons.home},{label:"학사일정",icon:menuIcons.calendar},{label:"업무계획",icon:menuIcons.plans},{label:"시간표",icon:menuIcons.timetable},{label:"교육과정",icon:menuIcons.curriculum},{label:"수업·평가",icon:menuIcons.teaching},{label:"교원관리",icon:menuIcons.teachers},{label:"설정",icon:menuIcons.settings}].map(({label,icon:Icon})=><div key={label} style={{display:"grid",justifyItems:"center",gap:8}}><Icon size={23} aria-hidden="true"/><span>{label}</span></div>)}</div></section>
        <section className="panel"><div className="panel-heading"><h2>로딩 규격</h2></div><div style={{padding:"var(--ui-panel-padding)"}}><ContentSkeleton label="예시 자료 불러오는 중" rows={3}/></div></section>
        <section className="panel"><div className="panel-heading"><h2>목록형 표</h2></div><div className="table-scroll"><table className="ep-list-table" aria-label="예시 교원 명부"><thead><tr><th>교과</th><th>교원</th><th>시수</th></tr></thead><tbody><tr><th>국어</th><td>교사 A</td><td>18</td></tr><tr><th>수학</th><td>교사 B</td><td>16</td></tr><tr><th>영어</th><td>교사 C</td><td>19</td></tr></tbody></table></div></section>
        <section className="panel"><div className="panel-heading"><h2>입력과 검색</h2></div><div className="form-stack" style={{padding:"var(--ui-panel-padding)"}}>
          <Field id="design-title" label="제목" hint="화면 검증을 위한 입력입니다."><input id="design-title" placeholder="제목 입력"/></Field>
          <SearchField aria-label="예시 교과 검색" placeholder="교과 검색" value={query} onValueChange={setQuery}/>
          <p role="status">검색 결과 {visible.length}건</p>
          <ul>{visible.map(value=><li key={value}>{value}</li>)}</ul>
          <Disclosure label="추가 설정"><Field label="비고" id="design-note"><textarea id="design-note"/></Field></Disclosure>
          <div aria-label="접이식 메뉴 모음" style={{display:"grid",gap:"var(--ui-space-1)"}}>
            <Disclosure compact label="교수학습·평가 연계 확인"><p>주차별 수업 계획과 평가계획의 연계 내용을 확인합니다.</p></Disclosure>
            <Disclosure compact label="출력 양식 설정"><Field label="문서 제목" id="design-report-title"><input id="design-report-title" defaultValue="교수학습 및 평가계획"/></Field></Disclosure>
            <Disclosure compact label="평가계획 공통 유의사항"><p>평가 일정과 기준을 확인합니다.</p></Disclosure>
          </div>
        </div></section>
      </div>
      <Modal title="편집 예시" open={dialog==="form"} onOpenChange={open=>{if(!open)setDialog(null);}} description="편집 및 미저장 입력 보호 확인"><Field label="일정명" id="design-event"><input id="design-event"/></Field></Modal>
      <Modal title="상세 조회 예시" presentation="sheet" open={dialog==="sheet"} onOpenChange={open=>{if(!open)setDialog(null);}} description="읽기 전용 상세 정보"><p>가상 일정 · 2026년 11월 30일</p></Modal>
      <Confirm title="삭제 확인 예시" description="실제 자료는 삭제하지 않습니다." open={dialog==="confirm"} onOpenChange={open=>{if(!open)setDialog(null);}} tone="destructive" confirmLabel="삭제" onConfirm={()=>{setDialog(null);toast.success("삭제되었습니다.");}}/>
    </main>
    <nav className="mobile-bottom-nav no-print" aria-label="모바일 디자인 예시">
      <MobileNavIndicator index={mobileIndex} workspaceId="design-preview" persist={false}/>
      {[{label:"홈",icon:menuIcons.home},{label:"학사일정",icon:menuIcons.calendar},{label:"업무계획",icon:menuIcons.plans},{label:"시간표",icon:menuIcons.timetable},{label:"전체 메뉴",icon:menuIcons.menu}].map(({label,icon:Icon},i)=><button key={label} type="button" aria-current={mobileIndex===i?"page":undefined} onClick={()=>setMobileIndex(i)}><Icon aria-hidden="true"/><span>{label}</span></button>)}
    </nav>
  </div>;
}
