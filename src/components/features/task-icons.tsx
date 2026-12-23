"use client";

import {
  Bookmark,
  BookOpen,
  Briefcase,
  CalendarDays,
  ClipboardList,
  FlaskConical,
  Folder,
  GraduationCap,
  ListTodo,
  PenLine,
  Star,
  Users,
  type LucideIcon,
} from "lucide-react";
import type { TaskListIcon } from "@/lib/school-tasks";

export const TASK_LIST_ICON_OPTIONS: readonly {
  id: TaskListIcon;
  label: string;
  icon: LucideIcon;
}[] = [
  { id: "list", label: "목록", icon: ListTodo },
  { id: "book", label: "수업", icon: BookOpen },
  { id: "briefcase", label: "업무", icon: Briefcase },
  { id: "users", label: "학급", icon: Users },
  { id: "flask", label: "연구", icon: FlaskConical },
  { id: "calendar", label: "일정", icon: CalendarDays },
  { id: "folder", label: "자료", icon: Folder },
  { id: "star", label: "중요", icon: Star },
  { id: "pen", label: "기록", icon: PenLine },
  { id: "clipboard", label: "점검", icon: ClipboardList },
  { id: "bookmark", label: "보관", icon: Bookmark },
  { id: "graduation", label: "교육", icon: GraduationCap },
] as const;

export function TaskListIconGlyph({
  icon,
  size = 16,
  className,
}: {
  icon: TaskListIcon;
  size?: number;
  className?: string;
}) {
  switch (icon) {
    case "book":
      return <BookOpen size={size} className={className} aria-hidden="true" />;
    case "briefcase":
      return <Briefcase size={size} className={className} aria-hidden="true" />;
    case "users":
      return <Users size={size} className={className} aria-hidden="true" />;
    case "flask":
      return <FlaskConical size={size} className={className} aria-hidden="true" />;
    case "calendar":
      return <CalendarDays size={size} className={className} aria-hidden="true" />;
    case "folder":
      return <Folder size={size} className={className} aria-hidden="true" />;
    case "star":
      return <Star size={size} className={className} aria-hidden="true" />;
    case "pen":
      return <PenLine size={size} className={className} aria-hidden="true" />;
    case "clipboard":
      return <ClipboardList size={size} className={className} aria-hidden="true" />;
    case "bookmark":
      return <Bookmark size={size} className={className} aria-hidden="true" />;
    case "graduation":
      return <GraduationCap size={size} className={className} aria-hidden="true" />;
    case "list":
    default:
      return <ListTodo size={size} className={className} aria-hidden="true" />;
  }
}
