"use client";
import {useSyncExternalStore} from "react";
const compactQuery="(max-width: 767px)";
const subscribe=(notify:()=>void)=>{const media=window.matchMedia(compactQuery);media.addEventListener("change",notify);return()=>media.removeEventListener("change",notify);};
const snapshot=()=>window.matchMedia(compactQuery).matches;
const serverSnapshot=():boolean|null=>null;
export function useCompactWorkspace(){return useSyncExternalStore<boolean|null>(subscribe,snapshot,serverSnapshot);}
export function desktopOnlyWorkspace(section:string,management=false,teachingManage=false){
  return section==="settings" || (management&&["curriculum","calendar","timetable"].includes(section)) || (section==="teaching"&&teachingManage);
}
export function mobileWorkspaceMenuVisible(section:string,assigned=false){
  return !desktopOnlyWorkspace(section,assigned,assigned);
}
