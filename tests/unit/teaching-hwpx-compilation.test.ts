import { describe, expect, it } from "vitest";
import JSZip from "jszip";
import { XMLValidator } from "fast-xml-parser";
import { escapeHwpx, exportTeachingHwpx, hwpxColumnWidths } from "../../src/lib/teaching-hwpx";
import { teachingPrintHtml } from "../../src/lib/teaching-print-html";
import type { TeachingReport } from "../../src/lib/teaching-report";

const report: TeachingReport = {
  title: "학교 취합본 & <국어>",
  sections: [
    { title: "표지", orientation: "portrait", blocks: [{kind:"text",text:"부분 취합본"}] },
    { title: "목차", orientation: "portrait", blocks: [{kind:"table",headers:["교과","구역"],widths:[3,1],rows:[["국어","4–5"]]}] },
    { title: "확인 목록", orientation: "portrait", blocks: [{kind:"text",text:"수학 미제출"}] },
    { title: "교수학습계획", orientation: "landscape", blocks: [{kind:"table",headers:["주차","내용"],widths:[1,100],rows:[["1주","첫 줄\n둘째 줄\n셋째 줄 <&> 😀"]]}] },
    { title: "평가계획", orientation: "portrait", blocks: [{kind:"heading",text:"채점 기준"}] },
  ],
};
describe("HWPX compilation package", () => {
  it("keeps column proportions when possible and enforces positive usable cell widths", () => {
    expect(hwpxColumnWidths([3,1],53860)).toEqual([40395,13465]);
    const narrow=hwpxColumnWidths([1,100,100],53860);
    expect(narrow[0]).toBe(720);
    expect(narrow.reduce((a,b)=>a+b,0)).toBe(53860);
    for(const bad of [[],[0,1],[-1,2],[NaN,1],[Infinity,2]])expect(()=>hwpxColumnWidths(bad,53860)).toThrow();
    expect(()=>hwpxColumnWidths([1,1],100)).toThrow();
  });
  it("preserves Unicode scalar text and removes XML-invalid characters", () => {
    expect(escapeHwpx("가😀<&>\"'\u0000\ud800\uffff")).toBe("가😀&lt;&amp;&gt;&quot;&apos;");
  });
  it("exports a well-formed editable multi-section ZIP with the correct manifest and direction markers", async () => {
    const bytes=await exportTeachingHwpx(report);
    const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
    expect(view.getUint32(0,true)).toBe(0x04034b50);
    expect(view.getUint16(8,true)).toBe(0);
    const nameLength=view.getUint16(26,true);
    expect(new TextDecoder().decode(bytes.slice(30,30+nameLength))).toBe("mimetype");
    const zip=await JSZip.loadAsync(bytes,{checkCRC32:true});
    expect(await zip.file("mimetype")!.async("string")).toBe("application/hwp+zip");
    for(const f of Object.values(zip.files).filter(f=>!f.dir&&/\.(xml|hpf)$/.test(f.name))){
      expect(XMLValidator.validate(await f.async("string")),f.name).toBe(true);
    }
    const header=await zip.file("Contents/header.xml")!.async("string");
    expect(header).toContain('secCnt="5"');
    const manifest=await zip.file("Contents/content.hpf")!.async("string");
    for(let i=0;i<report.sections.length;i++){
      expect(manifest).toContain('href="Contents/section'+i+'.xml"');
      expect(manifest).toContain('idref="section'+i+'"');
      const section=await zip.file("Contents/section"+i+".xml")!.async("string");
      expect(section).toContain(report.sections[i].title);
      expect(section).toContain('landscape="'+(report.sections[i].orientation==="landscape"?"NARROWLY":"WIDELY")+'"');
    }
    const landscape=await zip.file("Contents/section3.xml")!.async("string");
    expect(landscape).toContain('repeatHeader="1"');
    expect(landscape).toContain('rowCnt="2" colCnt="2"');
    expect(landscape).toContain('width="78520"');
    expect(landscape).toContain('height="3960"');
    expect(landscape).toContain("셋째 줄 &lt;&amp;&gt; 😀");
    const preview=await zip.file("Preview/PrvText.txt")!.async("string");
    expect(preview.indexOf("목차")).toBeLessThan(preview.indexOf("교수학습계획"));
    expect(preview).toContain("수학 미제출");
  });
  it("renders underlining in printed HTML and ties it to an editable HWPX character style",async()=>{
    const styled:TeachingReport={title:"서식 검증",sections:[{title:"수업",orientation:"portrait",blocks:[
      {kind:"table",headers:["단원"],widths:[120],rows:[["밑줄 단원"],["다음 단원"]],
       layout:{groups:[],cells:[[{style:{underline:true,color:"blue"}}],[{}]]}},
    ]}]};
    expect(teachingPrintHtml(styled)).toContain("text-decoration:underline");
    const zip=await JSZip.loadAsync(await exportTeachingHwpx(styled));
    const header=await zip.file("Contents/header.xml")!.async("string");
    const sec=await zip.file("Contents/section0.xml")!.async("string");
    const ref=sec.match(/<hp:run charPrIDRef="(\d+)"><hp:t>밑줄 단원<\/hp:t>/)?.[1];
    expect(ref).toBeDefined();
    const variant=Array.from(header.matchAll(/<hh:charPr\b[^>]*id="(\d+)"[^>]*>[\s\S]*?<\/hh:charPr>/g))
      .find(match=>match[1]===ref)?.[0];
    expect(variant).toContain('<hh:underline type="BOTTOM" shape="SOLID" color="#244c8f"/>');
  });
  it("rejects empty reports or inconsistent tables instead of emitting broken packages", async () => {
    await expect(exportTeachingHwpx({title:"빈 문서",sections:[]})).rejects.toThrow();
    const invalid:TeachingReport={title:"오류",sections:[{title:"표",orientation:"portrait",blocks:[{kind:"table",headers:["가","나"],widths:[1,1],rows:[["누락"]]}]}]};
    await expect(exportTeachingHwpx(invalid)).rejects.toThrow();
  });
});
