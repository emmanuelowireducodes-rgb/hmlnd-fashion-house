import { readFile, access } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { inflateSync } from "node:zlib";

export const GARMENTS = ["oversized-tee", "crewneck-sweatshirt", "pullover-hoodie"];
export const COLORS = ["black", "white", "cream"];
export const VIEWS = ["front", "back", "left-sleeve", "right-sleeve"];
export const EXPECTED_WIDTH = 1200;
export const EXPECTED_HEIGHT = 1200;

export function expectedAssetPaths() {
  return GARMENTS.flatMap((garment) => COLORS.flatMap((color) =>
    VIEWS.map((view) => `${garment}/${color}/${view}.png`),
  ));
}

function paeth(a, b, c) {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
}

function unfilterRow(filter, source, previous, bytesPerPixel) {
  const row = Buffer.alloc(source.length);
  for (let i = 0; i < source.length; i += 1) {
    const left = i >= bytesPerPixel ? row[i - bytesPerPixel] : 0;
    const above = previous?.[i] ?? 0;
    const upperLeft = i >= bytesPerPixel ? previous?.[i - bytesPerPixel] ?? 0 : 0;
    let predictor = 0;
    if (filter === 1) predictor = left;
    else if (filter === 2) predictor = above;
    else if (filter === 3) predictor = Math.floor((left + above) / 2);
    else if (filter === 4) predictor = paeth(left, above, upperLeft);
    else if (filter !== 0) throw new Error(`unsupported PNG row filter ${filter}`);
    row[i] = (source[i] + predictor) & 0xff;
  }
  return row;
}

export function inspectPng(buffer) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  if (buffer.length < 8 || !buffer.subarray(0, 8).equals(signature)) throw new Error("not a PNG file");

  let offset = 8;
  let header;
  const imageData = [];
  while (offset + 12 <= buffer.length) {
    const length = buffer.readUInt32BE(offset);
    const type = buffer.toString("ascii", offset + 4, offset + 8);
    const dataStart = offset + 8;
    const dataEnd = dataStart + length;
    if (dataEnd + 4 > buffer.length) throw new Error("truncated PNG chunk");
    if (type === "IHDR") header = buffer.subarray(dataStart, dataEnd);
    if (type === "IDAT") imageData.push(buffer.subarray(dataStart, dataEnd));
    offset = dataEnd + 4;
    if (type === "IEND") break;
  }
  if (!header || header.length !== 13 || imageData.length === 0) throw new Error("PNG is missing required image chunks");

  const width = header.readUInt32BE(0);
  const height = header.readUInt32BE(4);
  const bitDepth = header[8];
  const colorType = header[9];
  const interlaceMethod = header[12];
  if (bitDepth !== 8 || colorType !== 6 || interlaceMethod !== 0) {
    return { width, height, hasAlpha: colorType === 4 || colorType === 6, hasTransparentPixels: false, supportedRgba: false };
  }

  const raw = inflateSync(Buffer.concat(imageData));
  const stride = width * 4;
  if (raw.length !== (stride + 1) * height) throw new Error("PNG pixel data length does not match its dimensions");
  let previous;
  let hasTransparentPixels = false;
  for (let y = 0; y < height; y += 1) {
    const rowStart = y * (stride + 1);
    const row = unfilterRow(raw[rowStart], raw.subarray(rowStart + 1, rowStart + stride + 1), previous, 4);
    for (let x = 3; x < stride; x += 4) {
      if (row[x] < 255) {
        hasTransparentPixels = true;
        break;
      }
    }
    previous = row;
  }
  return { width, height, hasAlpha: true, hasTransparentPixels, supportedRgba: true };
}

export async function validateAssetDirectory(root) {
  const errors = [];
  for (const relativePath of expectedAssetPaths()) {
    const assetPath = path.join(root, ...relativePath.split("/"));
    try {
      await access(assetPath);
      const metadata = inspectPng(await readFile(assetPath));
      if (metadata.width !== EXPECTED_WIDTH || metadata.height !== EXPECTED_HEIGHT) {
        errors.push(`${relativePath}: expected ${EXPECTED_WIDTH}x${EXPECTED_HEIGHT}, received ${metadata.width}x${metadata.height}`);
      }
      if (!metadata.supportedRgba || !metadata.hasAlpha) errors.push(`${relativePath}: expected an 8-bit RGBA PNG with an alpha channel`);
      else if (!metadata.hasTransparentPixels) errors.push(`${relativePath}: expected at least one transparent pixel`);
    } catch (error) {
      errors.push(`${relativePath}: ${error?.code === "ENOENT" ? "missing file" : error.message}`);
    }
  }
  return errors;
}

async function main() {
  const scriptDirectory = path.dirname(fileURLToPath(import.meta.url));
  const projectRoot = path.resolve(scriptDirectory, "..");
  const assetsRoot = process.argv[2]
    ? path.resolve(process.argv[2])
    : path.join(projectRoot, "public", "images", "customised", "garments");
  const errors = await validateAssetDirectory(assetsRoot);
  if (errors.length) {
    console.error(`Customised garment asset validation failed (${errors.length} issue${errors.length === 1 ? "" : "s"}):`);
    for (const error of errors) console.error(`- ${error}`);
    process.exitCode = 1;
    return;
  }
  console.log(`Validated all ${expectedAssetPaths().length} customised garment assets.`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) await main();
