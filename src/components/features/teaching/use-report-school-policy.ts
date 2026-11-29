"use client";
import { useEffect, useState } from "react";
import { readSchoolAssessmentPolicy } from "@/app/school-assessment-policy-actions";
import type { ReportPolicy } from "@/lib/teaching-report";

export function useReportSchoolPolicy(workspace: string, yearId?: string) {
  const scope = workspace + ":" + (yearId ?? "");
  const [loaded, setLoaded] = useState<{scope:string;input:ReportPolicy} | null>(null);
  const [reload,setReload] = useState(0);
  useEffect(()=>{
    if(!yearId)return;
    let active=true;
    readSchoolAssessmentPolicy(workspace,yearId).then(result=>{
      if(active)setLoaded({scope,input:result.ok?{kind:"ready",version:result.data.version,policy:result.data.policy}:{kind:"error"}});
    }).catch(()=>{if(active)setLoaded({scope,input:{kind:"error"}});});
    return ()=>{active=false;};
  },[workspace,yearId,scope,reload]);
  const policyInput: ReportPolicy = !yearId ? {kind:"error"} : loaded?.scope===scope ? loaded.input : {kind:"loading"};
  const refreshPolicy = () => {setLoaded(null);setReload(n=>n+1);};
  return {policyInput,refreshPolicy};
}
