import {expect,it} from "vitest";
import {bellOptions,intervals} from "../../src/lib/lab/bell-options";
const limits={startMin:"08:40",startMax:"08:40",end:"14:00",lunchMin:"11:45",lunchMax:"12:15",duration:45,rest:10,lunch:60,split:false,shortRest:false,shortLunch:false};
it("moves lunch after fifth period, replacing the break",()=>{
 const [o]=bellOptions(limits,7,"08:40");
 expect(o).toMatchObject({noon:5,am:30,pm:30,rest:10,lunch:60,end:840});
 expect(intervals(o,7).slice(-3)).toEqual(["11:20~11:50","12:50~13:20","13:30~14:00"]);
});
it("does not relax impossible or inverted windows",()=>{
 expect(bellOptions({...limits,end:"12:00"},7,"08:40")).toEqual([]);
 expect(bellOptions({...limits,startMax:"08:35"},7,"08:40")).toEqual([]);
});
it("generates distinct, bounded schedules, including unequal lessons",()=>{
 const a=bellOptions({...limits,end:"14:40",split:true,shortRest:true,shortLunch:true,lunchMin:"11:30",lunchMax:"12:45"},7,"08:40");
 expect(a).toHaveLength(3);
 expect(new Set(a.map(o=>intervals(o,7).join())).size).toBe(3);
 expect(a.some(o=>o.am!==o.pm)).toBe(true);
 for(const o of a)expect(o.end<=880&&o.rest>=5&&o.lunch>=30&&Math.min(o.am,o.pm)>=20).toBe(true);
});
