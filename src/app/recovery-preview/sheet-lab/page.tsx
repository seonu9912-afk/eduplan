import { notFound } from "next/navigation";
import { buildInfo } from "@/lib/build-info";
import { SheetLab } from "./sheet-lab";

export const dynamic = "force-dynamic";

export default function Page() {
  if (buildInfo.deployment !== "preview" && process.env.EDUPLAN_LOCAL_PREVIEW !== "1") notFound();
  return <SheetLab />;
}
