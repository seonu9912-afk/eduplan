"use client";
import {createContext,useContext,useLayoutEffect,useRef,type ReactNode} from "react";
import {createPortal} from "react-dom";
import {Drawer} from "@/components/ui/drawer";

export const TableDataPanelHost=createContext<HTMLElement|null>(null);
export function TableDataPanel({open,onClose,title,description,children}:{open:boolean;onClose:()=>void;title:string;description?:string;children:ReactNode}){
 const host=useContext(TableDataPanelHost);
 const panel=useRef<HTMLElement>(null);
 const closeRef=useRef(onClose);
 useLayoutEffect(()=>{closeRef.current=onClose;},[onClose]);
 useLayoutEffect(()=>{
   if(!open||!host)return;
   const node=panel.current;if(!node)return;
   const previous=document.activeElement instanceof HTMLElement?document.activeElement:null;
   node.querySelector<HTMLElement>("input:not(:disabled),button:not(:disabled)")?.focus({preventScroll:true});
   const key=(e:KeyboardEvent)=>{if(e.key==="Escape"){e.preventDefault();e.stopPropagation();closeRef.current();}};
   node.addEventListener("keydown",key);
   return()=>{node.removeEventListener("keydown",key);if(node.contains(document.activeElement)&&previous?.isConnected)previous.focus({preventScroll:true});};
 },[open,host]);
 if(!open)return null;
 if(!host){
   return <Drawer open={open} onOpenChange={next=>{if(!next)onClose();}} title={title} description={description} size="md" trackFormChanges={false}>
     <div className="dt-data-panel-content">{children}</div>
   </Drawer>;
 }
 return createPortal(<aside ref={panel} className="dt-data-panel" data-dt-sidepanel="" aria-label={title}>
   <header><strong>{title}</strong><button type="button" aria-label={title+" 닫기"} onClick={onClose}>×</button></header>
   {description&&<p className="muted-small">{description}</p>}
   <div className="dt-data-panel-content">{children}</div>
 </aside>,host);
}
