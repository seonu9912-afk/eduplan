// Prepare a separate, unlinked local Supabase project. No seed, linked project
// metadata, backups, school records, auth exports or environment files are copied.
import {mkdtempSync,mkdirSync,readFileSync,writeFileSync,copyFileSync,readdirSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {fileURLToPath} from "node:url";
import {execFileSync} from "node:child_process";

const root=fileURLToPath(new URL("../",import.meta.url));
if(process.argv.slice(2).some(v=>v!=="--prepare"))throw Error("Only --prepare is supported.");
execFileSync(process.execPath,["scripts/check-migrations.mjs"],{cwd:root,stdio:"inherit"});
const cwd=mkdtempSync(join(tmpdir(),"eduplan-rebuild-"));
const db=join(cwd,"supabase");
const migrations=join(db,"migrations");
mkdirSync(migrations,{recursive:true});
const source=join(root,"supabase");
const files=readdirSync(join(source,"migrations")).filter(f=>/^\d+_.+\.sql$/.test(f)).sort();
if(!files.length)throw Error("Missing migration history.");
const id="eduplan-rebuild-"+cwd.slice(-6).toLowerCase();
const config=readFileSync(join(source,"config.toml"),"utf8")
  .replace(/^project_id = .+$/m,'project_id = "'+id+'"')
  .replace(/\[db.seed\][^[]+sql_paths = .*$/m,"[db.seed]\nenabled = false\nsql_paths = []")
  .replace(/^(\w*port = )5432(\d)$/gm,(_,prefix,digit)=>prefix+"5532"+digit)
  .replace('inspector_port = 8083','inspector_port = 8183');
if(!config.includes("[db.seed]\nenabled = false")||!config.includes("port = 55322")||
   !config.includes('project_id = "'+id+'"'))throw Error("Local configuration changed.");
writeFileSync(join(db,"config.toml"),config);
for(const f of files)copyFileSync(join(source,"migrations",f),join(migrations,f));
console.log("Isolated local project",cwd,"with",files.length,"schema migrations.");
if(!process.argv.includes("--prepare")){
  // Only a local Docker engine is supported. No caller-supplied endpoint.
  const env={PATH:process.env.PATH,HOME:process.env.HOME,DOCKER_HOST:"unix:///var/run/docker.sock"};
  for(const command of ["docker","supabase","psql"])execFileSync(command,["--version"],{env,cwd,stdio:"ignore"});
  execFileSync("supabase",["start"],{env,cwd,stdio:"ignore"});
  const sql=readFileSync(join(root,"scripts/verify-empty-workspace.sql"),"utf8");
  execFileSync("psql",["-X","--no-password","-v","ON_ERROR_STOP=1","-h","127.0.0.1","-p","55322","-U","postgres","-d","postgres"],
    {cwd,env:{...env,PGPASSWORD:"postgres"},input:sql,stdio:["pipe","inherit","inherit"]});
}
