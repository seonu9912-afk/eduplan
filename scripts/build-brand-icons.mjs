import { readFileSync, writeFileSync } from "node:fs";
import sharp from "sharp";

// Keep the public brand mark and every raster icon derived from the approved SVG.
const source = readFileSync("src/app/icon.svg", "utf8");
writeFileSync("public/icons/brand.svg", source);
const background = '<rect width="100" height="100" rx="24" fill="#2563EB"/>';
if (!source.includes(background)) throw new Error("EduPlan icon background not found");
const opaque = source.replace(background, '<rect width="100" height="100" fill="#2563EB"/>');
const maskable = source
  .replace(background, '<rect width="100" height="100" fill="#2563EB"/><g transform="translate(10 10) scale(.8)">')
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
