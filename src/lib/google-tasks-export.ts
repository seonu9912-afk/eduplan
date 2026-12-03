import {createHmac,randomBytes,timingSafeEqual,createHash} from "node:crypto";
import {z} from "zod";

export const googleTasksScope="https://www.googleapis.com/auth/tasks";
export const googleTasksCookie="eduplan-google-tasks-export";
export const googleTasksPath="/api/integrations/google-tasks";
const ticketSchema=z.object({user:z.guid(),workspace:z.guid(),year:z.guid(),task:z.guid(),yearNumber:z.number().int().min(1900).max(2200),version:z.number().int().positive(),state:z.string().regex(/^[a-f0-9]{64}$/),verifier:z.string().regex(/^[a-f0-9]{64}$/),expires:z.number().int()});
export type ExportTicket=z.infer<typeof ticketSchema>;
export function googleTasksConfig(){
 const clientId=process.env.GOOGLE_TASKS_CLIENT_ID,secret=process.env.GOOGLE_TASKS_CLIENT_SECRET,uri=process.env.GOOGLE_TASKS_REDIRECT_URI;
 if(!clientId||!secret||!uri)return null;
 try{
  const redirect=new URL(uri);
  if(redirect.pathname!==googleTasksPath+"/callback"||redirect.search||redirect.hash||redirect.username||redirect.password||!(redirect.protocol==="https:"||redirect.protocol==="http:"&&redirect.hostname==="localhost"))return null;
  return {clientId,secret,redirect};
 }catch{return null;}
}
const signature=(body:string,secret:string)=>createHmac("sha256",secret).update("eduplan-google-tasks-export-v1:"+body).digest("base64url");
export function safeEqual(a:string,b:string){const x=Buffer.from(a),y=Buffer.from(b);return x.length===y.length&&timingSafeEqual(x,y);}
export function createExportTicket(input:Omit<ExportTicket,"state"|"verifier"|"expires">,secret:string,now=Date.now()){
 const ticket:ExportTicket={...input,state:randomBytes(32).toString("hex"),verifier:randomBytes(32).toString("hex"),expires:now+600_000};
 const body=Buffer.from(JSON.stringify(ticket)).toString("base64url");
 return {ticket,cookie:body+"."+signature(body,secret)};
}
export function readExportTicket(cookie:string|undefined,secret:string,now=Date.now()):ExportTicket|null{
 if(!cookie||cookie.length>2048)return null;
 const parts=cookie.split(".");if(parts.length!==2||!safeEqual(parts[1],signature(parts[0],secret)))return null;
 try{const parsed=ticketSchema.safeParse(JSON.parse(Buffer.from(parts[0],"base64url").toString("utf8")));return parsed.success&&parsed.data.expires>now?parsed.data:null;}catch{return null;}
}
export function googleAuthorizationUrl(config:NonNullable<ReturnType<typeof googleTasksConfig>>,ticket:ExportTicket){
 const url=new URL("https://accounts.google.com/o/oauth2/v2/auth");
 url.search=new URLSearchParams({client_id:config.clientId,redirect_uri:config.redirect.href,response_type:"code",scope:googleTasksScope,state:ticket.state,code_challenge:createHash("sha256").update(ticket.verifier).digest("base64url"),code_challenge_method:"S256",access_type:"online",prompt:"select_account"}).toString();
 return url;
}
export function googleTaskPayload(task:{title:string;due_date:string|null}){
 const title=task.title.trim();if(!title||title.length>200)throw Error("Invalid task title");
 if(task.due_date&&!z.iso.date().safeParse(task.due_date).success)throw Error("Invalid date");
 return {title,...(task.due_date?{due:task.due_date+"T00:00:00.000Z"}:{}),notes:"EduPlan에서 직접 내보낸 할 일 (자동 동기화되지 않음)"};
}
