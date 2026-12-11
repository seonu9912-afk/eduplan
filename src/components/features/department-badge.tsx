import { departmentBadgeInfo, scheduleEventDepartments } from "@/lib/department-badge";
import "./department-badge.css";

export function DepartmentBadge({ department, multiple=false }: { department?: string; multiple?:boolean }) {
  const values=multiple?scheduleEventDepartments(department):[department];
  return <>{(values.length?values:[undefined]).map(value=>{const badge=departmentBadgeInfo(value);return <span key={badge.name} className="schedule-department-badge" data-color={badge.color} title={badge.name} aria-label={badge.name}>{badge.short}</span>;})}</>;
}
