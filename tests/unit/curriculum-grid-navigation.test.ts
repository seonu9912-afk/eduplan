import {describe,it,expect} from "vitest";
import {nextGridCell,type GridAddress} from "../../src/lib/curriculum-grid-navigation";
const cell=(section:number,row:number,column:number)=>({section,row,column});
const cells=[cell(0,0,0),cell(0,0,2),cell(0,0,3),cell(0,2,0),cell(0,2,3),cell(0,4,0),cell(1,0,0),cell(1,0,2),cell(1,3,3)];
const move=(current:GridAddress,direction:Parameters<typeof nextGridCell>[2])=>nextGridCell(current,cells,direction);
describe("curriculum grid keyboard movement",()=>{
  it("skips missing or locked cells horizontally and never wraps to a different row",()=>{
    expect(move(cell(0,0,0),"right")).toEqual(cell(0,0,2));
    expect(move(cell(0,0,2),"left")).toEqual(cell(0,0,0));
    expect(move(cell(0,0,3),"right")).toBeUndefined();
  });
  it("keeps the logical column across gaps and merged subject groups",()=>{
    expect(move(cell(0,0,0),"down")).toEqual(cell(0,2,0));
    expect(move(cell(0,4,0),"up")).toEqual(cell(0,2,0));
  });
  it("moves vertically across sections and does not change column",()=>{
    expect(move(cell(0,4,0),"down")).toEqual(cell(1,0,0));
    expect(move(cell(1,0,0),"up")).toEqual(cell(0,4,0));
    expect(move(cell(0,2,3),"down")).toEqual(cell(1,3,3));
    expect(move(cell(1,3,3),"down")).toBeUndefined();
  });
  it("uses the current dynamic column coordinates rather than a fixed term width",()=>{
    const expanded=[cell(0,0,3),cell(0,0,4),cell(0,0,5),cell(0,2,4)];
    expect(nextGridCell(expanded[0],expanded,"right")).toEqual(expanded[1]);
    expect(nextGridCell(expanded[1],expanded,"down")).toEqual(expanded[3]);
  });
});
