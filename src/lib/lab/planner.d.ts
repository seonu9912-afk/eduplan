import type {LabTable} from "./staff";
export const groups:string[],days:string[];
export type Semester={
 start:string;duration:number;rest:number;lunch:number;periods:number;nd:number;weekdays?:number[];noon:number[];
 times:Record<string,string>;off:Record<number,string>[];extra:boolean;cols:number;
 rows:{t:string;s:string;h:number[];memo:string;area?:string}[];
 rules:{id:string;a:string[]}[];rooms:[string,number][];roomRules:{key:string;room:string;n:number}[];
 similar:string[][];limits:number[];ban:Record<string,Record<number,number>>;
 flexRoom?:Record<string,boolean>;plan:Record<string,number>;manual:Record<string,boolean>;pins:Record<string,boolean>;ok:Record<string,boolean>;
 notes?:Record<string,Record<string,string|number>>;
 styles:Record<string,Partial<LabTable>>;closed:Record<string,boolean>;
};
export type Unit={id:string;block:string;n:number;title:string;club:string;ts:string[];gs:number[];ss:string[];raw:string[];rooms:string[];color:string;unlinked:boolean;src:[number,number][]};
export function schoolDays(s:Pick<Semester,"nd"|"weekdays">):number[];
export function seed():Semester;
export function model(s:Semester,before?:Semester):{
 units:Unit[];pending:Unit[];slots:number[];warnings:string[][];teachers:string[];gaps:[string,number][];
 classSum:(g:number)=>number;amount:(g:number)=>number;options:Record<string,string>;
 results:Record<string,{text:string}|null>;resolve:(text:string)=>string;nextRule:(a?:string[])=>void;
 roomUnits:(k:string)=>Unit[];auto:(full?:boolean,keep?:boolean)=>void;
 place:(id:string,k:number,pin?:boolean)=>void;release:(id:string)=>void;
 desc:(u:Unit)=>string;gg:(g:number)=>string;label:(k:number)=>string;
};
export type Model=ReturnType<typeof model>;
