import {defaultCurriculum,normalized} from "./national-reference";
type SearchableStandard={id:string;code:string;content:string;subject:string;school_type:string;curriculum_version:string;grade_band:string;source?:string};
export const searchText=(s:string)=>normalized(s.normalize("NFKC").toLowerCase()).replace(/[\[\](){}]/g,"");
export function matchesStandardQuery(query:string,fields:readonly (string|null|undefined)[]){
 const tokens=query.normalize("NFKC").trim().split(/\s+/).map(searchText).filter(Boolean);
 const haystack=searchText(fields.filter(Boolean).join(" "));
 return tokens.every(token=>haystack.includes(token));
}
export function standardSearchDefaults(school:string,year:number|undefined,grade:number,subject:string){
 return {school,version:defaultCurriculum(school,year,grade),subject,gradeBand:"",query:""};
}
export type StandardSearchFilters=ReturnType<typeof standardSearchDefaults>;
export function registeredStandardSearch<S extends SearchableStandard>(standards:readonly S[],selected:readonly string[],filters:StandardSearchFilters){
 const chosen=new Set(selected);
 const options=standards.filter(s=>!chosen.has(s.id)&&(!filters.school||s.school_type===filters.school)&&(!filters.version||s.curriculum_version===filters.version)&&(!filters.subject||normalized(s.subject)===normalized(filters.subject))&&(!filters.gradeBand||s.grade_band===filters.gradeBand)&&matchesStandardQuery(filters.query,[s.code,s.content,s.subject,s.grade_band,s.curriculum_version,s.school_type,s.source]));
 const byId=new Map(standards.map(s=>[s.id,s]));
 return {selected:[...chosen].map(id=>({id,standard:byId.get(id)})),options:options.sort((a,b)=>a.subject.localeCompare(b.subject,"ko")||a.grade_band.localeCompare(b.grade_band,"ko")||a.code.localeCompare(b.code,"ko",{numeric:true})||a.curriculum_version.localeCompare(b.curriculum_version,"ko")||a.id.localeCompare(b.id))};
}
export function standardFilterValues(values:readonly string[],current:string){
 return [...new Set([...values,current].filter(Boolean))].sort((a,b)=>a.localeCompare(b,"ko",{numeric:true}));
}
