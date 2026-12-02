"use client";
import { useLayoutEffect, useRef } from "react";

/** Preserve the previous navigation position across Next.js page remounts. */
export function MobileNavIndicator({index, count=5, workspaceId, persist}:{
  index:number; count?:number; workspaceId:string; persist:boolean;
}){
  const trackRef=useRef<HTMLSpanElement>(null);
  const barRef=useRef<HTMLSpanElement>(null);
  const mounted=useRef(false);
  useLayoutEffect(()=>{
    const track=trackRef.current,bar=barRef.current,nav=track?.parentElement;
    if(!track||!bar||!nav)return;
    const key="eduplan:mobile-nav:"+workspaceId+":"+count;
    const move=(i:number)=>{bar.style.transform=`translateX(${i*100}%)`;};
    let previous=index;
    if(persist){
      try{
        const saved=sessionStorage.getItem(key);
        if(saved!==null&&/^\d+$/.test(saved)&&Number(saved)<count)previous=Number(saved);
        sessionStorage.setItem(key,String(index));
      }catch{/* Storage unavailable: animate within this mounted navigation only. */}
    }
    let first=0,second=0;
    if(!mounted.current){
      bar.style.transition="none";
      move(previous);
      nav.dataset.navIndicatorReady="true";
      mounted.current=true;
      first=requestAnimationFrame(()=>{
        second=requestAnimationFrame(()=>{
          bar.style.removeProperty("transition");
          move(index);
        });
      });
    }else{
      bar.style.removeProperty("transition");
      move(index);
      nav.dataset.navIndicatorReady="true";
    }
    return ()=>{cancelAnimationFrame(first);cancelAnimationFrame(second);};
  },[index,count,workspaceId,persist]);
  return <span ref={trackRef} className="mobile-nav-indicator-track" aria-hidden="true"><span ref={barRef} className="mobile-nav-indicator-cell" style={{width:`${100/count}%`}}/></span>;
}
