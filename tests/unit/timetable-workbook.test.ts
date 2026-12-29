import {expect,it} from "vitest";
import {timetableDocumentSchema} from "../../src/lib/timetable-bridge";
import {allocationWorkbook,readAllocationWorkbook} from "../../src/lib/timetable-workbook";

it("round-trips a five-hour allocation with a co-teacher through a real XLSX",async()=>{
  const row={id:"a",scope:"class",scopeId:"c",subjectId:"s",teacherId:"t",room:"",hours:5,block:2,syncKey:"",fixedDay:0,fixedPeriod:0,
    additionalTeachers:[{teacherId:"u",role:"co",occupies:true,credit:0.5,absence:"continue"}]};
  const doc=timetableDocumentSchema.parse({year:2027,weekly:[],overrides:[],dayRules:[],classes:[{id:"c",grade:1,label:"1반"}],groups:[],rooms:[],
    subjects:[{id:"s",label:"수학",kind:"subject"}],teachers:[{id:"t",label:"가"},{id:"u",label:"나"}],timetableConfig:{lessons:[row],periods:{},unavailable:[]}});
  const bytes=new Uint8Array(await allocationWorkbook(doc)).buffer;
  expect(await readAllocationWorkbook(bytes,doc)).toEqual([row]);
  await expect(readAllocationWorkbook(bytes,{...doc,teachers:[]})).rejects.toThrow(/2행/);
});
