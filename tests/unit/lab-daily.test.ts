import {expect,it} from "vitest";
import {adjustments,ledger,weekSlots,exclusion} from "../../src/lib/lab/daily";
import {seed,model} from "../../src/lib/lab/planner.js";
import {allocationRows,workbook} from "../../src/lib/lab/planner-sheet";
import {conflicts,resources,type Plan} from "../../src/lib/lab/timetable";
const items=["가","나","다"].map((teacher,slot)=>({teacher,slot,id:teacher,group:"1-1",room:"",club:"",fixed:false,subject:"국어"}));
const plan:Plan={roster:{...resources,teacher:["가","나","다","라"]},items};
const slots=[0,1,2,3];
it("numbers old and new lessons together without touching the source",()=>{
 const m=adjustments(plan,slots,[],["가"]);
 const swap=m.direct(items[0],false).find(a=>a.kind==="교환")!;
 expect(ledger(items,swap.next).map(r=>r.number)).toEqual([1,1]);
 expect(items[0].slot).toBe(0);
 expect(m.direct(items[0],false).some(a=>a.kind==="이동")).toBe(true);
 const cycle=m.alternatives("preserve")[0];
 const diff=ledger(items,cycle.next);
 expect(diff.map(c=>c.number)).toEqual([1,1,1]);
 expect(diff.every(c=>c.kind==="연쇄 교환")).toBe(true);
 expect(conflicts(cycle.next).size).toBe(0);
});
it("excludes blocked teachers, fixed lessons and occupied rooms",()=>{
 const m=adjustments(plan,slots,[exclusion("나",0)],["가"]);
 expect(m.direct(items[0],true).map(c=>c.target!.teacher)).toEqual(["다","라"]);
 expect(m.direct({...items[0],fixed:true},false)).toEqual([]);
 expect(()=>m.apply([{...items[2],room:"강당"}],[{...items[0],slot:2,group:"1-2",room:"강당"}],"보강")).toThrow();
});
it("solves multiple absences together",()=>{
 const m=adjustments(plan,slots,[],["가","나"]);
 const result=m.alternatives("minimal")[0];
 expect(result.next.some(l=>l.teacher==="가"&&l.slot===0||l.teacher==="나"&&l.slot===1)).toBe(false);
 expect(conflicts(result.next).size).toBe(0);
});
it("preserves weekday numbers when skipping Wednesday and adding Sunday",()=>{
 const s=seed();s.nd=7;s.weekdays=[0,1,3,4,6];
 const m=model(s);
 expect(m.slots).not.toContain(40);expect(m.slots).toContain(120);
 expect(workbook(s,m,3,0).grid.heads[0][15]).toBe("목요일");
 expect(weekSlots({...plan,bell:s},"2027-03-01","2027-03-02","2027-03-07")).toContain(42);
});
it("keeps room and fixed lesson references across multiple blank rows",()=>{
 const s=seed();s.roomRules=[{room:"체육관",key:"9:0",n:1}];
 const m=model(s);m.place(m.units.find(u=>u.club==="A")!.id,3,true);
 allocationRows(s,1,3);
 expect(s.rules[0].a).toEqual(["12:0","12:1"]);
 expect(s.roomRules[0].key).toBe("12:0");
 expect(model(s).teachers).not.toContain("");
 expect(s.plan[model(s).units.find(u=>u.club==="A")!.id]).toBe(3);
 const sheet=workbook(s,model(s),1,0),table=structuredClone(sheet.table);
 table.rows[1].cells.c0="새 교사";sheet.update(s,model(s),table);
 expect(s.rows[1].t).toBe("새 교사");
 allocationRows(s,1,3,true);
 expect(s.roomRules[0].key).toBe("9:0");
 expect(s.pins[model(s).units.find(u=>u.club==="A")!.id]).toBe(true);
});
