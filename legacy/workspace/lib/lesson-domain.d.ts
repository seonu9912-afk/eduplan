type Policy = {occupies:boolean; credit:number; absence:"replace"|"continue"};
export type Participant = Policy & {teacherId:string; role:"lead"|"co"|"collaborator"|"support"};
type Staff = {teacherId?: string; leadPolicy?:Policy; additionalTeachers?: Participant[]};
type Audience = {scope:"class"|"group"; scopeId:string};
type Split = {bundleId:string; exclusive:boolean; coverage:"full"|"partial"};
type Plan = {groups:{id:string; classIds:string[]}[]; groupSplits?:Record<string,Split>};
type Placed = Staff & Audience & {weekday?:number; date?:string; period?:number; room?:string};
type Identity = {unitId:string; allocationId?:string; blockIndex?:number; blockLength?:number; blockOffset?:number; syncKey?:string};
type Config = {roomCapacities?:Record<string,number>; gradePeriods?:{grade:number;weekday:number;start:number;end:number}[]};
export function lessonParticipants(lesson:Staff):Participant[];
export function occupiedTeachers(lesson:Staff):string[];
export function lessonTarget(plan:Plan,lesson:Audience):{kind:string;classIds:string[];groupId?:string;split?:Split};
export function lessonIdentity(slot:Partial<Identity>&{id:string}):Identity;
export function resourceConflicts<T extends Placed>(plan:Plan,config:Config,slots:T[]):Set<T>;
export function withinGradePeriods(plan:Plan & {classes:{id:string;grade:number}[]},config:Config,lesson:Audience,day:number,period:number):boolean;
export function lessonHours(plan:Plan,lessons:(Placed & {subjectId:string;hours?:number})[]):{
  operations:number; teacherOccupancy:Map<string,number>; teacherCredit:Map<string,number>; classHours:Map<string,number>;
  groupHours:Map<string,number>; classSubjects:Map<string,Map<string,number>>;
};
