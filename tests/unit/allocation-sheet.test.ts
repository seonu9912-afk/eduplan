import { expect, it } from "vitest";
import { allocations, composeActivities } from "../../src/lib/allocation-sheet";
import { lessonHours } from "../../legacy/workspace/lib/lesson-domain.js";

for (const count of [6,45]) it("keeps a single extra column and independent rows for "+count+" classes",()=>{
  const classes=Array.from({length:count},(_,i)=>({id:String(i),grade:1,label:"1-"+(i+1)}));
  const grid=allocations({classes,teachers:[{id:"t",label:"교사"}],subjects:[{id:"s",label:"과학",kind:"교과"}]});
  const table=grid.sheet(["a","b"].map(id=>({id,cells:{teacher:["교사"],subject:["과학"],"class-0":3,extra:2}})));
  expect(table.columns).toHaveLength(count+5);
  expect(table.columns.slice(-2).map(x=>x.name)).toEqual(["N+1","계"]);
  expect(table.rows[0].cells.total).toBe(5);
  expect(new Set(grid.decode(table).regular.map(l=>l.id)).size).toBe(2);
});

for(const size of [3,4]) it("counts each original class once in a "+size+"-group bundle",()=>{
  const items=Array.from({length:size},(_,i)=>({id:String(i),teacherId:"t"+i,subjectId:"s",short:"",hours:2}));
  const bundle=composeActivities(items,["1-1","2-1"],"u");
  expect(bundle.groups[0].label.startsWith("N+"+(size-2))).toBe(true);
  const {teacherCredit,classHours}=lessonHours(bundle,bundle.lessons);
  expect([...classHours.values()]).toEqual([2,2]);
  expect([...teacherCredit.values()].reduce((a,b)=>a+b,0)).toBe(size*2);
  expect(()=>composeActivities([...items,items[0]],["1-1","2-1"],"v")).toThrow();
});
