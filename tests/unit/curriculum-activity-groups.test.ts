import {describe,expect,it} from "vitest";
import {activityGroupCells,creativeActivityGroupLabel} from "../../src/lib/curriculum-activity-groups";
const rows=(names:string[])=>names.map(name=>({subject:{name}}));
describe("curriculum activity display groups",()=>{
 it("shows a separate group and activity even for single creative rows",()=>{
  expect(activityGroupCells("창의적 체험활동",rows(["동아리 활동","자율·자치 활동","진로 활동"]),true)).toEqual([
   {label:"동아리활동",first:true,span:1},{label:"자율·자치활동",first:true,span:1},{label:"진로활동",first:true,span:1}
  ]);
 });
 it("groups adjacent club activities without touching their underlying subject IDs",()=>{
  expect(activityGroupCells("창의적 체험활동",rows(["동아리 활동","학교스포츠클럽","진로활동"]),true)).toEqual([
   {label:"동아리활동",first:true,span:2},{label:"동아리활동",first:false,span:0},{label:"진로활동",first:true,span:1}
  ]);
 });
 it("honours explicit groups and does not infer a category for unknown names",()=>{
  expect(creativeActivityGroupLabel("창의적 체험활동","창의적 체험활동")).toBe("창의적 체험활동");
  expect(creativeActivityGroupLabel("창체: 동아리활동","배드민턴")).toBe("동아리활동");
  expect(creativeActivityGroupLabel("창의적 체험활동","학교 특색 프로그램")).toBe("기타 활동");
  expect(activityGroupCells("예술",rows(["음악","미술"]),false)).toEqual([{label:"예술",first:true,span:2},{label:"예술",first:false,span:0}]);
 });
});
