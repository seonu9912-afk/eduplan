import {it,expect} from "vitest";
import {totals,bellAt,hourKey,termRange} from "../../src/lib/lab/operations";
import {resources,revise,sample,conflicts,schedule,type Book} from "../../src/lib/lab/timetable";
import {seed} from "../../src/lib/lab/planner.js";

const plan={items:[sample()[0]],roster:resources};
const base:Book={plan,published:plan,weeks:{}};
const week="2027-03-01";
it("counts dated changes only once and keeps shortened lessons",()=>{
 const book=revise(base,{...plan,items:[]},week);
 book.bells={"2027-03-08/0/0":"08:50~09:25"};
 expect(bellAt(book,seed(),"2027-03-08",0,0)).toBe("08:50~09:25");
 const report=totals(book,week,"2027-03-14");
 expect(report.cell("1-1","국어")).toMatchObject({actual:1,base:2,diff:-1});
 book.targets={[hourKey("1-1","국어")]:0};
 expect(totals(book,week,"2027-03-14").cell("1-1","국어").diff).toBe(1);
 expect(termRange(2027,"2")[1]).toBe("2028-02-29");
});
it("respects simultaneous room capacity and weekend dimensions",()=>{
 const items=sample().slice(0,2).map(l=>({...l,room:"강당",slot:47}));
 expect(conflicts(items,{"강당":2}).size).toBe(0);
 expect(conflicts(items,{"강당":1}).size).toBe(2);
 const view=schedule(items,"teacher",44,40,{...resources,dayCount:6,periods:8},week);
 expect(view.grid.heads[0][48]).toContain("토요일");
 expect(view.table.rows[0].cells.p47).toContain("국어");
});
it("preserves a revised week's original and counts co-teaching once",()=>{
 const duplicate={...plan.items[0],id:"co",teacher:"협력교사"};
 const withCo={...plan,items:[plan.items[0],duplicate]};
 const changed=revise({...base,published:withCo},{...plan,items:[duplicate]},week);
 const reset={...changed,published:{...plan,items:[]}};
 expect(totals(reset,week,"2027-03-07").cell("1-1","국어")).toMatchObject({base:1,actual:1,diff:0});
 expect(revise(reset,withCo,week).weeks[week].original).toEqual(withCo);
});
