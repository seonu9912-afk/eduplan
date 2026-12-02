import {describe,it,expect} from "vitest";
import {emptyCatalog,templateCatalogSchema} from "../../src/lib/teaching-template-catalog";
import {emptyAssessment,emptyTeachingDocument,teachingDocumentSchema} from "../../src/lib/teaching";
import {schoolAssessmentFieldsSchema,setSchoolAssessmentValue} from "../../src/lib/school-assessment-fields";
const a={id:"11111111-1111-4111-8111-111111111111",name:"피드백 방법"};
const b={id:"22222222-2222-4222-8222-222222222222",name:"평가 유의사항"};

describe("optional school assessment authoring fields",()=>{
 it("preserves catalog compatibility and field ordering",()=>{
   expect(templateCatalogSchema.parse(emptyCatalog())).toEqual(emptyCatalog());
   expect(templateCatalogSchema.parse({...emptyCatalog(),assessmentFields:[b,a]}).assessmentFields).toEqual([b,a]);
 });
 it("rejects duplicate IDs, duplicate labels and reserved labels",()=>{
   expect(schoolAssessmentFieldsSchema.safeParse([a,{...a,name:b.name}]).success).toBe(false);
   expect(schoolAssessmentFieldsSchema.safeParse([a,{...b,name:"피드백방법"}]).success).toBe(false);
   expect(schoolAssessmentFieldsSchema.safeParse([{...a,name:"반영비율"}]).success).toBe(false);
 });
 it("accepts legacy plans and validates text against the saved field IDs",()=>{
   const doc=emptyTeachingDocument(1);
   doc.evaluations[0].items=[emptyAssessment()];
   expect(teachingDocumentSchema.safeParse(doc).success).toBe(true);
   doc.evaluations[0].school_fields=[a,b];
   doc.evaluations[0].items[0].school_values=setSchoolAssessmentValue(undefined,a.id,"교사 코멘트");
   expect(teachingDocumentSchema.safeParse(doc).success).toBe(true);
   expect(setSchoolAssessmentValue(doc.evaluations[0].items[0].school_values,a.id,"")).toBeUndefined();
   doc.evaluations[0].school_fields=[b];
   expect(teachingDocumentSchema.safeParse(doc).success).toBe(false);
   doc.evaluations[0].items[0].school_values={[b.id]:"x".repeat(2001)};
   expect(teachingDocumentSchema.safeParse(doc).success).toBe(false);
 });
});
