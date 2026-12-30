"use client";
import type { Ref } from "react";
import { ContentSkeleton } from "./content-skeleton";
import { Button } from "./button";
import "./workbook-frame.css";

export function WorkbookFrame({host,label,error,address,retry,clear,revision,ready}:{
  host:Ref<HTMLDivElement>;label:string;error:string;address:string;
  retry:()=>void;clear:()=>void;revision:number;ready?:boolean;
}){
  return <div className="curriculum-excel" data-editor="univer">
    {error&&<div className="curriculum-excel-error" role="alert">
      {error}
      <Button size="sm" variant="ghost" onClick={retry}>편집기 다시 열기</Button>
      <Button size="sm" variant="ghost" onClick={clear}>닫기</Button>
    </div>}
    <div className="curriculum-excel-stage" aria-label={label} role="region">
      <div key={revision} ref={host} className="curriculum-excel-host"/>
      {!error&&!ready&&<div className="workbook-pending"><ContentSkeleton label={label+" 여는 중…"} rows={5}/></div>}
    </div>
    <output aria-label="선택 범위" className="curriculum-excel-address">{address}</output>
  </div>;
}
