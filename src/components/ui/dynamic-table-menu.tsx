"use client";
import {useLayoutEffect,useRef,type ReactNode} from "react";
import {createPortal} from "react-dom";

export type TableMenuPosition={x:number;y:number;anchor?:HTMLElement};
export function TableMenu({position,label,onClose,children}:{position:TableMenuPosition;label:string;onClose:()=>void;children:ReactNode}){
 const ref=useRef<HTMLDivElement>(null);
 const closeRef=useRef(onClose);
 useLayoutEffect(()=>{closeRef.current=onClose;},[onClose]);
 useLayoutEffect(()=>{
  const node=ref.current;if(!node)return;
  const place=()=>{const r=node.getBoundingClientRect();node.style.left=Math.max(8,Math.min(position.x,window.innerWidth-r.width-8))+"px";node.style.top=Math.max(8,Math.min(position.y,window.innerHeight-r.height-8))+"px";};
  place();
  const origin=position.anchor??(document.activeElement instanceof HTMLElement?document.activeElement:null);
  node.querySelector<HTMLButtonElement>("button:not(:disabled)")?.focus({preventScroll:true});
  const outside=(e:PointerEvent)=>{if(e.target instanceof Node&&!node.contains(e.target)&&!position.anchor?.contains(e.target))closeRef.current();};
  const keys=(e:KeyboardEvent)=>{
   if(e.key==="Escape"){e.preventDefault();e.stopPropagation();closeRef.current();origin?.focus({preventScroll:true});return;}
   if(!["ArrowUp","ArrowDown","Home","End"].includes(e.key))return;
   const buttons=Array.from(node.querySelectorAll<HTMLButtonElement>("button:not(:disabled)")).filter(b=>b.getClientRects().length);
   if(!buttons.length)return;
   e.preventDefault();e.stopPropagation();const index=buttons.indexOf(document.activeElement as HTMLButtonElement);
   buttons[e.key==="Home"?0:e.key==="End"?buttons.length-1:(index+(e.key==="ArrowDown"?1:-1)+buttons.length)%buttons.length]?.focus({preventScroll:true});
  };
  document.addEventListener("pointerdown",outside,true);node.addEventListener("keydown",keys);
  const observer=new ResizeObserver(place);observer.observe(node);
  window.addEventListener("resize",place);
  return()=>{document.removeEventListener("pointerdown",outside,true);node.removeEventListener("keydown",keys);observer.disconnect();window.removeEventListener("resize",place);};
 },[position.x,position.y,position.anchor]);
 return createPortal(<div ref={ref} className="dt-popup-menu" data-dt-menu="" role="group" aria-label={label} style={{left:position.x,top:position.y}}>{children}</div>,document.body);
}
