// An unsupported or incomplete record cannot establish that a subject is unused.
export function subjectIsUsedInDesign(document: unknown, subjectId: string): boolean {
  if (!document || typeof document !== "object" || !("format" in document) ||
    document.format !== "eduplan-curriculum-v2" || !("cells" in document) || !Array.isArray(document.cells))
    return true;
  const id = subjectId.toLowerCase();
  if ("choiceSets" in document && (
    !Array.isArray(document.choiceSets) ||
    document.choiceSets.some(choice => !Array.isArray(choice?.subjectIds) ||
      choice.subjectIds.some((value: unknown) => typeof value !== "string" || value.toLowerCase() === id))
  )) return true;
  return document.cells.some(cell => typeof cell?.subjectId !== "string" ||
    (cell.subjectId.toLowerCase() === id && (
      cell.weekly !== 0 || cell.manual !== 0 ||
      !Array.isArray(cell.adjustments) || cell.adjustments.length > 0
    )));
}

export function subjectIsUsedInSnapshotHours(hours: unknown, subjectId: string): boolean {
  const id = subjectId.toLowerCase();
  return !Array.isArray(hours) || hours.some(row => typeof row?.subject_id !== "string" ||
    (row.subject_id.toLowerCase() === id && row.hours !== 0));
}
