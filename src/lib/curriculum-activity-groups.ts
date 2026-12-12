/** Keep existing curriculum IDs and reference-hour groups intact. Only the
 * visible activity-group column is split for legacy flat creative catalogues. */
export function creativeActivityGroupLabel(groupName:string,activityName:string):string{
 const normalize=(s:string)=>s.replace(/[\s·⋅ㆍ]/g,"");
 const area=normalize(groupName),name=normalize(activityName);
 const explicit=groupName.replace(/^\s*(?:창의적\s*체험\s*활동|창체)\s*[:：/·-]?\s*/,"").trim();
 if(explicit&&explicit!==groupName)return explicit;
 if(!/^(창의적체험활동|창체)$/.test(area))return groupName;
 if(/^(창의적체험활동|창체)$/.test(name))return "창의적 체험활동";
 if(/동아리|스포츠클럽/.test(name))return "동아리활동";
 if(/자율자치|자치활동/.test(name))return "자율·자치활동";
 if(/자율활동/.test(name))return "자율활동";
 if(/진로/.test(name))return "진로활동";
 if(/봉사/.test(name))return "봉사활동";
 return "기타 활동";
}
export function activityGroupCells<T extends {subject:{name:string}}>(groupName:string,rows:readonly T[],creative:boolean){
 const labels=rows.map(row=>creative?creativeActivityGroupLabel(groupName,row.subject.name):groupName);
 return labels.map((label,index)=>{
  if(index&&labels[index-1]===label)return {label,first:false,span:0};
  let end=index+1;while(end<labels.length&&labels[end]===label)end++;
  return {label,first:true,span:end-index};
 });
}
