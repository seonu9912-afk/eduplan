"use client";
import {useEffect,type RefObject} from "react";

/** Horizontal overflow establishes a CSS sticky containing block even when it
 * does not scroll vertically. Translate the original table header instead of
 * duplicating it, so controls, column sizing and accessibility stay intact. */
export function usePageStickyTableHeader(ref:RefObject<HTMLTableElement|null>, mode:unknown){
 useEffect(()=>{
  const table=ref.current,head=table?.tHead,wrapper=table?.parentElement;
  if(!table||!head||!wrapper)return;
  let frame=0,offset=0;
  table.setAttribute("data-page-sticky-header","");
  const update=()=>{
   frame=0;
   if(!table.isConnected)return;
   const box=table.getBoundingClientRect();
   const header=head.getBoundingClientRect();
   // Only the page/outer scroll container determines the vertical anchor.
   let top=parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop)||0;
   for(let p=wrapper.parentElement;p&&p!==document.body&&p!==document.documentElement;p=p.parentElement){
    const style=getComputedStyle(p);
    if(/^(auto|scroll)$/.test(style.overflowY)&&p.scrollHeight>p.clientHeight+1){
     top=Math.max(top,p.getBoundingClientRect().top+p.clientTop+(parseFloat(style.scrollPaddingTop)||0));
    }
   }
   const naturalTop=header.top-offset;
   const max=Math.max(0,box.bottom-naturalTop-header.height);
   const next=box.width&&header.height?Math.min(max,Math.max(0,top-naturalTop)):0;
   if(Math.abs(next-offset)>.01){
    offset=next;
    table.style.setProperty("--cv3-page-header-offset",offset+"px");
   }
  };
  const schedule=()=>{if(!frame)frame=requestAnimationFrame(update);};
  const observer=new ResizeObserver(schedule);
  observer.observe(table);observer.observe(head);observer.observe(wrapper);
  window.addEventListener("scroll",schedule,{capture:true,passive:true});
  window.addEventListener("resize",schedule,{passive:true});
  update();
  return ()=>{
   cancelAnimationFrame(frame);observer.disconnect();
   window.removeEventListener("scroll",schedule,true);
   window.removeEventListener("resize",schedule);
   table.removeAttribute("data-page-sticky-header");
   table.style.removeProperty("--cv3-page-header-offset");
  };
 },[ref,mode]);
}

/** Keep frozen left identity columns aligned with their measured auto-layout widths. */
export function useCurriculumFrozenColumns(ref:RefObject<HTMLTableElement|null>, key:unknown){
 useEffect(()=>{
  const table=ref.current;
  const area=table?.querySelector<HTMLElement>("thead :is(.ct-area-head,.cv3-area-head)");
  const group=table?.querySelector<HTMLElement>("thead :is(.ct-group-head,.cv2-group-head)");
  if(!table||!area||!group)return;
  const sync=()=>{
   const areaWidth=area.getBoundingClientRect().width+"px";
   const groupWidth=group.getBoundingClientRect().width+"px";
   table.style.setProperty("--ct-frozen-area-actual",areaWidth);
   table.style.setProperty("--ct-frozen-group-actual",groupWidth);
   table.style.setProperty("--cv3-frozen-area-actual",areaWidth);
   table.style.setProperty("--cv3-frozen-group-actual",groupWidth);
  };
  sync();
  const observer=new ResizeObserver(sync);
  observer.observe(area);observer.observe(group);
  return ()=>observer.disconnect();
 },[ref,key]);
}
