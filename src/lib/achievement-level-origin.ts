import {z} from "zod";
import {uuid} from "./domain";
export const achievementLevelOriginSchema=z.discriminatedUnion("kind",[
 z.object({kind:z.literal("teacher")}).strict(),
 z.object({kind:z.literal("extracted"),source_sha256:z.string().regex(/^[0-9a-f]{64}$/),title:z.string().min(1).max(500),code:z.string().min(1).max(80),standard_id:uuid,pdf_pages:z.array(z.number().int().positive()).min(1).max(100),page_offset:z.number().int(),original_label:z.string().min(1).max(160),original_description:z.string().min(1).max(10000)}).strict(),
]);
export type AchievementLevelOrigin=z.infer<typeof achievementLevelOriginSchema>;
export function levelOriginStatus(row:{label:string;description:string;standard_id?:string|null;origin?:AchievementLevelOrigin}){
 const o=row.origin;
 if(!o)return "unrecorded";
 if(o.kind==="teacher")return "teacher";
 return row.label===o.original_label&&row.description===o.original_description&&row.standard_id===o.standard_id?"extracted":"adapted";
}
