"use client";
import { useSyncExternalStore } from "react";

const changed="eduplan:reader-preference";
const fallback=new Map<string,string>();
function subscribe(notify:()=>void){
  window.addEventListener("storage",notify);
  window.addEventListener(changed,notify);
  return ()=>{window.removeEventListener("storage",notify);window.removeEventListener(changed,notify);};
}
/** Device-local display preferences, isolated per account and school. */
export function useReaderPreference<T extends string>(workspaceId:string,userId:string,name:string,choices:readonly T[],defaultValue:T){
  const key=`eduplan:reader:${workspaceId}:${userId}:${name}`;
  const value=useSyncExternalStore(subscribe,()=>{
    let raw:string|null= fallback.get(key)??null;
    if(!fallback.has(key))try{raw=localStorage.getItem(key);}catch{/* Storage may be disabled. */}
    return choices.find(choice=>choice===raw)??defaultValue;
  },()=>defaultValue);
  function setValue(next:T){
    if(!choices.includes(next))return;
    try{localStorage.setItem(key,next);fallback.delete(key);}catch{fallback.set(key,next);}
    window.dispatchEvent(new Event(changed));
  }
  return [value,setValue] as const;
}
