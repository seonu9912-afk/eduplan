import { notFound } from "next/navigation";
import { buildInfo } from "@/lib/build-info";
import { TeachingEditorLab } from "./teaching-editor-lab";
export const dynamic="force-dynamic";
export default async function Page({searchParams}:{searchParams:Promise<Record<string,string|string[]|undefined>>}){
  if(buildInfo.deployment!=="preview"&&process.env.EDUPLAN_LOCAL_PREVIEW!=="1")notFound();
  const params=await searchParams;
  return <TeachingEditorLab independent={params.independent==="1"}/>;
}
