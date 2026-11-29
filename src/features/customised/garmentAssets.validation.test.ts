import { spawnSync } from "node:child_process";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { deflateSync } from "node:zlib";
import { afterEach, describe, expect, it } from "vitest";

const scriptPath = path.resolve("scripts/validate-customised-garments.mjs");
let temporaryRoot: string | undefined;

function pngChunk(type: string, data: Buffer): Buffer {
  const typeBuffer = Buffer.from(type, "ascii");
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  return Buffer.concat([length, typeBuffer, data, Buffer.alloc(4)]);
}

function makeRgbaPng(width: number, height: number, hasTransparency = true): Buffer {
  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y += 1) {
    const row = y * (stride + 1);
    for (let x = 0; x < width; x += 1) {
      const pixel = row + 1 + x * 4;
      raw[pixel] = 255;
      raw[pixel + 1] = 255;
      raw[pixel + 2] = 255;
      raw[pixel + 3] = hasTransparency && x === 0 && y === 0 ? 0 : 255;
    }
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = 6;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk("IHDR", header),
    pngChunk("IDAT", deflateSync(raw)),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

async function createCompleteAssetSet(): Promise<string> {
  temporaryRoot = await mkdtemp(path.join(os.tmpdir(), "hmlnd-garments-"));
  const validPng = makeRgbaPng(1200, 1200);
  for (const garment of ["oversized-tee", "crewneck-sweatshirt", "pullover-hoodie"]) {
    for (const color of ["black", "white", "cream"]) {
      for (const view of ["front", "back", "left-sleeve", "right-sleeve"]) {
        const assetPath = path.join(temporaryRoot, garment, color, `${view}.png`);
        await mkdir(path.dirname(assetPath), { recursive: true });
        await writeFile(assetPath, validPng);
      }
    }
  }
  return temporaryRoot;
}

function runValidator(root: string) {
  return spawnSync(process.execPath, [scriptPath, root], { encoding: "utf8" });
}

afterEach(async () => {
  if (temporaryRoot) await rm(temporaryRoot, { recursive: true, force: true });
  temporaryRoot = undefined;
});

describe("customised garment asset validation", () => {
  it("accepts the complete 36-file set with transparent RGBA PNGs", async () => {
    const root = await createCompleteAssetSet();
    const result = runValidator(root);
    expect(result.status).toBe(0);
    expect(result.stdout).toContain("Validated all 36");
  }, 30_000);

  it("reports incorrect dimensions and opaque backgrounds", async () => {
    const root = await createCompleteAssetSet();
    await writeFile(path.join(root, "oversized-tee", "black", "front.png"), makeRgbaPng(100, 100));
    await writeFile(path.join(root, "oversized-tee", "black", "back.png"), makeRgbaPng(1200, 1200, false));
    const result = runValidator(root);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("oversized-tee/black/front.png: expected 1200x1200, received 100x100");
    expect(result.stderr).toContain("oversized-tee/black/back.png: expected at least one transparent pixel");
  }, 30_000);

  it("reports all 36 missing expected paths", async () => {
    temporaryRoot = await mkdtemp(path.join(os.tmpdir(), "hmlnd-garments-empty-"));
    const result = runValidator(temporaryRoot);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("failed (36 issues)");
    expect(result.stderr).toContain("oversized-tee/black/front.png: missing file");
  });

  it("checks the repository asset directory and reports that approved files are still missing", () => {
    const result = spawnSync(process.execPath, [scriptPath], { encoding: "utf8" });
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("failed (36 issues)");
  });
});
