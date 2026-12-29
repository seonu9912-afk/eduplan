"use client";
import Link from "next/link";
import { CircleAlert, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
export default function ErrorPage({ reset }: { reset: () => void }) {
 return <main id="main-content" className="error-page ep-error-page">
   <span className="ep-error-icon"><CircleAlert size={26} aria-hidden="true"/></span>
   <h1>자료를 불러오지 못했어요</h1>
   <p>네트워크 연결을 확인하고 다시 시도해 주세요. 계속 문제가 발생하면 다시 로그인해 주세요.</p>
   <div className="ep-error-actions"><Button onClick={reset}><RefreshCw size={16}/>다시 시도</Button><Button asChild variant="outline"><Link href="/login">로그인으로 이동</Link></Button></div>
 </main>;
}
