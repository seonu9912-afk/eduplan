import { z } from "zod";

export const coreHeaderKeys = ["school", "grade", "subject", "hours", "teachers"] as const;
export const coreHeaderKey = z.enum(coreHeaderKeys);
export const headerFieldId = z.union([coreHeaderKey, z.uuid().refine(id => id === id.toLowerCase())]);
export const headerFieldSchema = z.object({
  id: headerFieldId,
  label: z.string().trim().min(1).max(30),
  width: z.number().int().min(64).max(480),
}).strict();

export const headerLayoutSchema = z.array(headerFieldSchema).min(1).max(20)
  .refine(fields => new Set(fields.map(field => field.id)).size === fields.length, "중복된 기본 정보 항목입니다.");

export const headerValuesSchema = z.partialRecord(headerFieldId, z.string().trim().max(200))
  .refine(values => Object.keys(values).length <= 50, "기본 정보 항목이 너무 많습니다.")
  .refine(values => values.school === undefined, "학교명은 학교 설정을 따릅니다.")
  .refine(values => values.hours === undefined || values.hours === "" ||
    /^\d{1,5}(?:\.\d{1,2})?$/.test(values.hours) && Number(values.hours) <= 10000,
    "편성 시수는 0~10000 사이로 입력하세요.");

export type TeachingHeaderLayout = z.infer<typeof headerLayoutSchema>;
export type TeachingHeaderValues = z.infer<typeof headerValuesSchema>;
export type CoreHeaderKey = z.infer<typeof coreHeaderKey>;

export const defaultTeachingHeader = (): TeachingHeaderLayout => [
  { id: "school", label: "학교", width: 145 },
  { id: "grade", label: "학년", width: 80 },
  { id: "subject", label: "교과", width: 130 },
  { id: "hours", label: "편성 시수", width: 115 },
  { id: "teachers", label: "지도교사", width: 165 },
];

export function visibleTeachingHeader(
  layout: TeachingHeaderLayout,
  values: TeachingHeaderValues,
  defaults: Record<CoreHeaderKey, string>,
) {
  return layout.map(field => {
    const core = coreHeaderKey.safeParse(field.id);
    const value = (field.id === "school" ? defaults.school : values[field.id]) ??
      (core.success ? defaults[core.data] : "") ?? "";
    return {...field, value};
  });
}

export const printHeaderSchema=z.array(headerFieldSchema.extend({value:z.string().max(400)})).min(1).max(20)
  .refine(fields=>new Set(fields.map(field=>field.id)).size===fields.length);
export type TeachingPrintHeader=z.infer<typeof printHeaderSchema>;
export type TeachingPrintHeaderInput={kind:"ready";fields:TeachingPrintHeader}|{kind:"loading"|"error"};
