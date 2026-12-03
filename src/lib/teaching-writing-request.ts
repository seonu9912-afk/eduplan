import {z} from "zod";
export const teachingRequestInput=z.object({semester:z.union([z.literal(1),z.literal(2)]),templateId:z.uuid(),sourceVersion:z.number().int().positive(),title:z.string().trim().min(1).max(160),deadline:z.union([z.iso.date(),z.null()]),note:z.string().max(3000)}).strict();
export const teachingRequestSchema=teachingRequestInput.extend({id:z.uuid(),publishedAt:z.string()});
export type TeachingWritingRequest=z.infer<typeof teachingRequestSchema>;
