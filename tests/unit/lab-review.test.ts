import {expect,it} from "vitest";
import {model,seed} from "../../src/lib/lab/planner.js";
import {reviewSheet,reviewTables} from "../../src/lib/lab/review";

it("keeps linked classes, teacher, group and room views aligned",()=>{
 const s=seed();
 s.roomRules=[{key:"@A",room:"체육관",n:1}];
 const u=model(s).units.find(u=>u.club==="A")!;
 s.plan[u.id]=2;
 const m=model(s);
 const teacher=reviewTables(s,m,"teacher").find(t=>t.name==="백민재")!;
 expect(teacher.cells.get(2)?.text).toContain("1-2");
 expect(teacher.cells.get(2)?.text).toContain("체육관");
 expect(teacher.title).toContain("주 1시수");
 expect(reviewTables(s,m,"group")[0].cells.get(2)?.text).toBe("체육 백민재\n체육관");
 expect(reviewTables(s,m,"club")[0].cells.get(2)?.ids).toEqual([u.id]);
 expect(reviewTables(s,m,"room")[1].cells.get(2)?.text).toContain("백민재");
 expect(reviewSheet(s,teacher).table.rows[2].cells.c1).toBe(teacher.cells.get(2)?.text);
});
it("includes common lessons and weekend periods in exported data",()=>{
 const s=seed();s.nd=7;s.periods=9;s.off[0][128]="동아리";
 const t=reviewTables(s,model(s),"group")[0];
 expect(t.cells.get(0)?.text).toBe("수업없음");
 expect(reviewSheet(s,t).table.rows[8].cells.c7).toBe("동아리");
});
