// Pure reconciliation contract. Network, credentials and authorization
// are deliberately owned by the server worker, not by this planner.
export type SyncTask={id:string;title:string;dueDate:string|null;completed:boolean;version:number};
export type SyncMapping={taskId:string;remoteId:string;lastVersion:number;lastCompleted:boolean};
export type RemoteTask={id:string;title:string;dueDate:string|null;completed:boolean;deleted:boolean};
export type SyncCommand=
 | {kind:"create";task:SyncTask}
 | {kind:"update";task:SyncTask;remoteId:string}
 | {kind:"complete-local";taskId:string;expectedVersion:number;completed:boolean;remoteId:string}
 | {kind:"delete";taskId:string;remoteId:string}
 | {kind:"forget";taskId:string;remoteId:string}
 | {kind:"conflict";taskId:string;remoteId:string;reason:"missing-remote"|"uncertain-create"}
 | {kind:"checkpoint";taskId:string;remoteId:string;version:number;completed:boolean};

export function planGoogleTasksSync(input:{
 tasks:readonly SyncTask[];mappings:readonly SyncMapping[];remote:readonly RemoteTask[];
 // A partial/failed fetch is never an authoritative snapshot.
 sourceComplete:boolean;remoteComplete:boolean;allowCompletionImport:boolean;
 uncertainCreates?:ReadonlySet<string>;
}):SyncCommand[]{
 if(!input.sourceComplete||!input.remoteComplete)return [];
 const tasks=new Map(input.tasks.map(t=>[t.id,t]));
 const mappings=new Map(input.mappings.map(m=>[m.taskId,m]));
 const remote=new Map(input.remote.map(r=>[r.id,r]));
 if(tasks.size!==input.tasks.length||mappings.size!==input.mappings.length||remote.size!==input.remote.length||new Set(input.mappings.map(m=>m.remoteId)).size!==input.mappings.length)throw Error("Duplicate sync identity");
 const out:SyncCommand[]=[];
 for(const m of input.mappings){
  const task=tasks.get(m.taskId),r=remote.get(m.remoteId);
  if(!task){out.push({kind:r&&!r.deleted?"delete":"forget",taskId:m.taskId,remoteId:m.remoteId});continue;}
  if(!r||r.deleted){
   // Do not silently recreate something the user deliberately removed.
   out.push({kind:"conflict",taskId:task.id,remoteId:m.remoteId,reason:"missing-remote"});continue;
  }
  const localCompletionChanged=task.completed!==m.lastCompleted;
  const remoteCompletionChanged=r.completed!==m.lastCompleted;
  if(input.allowCompletionImport&&remoteCompletionChanged&&!localCompletionChanged){
   out.push({kind:"complete-local",taskId:task.id,expectedVersion:task.version,completed:r.completed,remoteId:m.remoteId});
   // Re-read local state and reconcile title/date after the CAS write.
   continue;
  }
  if(task.title!==r.title||task.dueDate!==r.dueDate||task.completed!==r.completed){
   out.push({kind:"update",task,remoteId:m.remoteId});
  }else if(task.version!==m.lastVersion||task.completed!==m.lastCompleted){
   out.push({kind:"checkpoint",taskId:task.id,remoteId:m.remoteId,version:task.version,completed:task.completed});
  }
 }
 for(const task of input.tasks){
  if(mappings.has(task.id)||task.completed)continue;
  if(input.uncertainCreates?.has(task.id)){
   out.push({kind:"conflict",taskId:task.id,remoteId:"",reason:"uncertain-create"});continue;
  }
  out.push({kind:"create",task});
 }
 return out;
}
