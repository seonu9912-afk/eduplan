import { readFileSync } from "node:fs";
import sharp from "sharp";

// External app icons use src/app/icon.svg (white background, brand-blue symbol, thin light-gray border).
// The independent public/icons/brand.svg is tuned for small in-app sizes.
const source = readFileSync("src/app/icon.svg", "utf8");
const background =
  '<rect x="1" y="1" width="98" height="98" rx="23" fill="#FFFFFF" stroke="#E2E8F0" stroke-width="2"/>';
if (!source.includes(background)) throw new Error("EduPlan icon background not found");
const fullBackground = '<rect width="100" height="100" fill="#FFFFFF"/>';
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
