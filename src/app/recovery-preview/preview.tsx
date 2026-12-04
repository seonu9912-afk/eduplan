"use client";

import { OperationsPreview } from "./operations-preview";
import { AcademicCalendar } from "@/components/features/academic-calendar";
import { TeachingModule } from "@/components/features/teaching";
import type { Context } from "@/lib/models";
import { CurriculumPreview } from "./curriculum-preview";

export function RecoveryPreview({ context, section }: { context: Context; section: string }) {
  return ["operations","operations-large","operations-legacy","operations-large-legacy"].includes(section) ? <OperationsPreview large={section.includes("-large")} legacy={section.endsWith("-legacy")}/> : section === "curriculum" ? <CurriculumPreview /> : section === "teaching"
    ? <TeachingModule context={context} onDirtyChange={() => {}} />
    : <AcademicCalendar context={context} today="2027-03-04" preview />;
}
