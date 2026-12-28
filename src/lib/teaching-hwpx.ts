import JSZip from "jszip";
import resources from "./hwpx-resources.json";
import {reportCellText} from "./teaching-report-table";
import {stylePalette,type CellStyle} from "./dynamic-table-presentation";
import type { TeachingReport, ReportBlock } from "./teaching-report";

// Editable OWPML paragraphs/tables. Text never becomes raw markup or an image.
export function escapeHwpx(value: string): string {
  return value
    .replace(/[^\u0009\u000a\u000d\u0020-\ud7ff\ue000-\ufffd\u{10000}-\u{10ffff}]/gu, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}
const namespaces = resources.header.match(/xmlns:[\w]+="[^"]*"/g)!.join(" ");
const xml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
// Keep positive cell sizes and the exact usable page width. Very narrow
// configured columns get a small minimum so their margins leave text space.
export function hwpxColumnWidths(weights: readonly number[], width: number): number[] {
  const minimum = 720;
  if (!Number.isSafeInteger(width) || !weights.length || width < minimum * weights.length ||
      weights.some(w => !Number.isFinite(w) || w <= 0)) {
    throw new Error("출력 표의 열 너비를 확인하세요.");
  }
  const max = Math.max(...weights);
  const normalized = weights.map(w => w / max);
  const widths = weights.map(() => 0);
  let remaining = width;
  let pending = weights.map((_, i) => i);
  while (pending.length) {
    const total = pending.reduce((sum, i) => sum + normalized[i], 0);
    const narrow = pending.filter(i => remaining * normalized[i] / total < minimum);
    if (!narrow.length) {
      pending.forEach((i, n) => {
        widths[i] = n === pending.length - 1
          ? remaining - pending.slice(0, n).reduce((sum, j) => sum + widths[j], 0)
          : Math.floor(remaining * normalized[i] / total);
      });
      break;
    }
    for (const i of narrow) { widths[i] = minimum; remaining -= minimum; }
    pending = pending.filter(i => !narrow.includes(i));
  }
  return widths;
}

export async function exportTeachingHwpx(
  report: TeachingReport,
): Promise<Uint8Array> {
  if (!report.sections.length) throw new Error("출력할 계획이 없습니다.");
  const zip = new JSZip(),
    s = resources.styles;
  let id = 1;
  const charPrs=new Map<string,string>(), paraPrs=new Map<string,string>();
  function styleProperty(group:"charPr"|"paraPr", base:string, token:string, modify:(value:string)=>string){
    const added=group==="charPr"?charPrs:paraPrs;
    const key=base+":"+token;
    const familiar=added.get(key);
    if(familiar)return familiar.match(/\bid="(\d+)"/)![1];
    const pattern=new RegExp('<hh:'+group+'\\b[^>]*\\bid="(\\d+)"[^>]*>[\\s\\S]*?</hh:'+group+'>','g');
    const entries=[...resources.header.matchAll(pattern)];
    const template=entries.find(item=>item[1]===base);
    if(!template)throw Error("출력 서식의 문자 또는 문단 기준을 확인하세요.");
    const variant=String(Math.max(...entries.map(item=>Number(item[1])))+1+added.size);
    added.set(key,modify(template[0].replace('id="'+base+'"','id="'+variant+'"')));
    return variant;
  }
  function references(style:CellStyle|undefined,header:boolean){
    const base=header||style?.bold?s.bold:s.normal;
    const color=style?.color?stylePalette[style.color]:undefined;
    const character=color||style?.underline?styleProperty("charPr",base,
      (color??"base")+":"+(style?.underline?"underline":"plain"),x=>{
        const tinted=color?x.replace(/textColor="[^"]+"/,'textColor="'+color+'"'):x;
        if(!style?.underline)return tinted;
        return tinted.replace(/<hh:underline\b[^>]*\/>/,
          '<hh:underline type="BOTTOM" shape="SOLID" color="'+(color??"#000000")+'"/>');
      }):base;
    const property=style?.h==="right"?styleProperty("paraPr",s.left,"right",x=>x.replace(/horizontal="[^"]+"/,'horizontal="RIGHT"')):
      style?.h==="center"||header?s.center:s.left;
    return {character,property};
  }
  const paragraph = (
    value: string,
    character = s.normal,
    property = s.left,
    control = "",
  ) =>
    `<hp:p id="${id++}" paraPrIDRef="${property}" styleIDRef="0" pageBreak="0" columnBreak="0" merged="0"><hp:run charPrIDRef="${character}">${control}<hp:t>${escapeHwpx(value)}</hp:t></hp:run></hp:p>`;
  const paragraphs = (value: string, character = s.normal, property = s.left) =>
    value
      .replace(/\r\n?/g, "\n")
      .split("\n")
      .map((line) => paragraph(line, character, property))
      .join("");
  const table = (
    block: Extract<ReportBlock, { kind: "table" }>,
    width: number,
  ) => {
    if (
      !block.headers.length ||
      block.headers.length !== block.widths.length ||
      block.rows.some((r) => r.length !== block.headers.length)
    ) throw new Error("출력 표의 열 구성을 확인하세요.");
    const widths = hwpxColumnWidths(block.widths, width);
    const groups=block.layout?.groups??[];
    const headers=groups.length?[[],block.headers]:[block.headers];
    const rows=[...headers,...block.rows];
    const heights=rows.map(row=>Math.max(2400,...row.map(value=>value.split(/\r\n?|\n/).length*1200+360)));
    const content=rows.map((row,r)=>{
      const header=r<headers.length;
      const elements=r===0&&groups.length ? groups.map(group=>({value:group.label,c:group.start,cols:group.span})) :
        row.map((value,c)=>({value,c,cols:1}));
      return '<hp:tr>'+elements.map(({value,c,cols})=>{
        const format=header?undefined:block.layout?.cells[r-headers.length]?.[c];
        if(format?.covered)return "";
        const span=format?.span??1,colSpan=header?cols:(format?.colSpan??cols),style=format?.style,{character,property}=references(style,header);
        const v=style?.v==="top"?"TOP":style?.v==="bottom"?"BOTTOM":"CENTER";
        const wrap=format?.wrap===false?"SQUEEZE":"BREAK";
        const w=widths.slice(c,c+colSpan).reduce((sum,n)=>sum+n,0);
        const h=heights.slice(r,r+span).reduce((sum,n)=>sum+n,0);
        return `<hp:tc name="" header="${header?1:0}" hasMargin="1" protect="0" editable="0" dirty="0" borderFillIDRef="${header?s.headerBorder:s.cellBorder}"><hp:subList id="" textDirection="HORIZONTAL" lineWrap="${wrap}" vertAlign="${v}" linkListIDRef="0" linkListNextIDRef="0" textWidth="0" textHeight="0" hasTextRef="0" hasNumRef="0">${paragraphs(reportCellText(value,style),character,property)}</hp:subList><hp:cellAddr colAddr="${c}" rowAddr="${r}"/><hp:cellSpan colSpan="${colSpan}" rowSpan="${span}"/><hp:cellSz width="${w}" height="${h}"/><hp:cellMargin left="180" right="180" top="180" bottom="180"/></hp:tc>`;
      }).join("")+'</hp:tr>';
    }).join("");
    const markup = `<hp:tbl id="${id++}" zOrder="0" numberingType="TABLE" textWrap="TOP_AND_BOTTOM" textFlow="BOTH_SIDES" lock="0" dropcapstyle="None" pageBreak="CELL" repeatHeader="1" rowCnt="${rows.length}" colCnt="${block.headers.length}" cellSpacing="0" borderFillIDRef="${s.cellBorder}" noAdjust="0"><hp:sz width="${width}" widthRelTo="ABSOLUTE" height="${heights.reduce((sum, h) => sum + h, 0)}" heightRelTo="ABSOLUTE" protect="0"/><hp:pos treatAsChar="1" affectLSpacing="0" flowWithText="1" allowOverlap="0" holdAnchorAndSO="0" vertRelTo="PARA" horzRelTo="COLUMN" vertAlign="TOP" horzAlign="LEFT" vertOffset="0" horzOffset="0"/><hp:outMargin left="0" right="0" top="300" bottom="300"/><hp:inMargin left="180" right="180" top="180" bottom="180"/>${content}</hp:tbl>`;
    return paragraph("", s.normal, s.left, markup);
  };
  // The mimetype is first and stored without compression, as required by HWPX.
  zip.file("mimetype", "application/hwp+zip", { compression: "STORE" });
  zip.file(
    "version.xml",
    `${xml}<hv:HCFVersion xmlns:hv="http://www.hancom.co.kr/hwpml/2011/version" tagetApplication="WORDPROCESSOR" major="5" minor="1" micro="1" buildNumber="0" os="1" xmlVersion="1.5" application="EduPlan" appVersion="1.0"/>`,
  );
  for (const [index, section] of report.sections.entries()) {
    const landscape = section.orientation === "landscape",
      width = (landscape ? 84188 : 59528) - 5668;
    const properties = resources.section_properties.replace(
      /landscape="\w+"/,
      `landscape="${landscape ? "NARROWLY" : "WIDELY"}"`,
    );
    const controls = `${properties}<hp:ctrl><hp:colPr id="" type="NEWSPAPER" layout="LEFT" colCount="1" sameSz="1" sameGap="0"/></hp:ctrl>`;
    const content =
      paragraph("", s.normal, s.left, controls) +
      paragraph(section.title, s.title, s.center) +
      section.blocks
        .map((b) =>
          b.kind === "table"
            ? table(b, width)
            : paragraphs(
                b.text,
                b.kind === "heading" ? s.heading : s.normal,
                b.kind === "heading" ? s.headingParagraph : s.left,
              ),
        )
        .join("");
    zip.file(
      `Contents/section${index}.xml`,
      `${xml}<hs:sec ${namespaces}>${content}</hs:sec>`,
    );
  }
  let header=resources.header.replace(/secCnt="\d+"/,`secCnt="${report.sections.length}"`);
  for(const [tag,items] of [["charProperties",charPrs],["paraProperties",paraPrs]] as const){
    if(!items.size)continue;
    const open=new RegExp('(<hh:'+tag+'[^>]*itemCnt=")(\\d+)(")');
    header=header.replace(open,(_all,a:string,n:string,b:string)=>a+(Number(n)+items.size)+b)
      .replace('</hh:'+tag+'>',[...items.values()].join("")+'</hh:'+tag+'>');
  }
  zip.file("Contents/header.xml",xml+header);

  const items = report.sections
    .map(
      (_, i) =>
        `<opf:item id="section${i}" href="Contents/section${i}.xml" media-type="application/xml"/>`,
    )
    .join("");
  const spine = report.sections
    .map((_, i) => `<opf:itemref idref="section${i}" linear="yes"/>`)
    .join("");
  zip.file(
    "Contents/content.hpf",
    `${xml}<opf:package xmlns:opf="http://www.idpf.org/2007/opf/" xmlns:dc="http://purl.org/dc/elements/1.1/" version="" unique-identifier="" id=""><opf:metadata><opf:title>${escapeHwpx(report.title)}</opf:title><opf:language>ko</opf:language><opf:meta name="creator" content="text">EduPlan</opf:meta></opf:metadata><opf:manifest><opf:item id="version" href="version.xml" media-type="application/xml"/><opf:item id="header" href="Contents/header.xml" media-type="application/xml"/>${items}<opf:item id="settings" href="settings.xml" media-type="application/xml"/></opf:manifest><opf:spine><opf:itemref idref="header" linear="yes"/>${spine}</opf:spine></opf:package>`,
  );
  zip.file("settings.xml", resources.settings);
  zip.file(
    "META-INF/container.xml",
    `${xml}<ocf:container xmlns:ocf="urn:oasis:names:tc:opendocument:xmlns:container" version="1.0"><ocf:rootfiles><ocf:rootfile full-path="Contents/content.hpf" media-type="application/hwpml-package+xml"/></ocf:rootfiles></ocf:container>`,
  );
  zip.file(
    "META-INF/manifest.xml",
    `${xml}<odf:manifest xmlns:odf="urn:oasis:names:tc:opendocument:xmlns:manifest:1.0"/>`,
  );
  zip.file(
    "Preview/PrvText.txt",
    report.sections
      .map((s) =>
        [
          s.title,
          ...s.blocks.map((b) =>
            b.kind === "table"
              ? [b.headers, ...b.rows].map((r) => r.join("\t")).join("\n")
              : b.text,
          ),
        ].join("\n"),
      )
      .join("\n\n"),
  );
  return zip.generateAsync({
    type: "uint8array",
    compression: "DEFLATE",
    compressionOptions: { level: 6 },
    mimeType: "application/hwp+zip",
  });
}
