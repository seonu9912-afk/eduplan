import {NextResponse,type NextRequest} from "next/server";
import {z} from "zod";
import {createClient} from "@/lib/supabase/server";
import {googleTasksConfig,googleTasksCookie,googleTasksPath,googleTasksScope,googleTaskPayload,readExportTicket,safeEqual,type ExportTicket} from "@/lib/google-tasks-export";

const headers={"Cache-Control":"no-store, private","Referrer-Policy":"no-referrer","X-Robots-Tag":"noindex, nofollow"};
const tokenSchema=z.object({access_token:z.string().min(1),scope:z.string(),token_type:z.string()});
type Outcome="success"|"cancelled"|"expired"|"failed"|"uncertain";
function finish(config:NonNullable<ReturnType<typeof googleTasksConfig>>,ticket:ExportTicket|null,result:Outcome){
 const url=new URL(ticket?"/app/"+ticket.workspace+"/tasks":"/app",config.redirect.origin);
 if(ticket){url.searchParams.set("year",String(ticket.yearNumber));url.searchParams.set("task",ticket.task);url.searchParams.set("googleTasks",result);}
 const response=NextResponse.redirect(url,{status:303,headers});
 response.cookies.set(googleTasksCookie,"",{httpOnly:true,secure:config.redirect.protocol==="https:",sameSite:"lax",path:googleTasksPath,maxAge:0});
 return response;
}
export async function GET(request:NextRequest){
 const config=googleTasksConfig();
 if(!config)return new Response("Google Tasks 연동이 설정되지 않았습니다.",{status:503,headers});
 const ticket=readExportTicket(request.cookies.get(googleTasksCookie)?.value,config.secret);
 const query=request.nextUrl.searchParams,state=query.get("state");
 if(!ticket||!state||query.getAll("state").length!==1||!safeEqual(ticket.state,state))return finish(config,null,"expired");
 try{
  const db=await createClient(),auth=await db.auth.getUser();
  if(auth.error||auth.data.user?.id!==ticket.user)return finish(config,null,"expired");
  if(query.has("error"))return finish(config,ticket,"cancelled");
  const code=query.get("code");
  if(!code||query.getAll("code").length!==1||code.length>4096)return finish(config,ticket,"expired");
  // Re-read under RLS: edits, completion, deletion or lost membership
  // during the OAuth round trip must not export stale or unauthorized data.
  const row=await db.from("school_tasks").select("title,due_date").eq("workspace_id",ticket.workspace).eq("academic_year_id",ticket.year).eq("id",ticket.task).eq("owner_id",ticket.user).eq("kind","personal").eq("version",ticket.version).is("source_business_id",null).is("cancelled_at",null).is("completed_at",null).maybeSingle();
  if(row.error||!row.data)return finish(config,ticket,"expired");
  const body=googleTaskPayload(row.data);
  const exchange=await fetch("https://oauth2.googleapis.com/token",{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},body:new URLSearchParams({code,client_id:config.clientId,client_secret:config.secret,redirect_uri:config.redirect.href,grant_type:"authorization_code",code_verifier:ticket.verifier}),cache:"no-store",signal:AbortSignal.timeout(10000)});
  if(!exchange.ok)return finish(config,ticket,"failed");
  const token=tokenSchema.safeParse(await exchange.json());
  if(!token.success||token.data.token_type.toLowerCase()!=="bearer"||!token.data.scope.split(/\s+/).includes(googleTasksScope))return finish(config,ticket,"failed");
  // No refresh token or access token is stored. The write is explicit,
  // and a timeout is never retried automatically (it may have succeeded).
  try{
   const write=await fetch("https://tasks.googleapis.com/tasks/v1/lists/@default/tasks",{method:"POST",headers:{Authorization:"Bearer "+token.data.access_token,"Content-Type":"application/json"},body:JSON.stringify(body),cache:"no-store",signal:AbortSignal.timeout(10000)});
   return finish(config,ticket,write.ok?"success":write.status>=500?"uncertain":"failed");
  }catch{return finish(config,ticket,"uncertain");}
 }catch{return finish(config,ticket,"failed");}
}
