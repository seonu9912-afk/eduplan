import JSZip from "jszip";
import resources from "./hwpx-resources.json";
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
    const rows = [block.headers, ...block.rows];
    // Explicit line breaks require more initial row space; actual wrapped line
    // height remains the word processor’s layout responsibility.
    const heights = rows.map(row => Math.max(2400, ...row.map(value => value.split(/\r\n?|\n/).length * 1200 + 360)));
    const content = rows
      .map(
        (row, r) =>
          `<hp:tr>${row.map((value, c) => `<hp:tc name="" header="${r === 0 ? 1 : 0}" hasMargin="1" protect="0" editable="0" dirty="0" borderFillIDRef="${r === 0 ? s.headerBorder : s.cellBorder}"><hp:subList id="" textDirection="HORIZONTAL" lineWrap="BREAK" vertAlign="CENTER" linkListIDRef="0" linkListNextIDRef="0" textWidth="0" textHeight="0" hasTextRef="0" hasNumRef="0">${paragraphs(value, r === 0 ? s.bold : s.normal, r === 0 ? s.center : s.left)}</hp:subList><hp:cellAddr colAddr="${c}" rowAddr="${r}"/><hp:cellSpan colSpan="1" rowSpan="1"/><hp:cellSz width="${widths[c]}" height="${heights[r]}"/><hp:cellMargin left="180" right="180" top="180" bottom="180"/></hp:tc>`).join("")}</hp:tr>`,
      )
      .join("");
    const markup = `<hp:tbl id="${id++}" zOrder="0" numberingType="TABLE" textWrap="TOP_AND_BOTTOM" textFlow="BOTH_SIDES" lock="0" dropcapstyle="None" pageBreak="CELL" repeatHeader="1" rowCnt="${rows.length}" colCnt="${block.headers.length}" cellSpacing="0" borderFillIDRef="${s.cellBorder}" noAdjust="0"><hp:sz width="${width}" widthRelTo="ABSOLUTE" height="${heights.reduce((sum, h) => sum + h, 0)}" heightRelTo="ABSOLUTE" protect="0"/><hp:pos treatAsChar="1" affectLSpacing="0" flowWithText="1" allowOverlap="0" holdAnchorAndSO="0" vertRelTo="PARA" horzRelTo="COLUMN" vertAlign="TOP" horzAlign="LEFT" vertOffset="0" horzOffset="0"/><hp:outMargin left="0" right="0" top="300" bottom="300"/><hp:inMargin left="180" right="180" top="180" bottom="180"/>${content}</hp:tbl>`;
    return paragraph("", s.normal, s.left, markup);
  };
  // The mimetype is first and stored without compression, as required by HWPX.
  zip.file("mimetype", "application/hwp+zip", { compression: "STORE" });
  zip.file(
    "version.xml",
    `${xml}<hv:HCFVersion xmlns:hv="http://www.hancom.co.kr/hwpml/2011/version" tagetApplication="WORDPROCESSOR" major="5" minor="1" micro="1" buildNumber="0" os="1" xmlVersion="1.5" application="EduPlan" appVersion="1.0"/>`,
  );
  zip.file(
    "Contents/header.xml",
    xml +
      resources.header.replace(
        /secCnt="\d+"/,
        `secCnt="${report.sections.length}"`,
      ),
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
