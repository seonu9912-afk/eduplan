import {expect,it} from "vitest";
import {seed,model} from "../../src/lib/lab/planner.js";
import {managementPlan,workbook} from "../../src/lib/lab/planner-sheet";
import {conflicts} from "../../src/lib/lab/timetable";

it("shares class hours across grade tabs and separates N+1",()=>{
 const s=seed(),m=model(s);
 expect(workbook(s,m,1,1).grid.heads[1].slice(2,4)).toEqual(["1반","2반"]);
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
it("preserves hidden grade columns and linked IDs when editing the workbook",()=>{
 const s=seed();s.rules.push({id:"B",a:["@A","@A"]});
 const m=model(s),sheet=workbook(s,m,2,0),next=structuredClone(sheet.table);
 next.rows[0].cells.c0="체육합반";sheet.update(s,m,next);
 expect(s.rules[1].a.filter(Boolean)).toEqual(["@체육합반","@체육합반"]);
 const grade=workbook(s,model(s),1,1),copy=structuredClone(grade.table);
 copy.rows[0].cells.c2=3;grade.update(s,model(s),copy);
 expect(s.rows[0].h.slice(0,6)).toEqual([3,0,4,0,4,0]);
});
it("does not silently drop nonstandard periods when transferring a plan",()=>{
 const s=seed();s.nd=6;
 expect(managementPlan(s,model(s)).roster.dayCount).toBe(6);
});

it("edits capacities separately and creates a room from the next header",()=>{
 const s=seed(),m=model(s),sheet=workbook(s,m,2,1),next=structuredClone(sheet.table);
 expect(sheet.grid.heads).toHaveLength(0);
 next.rows[1].cells.c1=3;
 next.rows[0].cells.c10="정보실";
 next.rows[4].cells.c10=m.options["0:0"];
 sheet.update(s,m,next);
 expect(s.rooms[0][1]).toBe(3);
 expect(s.rooms.at(-1)).toEqual(["정보실",1]);
 expect(s.roomRules[0]).toEqual({room:"정보실",key:"0:0",n:4});
});
it("stores scratch edits without changing allocation",()=>{
 const s=seed(),m=model(s),sheet=workbook(s,m,1,0),next=structuredClone(sheet.table);
 next.rows[35].cells.c2="메모";
 sheet.update(s,m,next);
 expect(workbook(s,model(s),1,0).table.rows[35].cells.c2).toBe("메모");
 expect(s.rows).toEqual(seed().rows);
});

it("highlights extra classes and teacher totals and merges adjacent teacher rows",()=>{
 const s=seed();s.extra=true;
 s.rows[1].t=s.rows[0].t;s.rows[1].s="독서";
 for(const tab of [0,1,2,3]){
  const {grid,table}=workbook(s,model(s),1,tab);
  const col=grid.heads[0].indexOf("교사계");
  expect(grid.heads[0][col-1]).toBe("과목계");
  expect(table.rows[0].cells["c"+col]).toBe(24);
  expect(grid.style(2,col).bl).toBe(1);
  for(const j of [0,col])expect(grid.spans).toContainEqual({startRow:2,endRow:3,startColumn:j,endColumn:j});
  expect(grid.style(2,4).bg).not.toEqual(grid.style(2,3).bg);
 }
});
it("offers only completed preceding IDs and skips room capacities",()=>{
 const s=seed();s.rules.push({id:"B",a:[]});
 const m=model(s),lists=workbook(s,m,2,0).grid.lists!;
 expect(lists[0].choices).not.toContain("A");
 expect(lists.find(l=>l.row===1)?.choices).toContain("A");
 expect(workbook(s,m,2,1).grid.lists?.every(l=>l.row===4&&l.col%2===0)).toBe(true);
 expect(workbook(s,m,2,2).grid.lists?.[0].choices).toContain("국어");
});
