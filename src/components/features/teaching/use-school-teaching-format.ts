"use client";
import { useEffect,useState } from "react";
import { readSchoolTeachingFormat } from "@/app/school-teaching-format-actions";
import type { SchoolTeachingFormat } from "@/lib/school-teaching-format";
export type SchoolFormatState={kind:"loading"}|{kind:"error";message:string}|{kind:"ready";version:number;settings:SchoolTeachingFormat|null};
export function useSchoolTeachingFormat(workspace:string,yearId?:string){
  const scope=workspace+":"+(yearId??"");
  const [loaded,setLoaded]=useState<{scope:string;state:SchoolFormatState}|null>(null);
  const [reload,setReload]=useState(0);
  useEffect(()=>{
    if(!yearId)return;
    let active=true;
    readSchoolTeachingFormat(workspace,yearId).then(result=>{
      if(active)setLoaded({scope,state:result.ok?{kind:"ready",version:result.data.version,settings:result.data.settings}:{kind:"error",message:result.error}});
    }).catch(()=>{if(active)setLoaded({scope,state:{kind:"error",message:"학교 공통 양식을 불러오지 못했습니다."}});});
    return()=>{active=false;};
  },[workspace,yearId,scope,reload]);
  const state:SchoolFormatState=!yearId?{kind:"error",message:"학년도를 확인하세요."}:loaded?.scope===scope?loaded.state:{kind:"loading"};
  const refresh=()=>{setLoaded(null);setReload(n=>n+1);};
  return {state,refresh};
}
