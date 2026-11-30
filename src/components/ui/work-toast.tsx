"use client";
import { createContext, useContext, useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { CheckCircle2, X } from "lucide-react";

const WorkToastContext = createContext<((message:string)=>void)|null>(null);
export const useWorkToast = () => useContext(WorkToastContext);

/** Keep confirmed results visible even when an editor closes. Errors remain inline. */
export function WorkToastProvider({children}:{children:ReactNode}) {
 const [toast,setToast]=useState<{id:number;message:string}|null>(null);
 const serial=useRef(0);
 const publish=useCallback((message:string)=>{
   if(message.trim())setToast({id:++serial.current,message});
 },[]);
 useEffect(()=>{
   if(!toast)return;
   const timer=window.setTimeout(()=>setToast(current=>current?.id===toast.id?null:current),4000);
   return ()=>window.clearTimeout(timer);
 },[toast]);
 return <WorkToastContext.Provider value={publish}>
   {children}
   {toast&&<div className="ep-work-toast no-print" key={toast.id}>
     <div role="status" className="ep-work-toast-content"><CheckCircle2 size={18} aria-hidden="true"/><span>{toast.message}</span></div>
     <button type="button" aria-label="작업 알림 닫기" onClick={()=>setToast(null)}><X size={16} aria-hidden="true"/></button>
   </div>}
 </WorkToastContext.Provider>;
}
