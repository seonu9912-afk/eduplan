import {expect,it} from "vitest";
import {automatic,canConfirm,confirmWeeks,saveWeeks,weekLedger} from "../../src/lib/lab/week-adjustments";
import {currentPlan,shift,type Book,type Plan} from "../../src/lib/lab/timetable";
import {exclusion} from "../../src/lib/lab/daily";
import {lessonMarks} from "../../src/lib/lab/marks";
const first="2027-03-01",second=shift(first,7),third=shift(first,14),last=shift(first,27);
const plan:Plan={roster:{periods:1,dayCount:1,teacher:["A","B"],group:["1-1"],room:[],club:[]},
 items:[{id:"L",teacher:"A",group:"1-1",subject:"국어",room:"",club:"",slot:0,fixed:false}]};
const empty={original:plan,items:[]};
const base:Book={plan,published:plan,weeks:{},excluded:{[first]:[exclusion("B",0)]}};
const run=(b:Book,end=last)=>automatic(b,first,first,end,["L"],[exclusion("A",0)]);
it("stops at the first complete week and respects two-week and semester boundaries",()=>{
 expect(Object.keys(run({...base,excluded:{}})[0].weeks!)).toEqual([first]);
 const b={...base,weeks:{[second]:empty,[third]:empty}};
 expect(Object.keys(run(b)[0].weeks!)).toEqual([first,second]);
 expect(run(b,first)).toEqual([]);
 expect(run({...base,weeks:{[shift(first,21)]:empty}})).toEqual([]);
});
it("retains origin identities across repeated IDs and applies both dates only on request",()=>{
 const book={...base,weeks:{[third]:empty}};
 const [proposal]=run(book);
 expect(currentPlan(book,first)?.items).toHaveLength(1);
 expect(Object.keys(proposal.weeks!)).toEqual([first,third]);
 const next=saveWeeks(book,first,proposal.weeks!,[exclusion("A",0)]);
 expect(currentPlan(next,first)?.items).toHaveLength(0);
 expect(currentPlan(next,third)?.items).toHaveLength(1);
 expect(weekLedger(next,first).find(c=>c.a?.slot===0)?.b?.slot).toBe(14);
 expect(weekLedger(next,third).find(c=>c.a?.slot===-14)?.b?.slot).toBe(0);
 const confirmed=confirmWeeks(next,third);
 expect(confirmed.confirmed).toEqual({[first]:true,[third]:true});
 expect(confirmed.batches).toHaveLength(2);
 expect(canConfirm({...next,excluded:{[third]:[exclusion("A",0)]}},first)).toBe(false);
});
it("checks dated exclusions and prohibits fixed sources",()=>{
 expect(run({...base,weeks:{[third]:empty},excluded:{...base.excluded,[third]:[exclusion("A",0)]}})).toEqual([]);
 expect(run({...base,published:{...plan,items:[{...plan.items[0],fixed:true}]},weeks:{[second]:empty}})).toEqual([]);
});
it("distinguishes grouped, parallel and co-taught lessons even with a ban",()=>{
 const a={...plan.items[0],link:"g"};
 const marks=(b:typeof a)=>lessonMarks([a],new Map([["g",[a,b]]]),["A"],()=>1);
 expect(marks({...a,group:"1-2"})).toEqual(["합","금"]);
 expect(marks({...a,teacher:"B"})).toEqual(["복","금"]);
 expect(marks({...a,teacher:"B",extra:true})).toEqual(["동","금"]);
});
it("honors saved restrictions and falls back to semester conditions for older plans",async()=>{
 const semester=(await import("../../src/lib/lab/planner.js")).seed();
 semester.ban={A:{0:1},B:{0:1}};
 const book={...base,semester,weeks:{[second]:empty},excluded:{}};
 expect(run(book)).toEqual([]);
 expect(Object.keys(run({...book,published:{...plan,ban:{}}})[0].weeks!)).toEqual([first]);
 expect(currentPlan(book,second)?.ban).toEqual(semester.ban);
 expect(plan.ban).toBeUndefined();
});
