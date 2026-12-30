import { readFileSync, writeFileSync } from "node:fs";
import sharp from "sharp";

// Reuse the actual transparent header mark. The OS supplies the mask on iOS and Android.
const mark = readFileSync("public/icons/brand.svg", "utf8");
const paths = mark.match(/<g [\s\S]+<\/g>/)?.[0];
if (!paths?.includes('stroke="#2563EB"')) throw new Error("EduPlan outline mark not found");
function icon(rounded, scale = 1) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
  <rect width="100" height="100"${rounded ? ' rx="22"' : ''} fill="#2563EB"/>
  <g transform="translate(50 50) scale(${scale}) translate(-50 -46)">
    ${paths.replace('stroke="#2563EB"', 'stroke="#FFFFFF"')}
  </g>
</svg>\n`;
}
const source = icon(true);
writeFileSync("src/app/icon.svg", source);
for (const [name, size, svg] of [
  ["icon-192", 192, source],
  ["icon-512", 512, source],
  ["apple-touch-icon", 180, icon(false)],
  ["maskable-512", 512, icon(false, 0.78)],
]) {
  const sized = svg.replace("<svg ", `<svg width="${size}" height="${size}" `);
  await sharp(Buffer.from(sized)).png().toFile(`public/icons/${name}.png`);
}
