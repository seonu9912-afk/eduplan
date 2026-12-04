// Middle-school curriculum display order; unknown school electives follow core subjects.
const subjectOrder = ["국어","사회","역사","도덕","수학","과학","기술·가정","정보","체육","음악","미술","영어","한문","생활 외국어","진로와 직업","선택","창의적 체험활동"];
const normalizeSubject = (value:string) => value.replace(/[\s·ㆍ・.()]/g,"");
export function compareTeachingSubjects(a:string,b:string){
  const rank=(value:string)=>{
    const key=normalizeSubject(value);
    const index=subjectOrder.findIndex(name=>key===normalizeSubject(name));
    if(index>=0)return index;
    if(["기술가정","기술","가정"].includes(key))return 6;
    if(["생활중국어","생활일본어","생활독일어","생활프랑스어","생활스페인어","생활러시아어","생활베트남어","생활아랍어"].includes(key))return 13;
    if(["자율활동","자율자치활동","동아리활동","봉사활동","진로활동","학교스포츠클럽"].includes(key))return 16;
    return 15;
  };
  return rank(a)-rank(b)||a.localeCompare(b,"ko");
}
