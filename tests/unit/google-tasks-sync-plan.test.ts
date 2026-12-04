import {describe,it,expect} from "vitest";
import {planGoogleTasksSync,type SyncTask,type SyncMapping,type RemoteTask} from "../../src/lib/google-tasks-sync-plan";
const task:SyncTask={id:"local1",title:"수업 자료 정리",dueDate:"2026-12-07",completed:false,version:1};
const mapping:SyncMapping={taskId:"local1",remoteId:"remote1",lastVersion:1,lastCompleted:false};
const remote:RemoteTask={id:"remote1",title:task.title,dueDate:task.dueDate,completed:false,deleted:false};
const base={tasks:[task],mappings:[mapping],remote:[remote],sourceComplete:true,remoteComplete:true,allowCompletionImport:true};
describe("automatic Google Tasks reconciliation",()=>{
 it("creates new unfinished tasks and does not recreate a mapped task",()=>{
  expect(planGoogleTasksSync({...base,mappings:[],remote:[]})).toEqual([{kind:"create",task}]);
  expect(planGoogleTasksSync(base)).toEqual([]);
  expect(planGoogleTasksSync({...base,tasks:[{...task,completed:true}],mappings:[],remote:[]})).toEqual([]);
 });
 it("updates the existing remote ID when a local deadline or title changes",()=>{
  const edited={...task,title:"자료 수정",dueDate:"2026-12-08",version:2};
  expect(planGoogleTasksSync({...base,tasks:[edited]})).toEqual([{kind:"update",task:edited,remoteId:"remote1"}]);
 });
 it("imports completion only with permission and the expected local version",()=>{
  const done={...remote,completed:true};
  expect(planGoogleTasksSync({...base,remote:[done]})).toEqual([{kind:"complete-local",taskId:"local1",expectedVersion:1,completed:true,remoteId:"remote1"}]);
  expect(planGoogleTasksSync({...base,remote:[done],allowCompletionImport:false})).toEqual([{kind:"update",task,remoteId:"remote1"}]);
 });
 it("preserves unrelated remote tasks and deletes only mapped cancelled or removed items",()=>{
  expect(planGoogleTasksSync({...base,tasks:[],remote:[remote,{...remote,id:"unrelated"}]})).toEqual([{kind:"delete",taskId:"local1",remoteId:"remote1"}]);
 });
 it("never deletes or creates from partial snapshots",()=>{
  expect(planGoogleTasksSync({...base,tasks:[],sourceComplete:false})).toEqual([]);
  expect(planGoogleTasksSync({...base,mappings:[],remote:[],remoteComplete:false})).toEqual([]);
 });
 it("does not blindly recreate missing remote tasks or uncertain inserts",()=>{
  expect(planGoogleTasksSync({...base,remote:[]})).toEqual([{kind:"conflict",taskId:"local1",remoteId:"remote1",reason:"missing-remote"}]);
  expect(planGoogleTasksSync({...base,mappings:[],remote:[],uncertainCreates:new Set(["local1"])})).toEqual([{kind:"conflict",taskId:"local1",remoteId:"",reason:"uncertain-create"}]);
 });
 it("rejects ambiguous duplicate identities",()=>{
  expect(()=>planGoogleTasksSync({...base,mappings:[mapping,{...mapping,taskId:"other"}]})).toThrow("Duplicate sync identity");
 });
});
