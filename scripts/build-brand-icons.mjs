import { readFileSync } from "node:fs";
import sharp from "sharp";

// External app icons use the approved gradient SVG. The independent public/icons/brand.svg is optimized for small in-app sizes.
const source = readFileSync("src/app/icon.svg", "utf8");
const background = '<rect x="0.5" y="0.5" width="99" height="99" rx="24" fill="url(#bg)" stroke="#FFFFFF" stroke-opacity="0.16"/>';
if (!source.includes(background)) throw new Error("EduPlan icon background not found");
const fullBackground = '<rect width="100" height="100" fill="url(#bg)"/>';
const opaque = source.replace(background, fullBackground);
const maskable = source
  .replace(background, fullBackground + '<g transform="translate(10 10) scale(.8)">')
  .replace("</svg>", "</g></svg>");
for (const [name, size, svg] of [
  ["icon-192", 192, source],
  ["icon-512", 512, source],
  ["apple-touch-icon", 180, opaque],
  ["maskable-512", 512, maskable],
]) {
  const sized = svg.replace("<svg ", `<svg width="${size}" height="${size}" `);
  await sharp(Buffer.from(sized)).png().toFile(`public/icons/${name}.png`);
}
