import { LayoutDashboard, CalendarRange, CalendarCheck, CalendarClock, LibraryBig, ClipboardPenLine, ContactRound, SlidersHorizontal, ListTodo, Bell, Menu } from "lucide-react";

/** Shared menu vocabulary: identical destinations use identical icons. */
export const menuIcons = {
  home: LayoutDashboard,
  calendar: CalendarRange,
  plans: CalendarCheck,
  timetable: CalendarClock,
  curriculum: LibraryBig,
  teaching: ClipboardPenLine,
  teachers: ContactRound,
  people: ContactRound,
  settings: SlidersHorizontal,
  tasks: ListTodo,
  notifications: Bell,
  menu: Menu,
} as const;
