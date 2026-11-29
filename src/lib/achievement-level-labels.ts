export function narrativeLevelKeys(label:string){
 return label.normalize("NFKC").trim().split(/[·･⋅,／/]+/).map(s=>s.trim().replace(/\s+/g," ").toUpperCase()).filter(Boolean);
}
