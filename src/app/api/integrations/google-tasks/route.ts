import {NextResponse} from "next/server";
import {z} from "zod";
import {createClient} from "@/lib/supabase/server";
import {createExportTicket,googleAuthorizationUrl,googleTasksConfig,googleTasksCookie,googleTasksPath} from "@/lib/google-tasks-export";

const input=z.object({workspace:z.guid(),year:z.guid(),task:z.guid(),yearNumber:z.coerce.number().int().min(1900).max(2200),version:z.coerce.number().int().positive()});
const headers={"Cache-Control":"no-store, private","Referrer-Policy":"no-referrer","X-Robots-Tag":"noindex, nofollow"};
export async function POST(request:Request){
 const config=googleTasksConfig();
 if(!config)return new Response("Google Tasks 연동이 아직 설정되지 않았습니다.",{status:503,headers});
 if(request.headers.get("origin")!==config.redirect.origin)return new Response("Forbidden",{status:403,headers});
 let parsed;
 try{parsed=input.safeParse(Object.fromEntries(await request.formData()));}catch{return new Response("Bad request",{status:400,headers});}
 if(!parsed.success)return new Response("Bad request",{status:400,headers});
 const v=parsed.data,db=await createClient();
 const auth=await db.auth.getUser(),user=auth.data.user;
 if(auth.error||!user)return new Response("다시 로그인해 주세요.",{status:401,headers});
 const r=await db.from("school_tasks").select("id").eq("workspace_id",v.workspace).eq("academic_year_id",v.year).eq("id",v.task).eq("owner_id",user.id).eq("kind","personal").eq("version",v.version).is("source_business_id",null).is("cancelled_at",null).is("completed_at",null).maybeSingle();
 if(r.error||!r.data)return new Response("내보낼 수 있는 미완료 개인 할 일이 아닙니다.",{status:404,headers});
 const {ticket,cookie}=createExportTicket({...v,user:user.id},config.secret);
 const response=NextResponse.redirect(googleAuthorizationUrl(config,ticket),{status:303,headers});
 response.cookies.set(googleTasksCookie,cookie,{httpOnly:true,secure:config.redirect.protocol==="https:",sameSite:"lax",path:googleTasksPath,maxAge:600});
 return response;
}
