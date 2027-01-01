import {expect,it} from "vitest";
import {seed,model} from "../../src/lib/lab/planner.js";
import {managementPlan,workbook} from "../../src/lib/lab/planner-sheet";
import {conflicts} from "../../src/lib/lab/timetable";

it("shares class hours across grade tabs and separates N+1",()=>{
 const s=seed(),m=model(s);
 expect(workbook(s,m,1,1).grid.heads[1].slice(3,5)).toEqual(["1반","2반"]);
 s.extra=true;s.rows[2].h[6]=1;
 expect(model(s).pending.filter(u=>u.unlinked)).toHaveLength(1);
 s.rules.push({id:"B",a:["0:0","1:1","2:6"]});
 const u=model(s).units.find(u=>u.club==="B");
 expect(u?.ts).toHaveLength(3);
 expect(u?.gs).toEqual([0,1]);
});
it("keeps linked hours together and rejects a duplicate ID",()=>{
 const s=seed();
 s.rules.push({id:"B",a:["@A","@A"]});
 const m=model(s);
 m.place(m.units[0].id,2,true);
 expect(Object.values(s.plan)).toEqual([2,3]);
 s.rules[1].id="국어";
 expect(()=>model(s)).toThrow(/ID/);
});
it("rejects insufficient teacher time at entry",()=>{
 const before=seed(),s=structuredClone(before);
 s.ban[s.rows[0].t]=Object.fromEntries(model(s).slots.map(k=>[k,1]));
 expect(()=>model(s,before)).toThrow(/부족/);
});
it("solves a full week without creating collisions on publication",()=>{
 const s=seed();model(s).auto();const m=model(s);
 expect(m.pending).toHaveLength(0);
 expect(m.gaps).toEqual([]);
 expect(conflicts(managementPlan(s,m).items).size).toBe(0);
 expect(m.units.every(u=>s.plan[u.id]>=2)).toBe(true);
},20000);
it("reports and invalidates an approved exception",()=>{
 const s=seed(),u=model(s).units[0];
 s.plan[u.id]=2;s.ban[u.ts[0]]={2:2};
 const key=JSON.stringify(model(s).warnings[0]);s.ok[key]=true;
 s.plan[u.id]=3;model(s);
 expect(s.ok[key]).toBeUndefined();
});
