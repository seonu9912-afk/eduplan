"use client";
import Link from "next/link";
import { CircleAlert, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
export default function ErrorPage({ reset }: { reset: () => void }) {
 return <main id="main-content" className="error-page ep-error-page">
   <span className="ep-error-icon"><CircleAlert size={26} aria-hidden="true"/></span>
   <h1>화면을 열지 못했어요</h1>
   <p>다시 시도해도 열리지 않으면 사용 중인 메뉴와 마지막 작업을 관리자에게 알려 주세요.</p>
   <div className="ep-error-actions"><Button onClick={reset}><RefreshCw size={16}/>다시 시도</Button><Button asChild variant="outline"><Link href="/login">로그인으로 이동</Link></Button></div>
 </main>;
}
