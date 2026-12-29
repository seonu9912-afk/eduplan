"use client";

import dynamic from "next/dynamic";

const OperationsPreview = dynamic(() => import("./operations-preview").then(m => m.OperationsPreview));
const AcademicCalendar = dynamic(() => import("@/components/features/academic-calendar").then(m => m.AcademicCalendar));
const TeachingModule = dynamic(() => import("@/components/features/teaching").then(m => m.TeachingModule));
import type { Context } from "@/lib/models";
const CurriculumPreview = dynamic(() => import("./curriculum-preview").then(m => m.CurriculumPreview));

export function RecoveryPreview({ context, section }: { context: Context; section: string }) {
  return ["operations","operations-large","operations-legacy","operations-large-legacy"].includes(section) ? <OperationsPreview large={section.includes("-large")} legacy={section.endsWith("-legacy")}/> : section === "curriculum" ? <CurriculumPreview /> : section === "teaching"
    ? <TeachingModule context={context} onDirtyChange={() => {}} />
    : <AcademicCalendar context={context} today="2027-03-04" preview />;
}
