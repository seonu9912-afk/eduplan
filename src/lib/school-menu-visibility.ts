export const optionalSchoolMenus = [
  {id:"curriculum",label:"교육과정"},
  {id:"calendar",label:"학사일정"},
  {id:"plans",label:"업무계획"},
  {id:"tasks",label:"나의 할 일"},
  {id:"timetable",label:"시간표"},
  {id:"lesson-operations",label:"수업 운영"},
  {id:"teaching",label:"교수학습·평가계획"},
] as const;
export type OptionalSchoolMenu = typeof optionalSchoolMenus[number]["id"];
const allowed = new Set<string>(optionalSchoolMenus.map(item=>item.id));
export function hiddenSchoolMenus(raw:unknown):OptionalSchoolMenu[]{
  if(!Array.isArray(raw))return [];
  return [...new Set(raw.filter((item):item is OptionalSchoolMenu=>typeof item==="string"&&allowed.has(item)))].sort();
}
export function schoolMenuVisible(raw:unknown,id:string){
  return !hiddenSchoolMenus(raw).some(item=>item===id);
}

/** Home widgets follow presentation settings only, never authorization. */
export function homeModuleVisibility(raw:unknown){
  const hidden=new Set(hiddenSchoolMenus(raw));
  const calendar=!hidden.has("calendar"), plans=!hidden.has("plans");
  return {lessons:!hidden.has("timetable"), calendar, plans, agenda:calendar||plans, tasks:!hidden.has("tasks")};
}
export function homeAgendaEntryVisible(tone:"event"|"work"|"break",visibility:Pick<ReturnType<typeof homeModuleVisibility>,"calendar"|"plans">){
  return tone==="work"?visibility.plans:visibility.calendar;
}
