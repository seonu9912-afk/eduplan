// This check uses only the public, static office map. No school records,
// credentials, cookies, or user-supplied links are sent to external servers.
import { readFileSync } from "node:fs";
import { execFile } from "node:child_process";
import { promisify } from "node:util";

const run = promisify(execFile);
const sql = readFileSync(new URL("../supabase/migrations/20261226020424_regional_school_links.sql", import.meta.url),"utf8");
const rows = [...sql.matchAll(/\('([A-Z]10)','([^']+)','([a-z]+)','([^']+)','([^']+)'\)/g)];
const offices = "sen pen dge ice gen dje use sje goe gwe cbe cne jbe jne gbe gne jje".split(" ");
if (rows.length !== offices.length) throw Error("교육청 매핑 수를 확인하세요.");
const links = rows.flatMap(([,code,name,abbr,evpn,office], i) => {
  const domain = abbr === "gbe" ? "gbe.kr" : abbr + ".go.kr";
  if (code !== "BCDEFGHIJKMNPQRST"[i]+"10" || abbr !== offices[i] ||
      evpn !== "https://evpn."+domain || office !== "https://www."+domain)
    throw Error(code + " 교육청 코드와 기본 도메인을 확인하세요.");
  return ["https://"+abbr+".eduptl.kr", evpn, office].map(url=>({code,name,url}));
});

if (!process.argv.includes("--online")) {
  console.log("교육청 17곳의 정적 주소 51개 형식 확인 완료");
} else {
  // Report redirects separately. Never forward the request to another origin.
  for(let i=0;i<links.length;i+=3) {
    const results=await Promise.all(links.slice(i,i+3).map(async ({url})=>{
      try {
        const {stdout}=await run("curl",["-q","--proto","=https","--silent","--max-time","12",
          "--output","/dev/null","--write-out","%{response_code}",url]);
        return new URL(url).hostname+" · "+stdout;
      } catch {
        return new URL(url).hostname+" · 미확인";
      }
    }));
    console.log("| "+[links[i].code,...results].join(" | ")+" |");
  }
}
