import {ChevronDown,ChevronUp,WandSparkles,ArrowRightLeft,CalendarClock,Pin,UsersRound,UserRound,ArrowRight,Plus} from "lucide-react";
import type {ReactNode} from "react";

export function RibbonTabs({children,folded,toggle}:{children:ReactNode;folded:boolean;toggle:()=>void}){
 return <div className="lab-tab-line">{children}<button type="button" aria-expanded={!folded} aria-label={folded?"리본 펼치기":"리본 접기"} onClick={toggle}>{folded?<ChevronDown size={16}/>:<ChevronUp size={16}/>}</button></div>;
}
export function SheetMark({kind}:{kind:"N+1"|"자동 조정"|"교환"|"보결"|"고정"|"미배치"|"일반 배당"|"복수 교사"|"합반"}){
 const Mark=kind==="자동 조정"?WandSparkles:kind==="교환"?ArrowRightLeft:kind==="미배치"?CalendarClock:kind==="고정"?Pin:Plus;
 return <svg aria-hidden viewBox="0 0 64 64" width="24" height="24" fill="none" stroke="none">
 {kind==="복수 교사"?<UsersRound width="64" height="64" color="#0965d8"/>:kind==="합반"?<>
 <rect x="4" y="6" width="39" height="39" rx="6" fill="#cde6ff" stroke="#0965d8" strokeWidth="4"/><rect x="21" y="20" width="40" height="40" rx="6" fill="#0965d8"/><Plus x="25" y="24" width="32" height="32" color="white"/></>:kind==="보결"?<>
 <UserRound x="-2" width="38" height="52" color="#64748b"/><UserRound x="26" y="12" width="40" height="52" color="#0965d8"/><ArrowRight x="20" y="36" width="22" height="22" color="#0965d8"/></>:<>
 <rect x="4" y="5" width="46" height="44" rx="8" fill="#eaf4ff"/>
 <path d="M4 13Q4 5 12 5H42Q50 5 50 13V17H4Z" fill="#a4cbf7"/>
 <path d="M4 17H50 M4 25H50 M4 34H50 M17 17V49 M34 17V49" stroke="#8ab9ef" strokeWidth="2.3"/>
 <rect x="4" y="5" width="46" height="44" rx="8" stroke="#0965d8" strokeWidth="4.5"/>
 {kind==="N+1"?<><rect x="21" y="28" width="40" height="24" rx="9" fill="#0064e6"/><text x="41" y="45.5" fontSize="16" textAnchor="middle" fontWeight="900" fill="white">N+1</text></>:<>
 <rect x="26" y="24" width="38" height="40" rx="9" fill="white"/><Mark x="26" y="24" width="38" height="38" strokeWidth={2.7} color="#0965d8"/></>}
 </>}
 </svg>;
}
