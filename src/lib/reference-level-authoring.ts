import {hasPrivateGlyph,matchesReference,type LevelSource,type LevelStandard,type SelectedStandard} from "./national-reference";
import {achievementLevelOriginSchema,type AchievementLevelOrigin} from "./achievement-level-origin";
export type LevelRow={label:string;description:string;standard_id?:string|null;origin?:AchievementLevelOrigin};
export function uniqueReferenceStandard(standards:readonly SelectedStandard[],r:LevelStandard,source:LevelSource){
 const matches=standards.filter(s=>matchesReference(s,r,source));
 return matches.length===1?matches[0]:undefined;
}
const levelKeys=(label:string)=>label.normalize("NFC").trim().split(/[·･⋅,\/\s]+/).map(x=>x.trim().toUpperCase()).filter(Boolean);
export function referenceLevelOptions(r:LevelStandard,standardId:string,existing:readonly LevelRow[]){
 const used=new Set(existing.filter(x=>x.standard_id===standardId).flatMap(x=>levelKeys(x.label)));
 const groups=r.groups.map((g,index)=>({index,label:g.levels.join("·"),description:g.description,keys:levelKeys(g.levels.join("·")),pages:g.pdf_pages}));
 return groups.map(g=>{
  const overlap=g.keys.some(k=>used.has(k));
  const duplicate=g.keys.length!==new Set(g.keys).size||groups.some(other=>other.index!==g.index&&other.keys.some(k=>g.keys.includes(k)));
  const invalid=!g.keys.length||!g.description.trim()||g.label.length>160||g.description.length>10000||hasPrivateGlyph(g.description)||hasPrivateGlyph(g.label)||duplicate;
  return {...g,overlap,invalid,eligible:!overlap&&!invalid};
 });
}
export function appendReferenceLevels(r:LevelStandard,source:LevelSource,standards:readonly SelectedStandard[],existing:LevelRow[],selected:readonly number[],maxRows=50):LevelRow[]{
 const s=uniqueReferenceStandard(standards,r,source);
 if(!s)return existing;
 const additions=referenceLevelOptions(r,s.id,existing).filter(g=>g.eligible&&selected.includes(g.index)).flatMap(g=>{const origin=achievementLevelOriginSchema.safeParse({kind:"extracted",source_sha256:source.source.sha256,title:source.source.title,code:r.code,standard_id:s.id,pdf_pages:[...g.pages],page_offset:source.source.pdf_page_offset,original_label:g.label,original_description:g.description});return origin.success?[{label:g.label,description:g.description,standard_id:s.id,origin:origin.data}]:[];});
 if(!additions.length||existing.length+additions.length>maxRows)return existing;
 return [...existing,...additions];
}
