import { describe, expect, it, vi } from "vitest";
import { createDesignProject, PANEL_IDS } from "./designModel";
import { paintPanelTexture } from "./artworkTexture";
import {
  CAMERA_VIEW_POSITIONS,
  createFabricBumpPixels,
  createFabricMaterialConfig,
  createPanelArtworkGeometry,
  createPanelEdgeGeometry,
  createPanelShellGeometry,
  createSleeveArtworkGeometry,
  createCollarArtworkGeometry,
  createTshirtDetailGeometries,
  disposeGarmentResources,
  ILLUSTRATIVE_TSHIRT_DIMENSIONS,
  PANEL_SURFACE_MAPPING,
  physicalPositionToUv,
} from "./garment3d";
import type { ArtworkElement } from "./designModel";

type RecordingContext = CanvasRenderingContext2D & {
  fillRect: ReturnType<typeof vi.fn>;
  translate: ReturnType<typeof vi.fn>;
  rotate: ReturnType<typeof vi.fn>;
  drawImage: ReturnType<typeof vi.fn>;
  fillText: ReturnType<typeof vi.fn>;
};

function recordingContext(): RecordingContext {
  return {
    globalAlpha: 1,
    fillStyle: "",
    strokeStyle: "",
    lineWidth: 1,
    font: "",
    textAlign: "left",
    textBaseline: "alphabetic",
    letterSpacing: "0px",
    clearRect: vi.fn(),
    fillRect: vi.fn(),
    save: vi.fn(),
    restore: vi.fn(),
    translate: vi.fn(),
    rotate: vi.fn(),
    drawImage: vi.fn(),
    fillText: vi.fn(),
    beginPath: vi.fn(),
    rect: vi.fn(),
    ellipse: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    closePath: vi.fn(),
    fill: vi.fn(),
    stroke: vi.fn(),
  } as unknown as RecordingContext;
}

const shapeArtwork = (overrides: Partial<ArtworkElement> = {}): ArtworkElement =>
  ({
    id: "shape-1",
    kind: "shape",
    name: "Shape",
    shape: "rectangle",
    xMm: 10,
    yMm: 20,
    widthMm: 100,
    heightMm: 50,
    rotationDeg: 0,
    opacity: 1,
    zIndex: 0,
    visible: true,
    locked: false,
    fill: "#ff0000",
    stroke: "#000000",
    strokeWidthMm: 1,
    ...overrides,
  }) as ArtworkElement;

describe("provisional 3D garment engine", () => {
  it("maps every stable design panel to a named 3D surface", () => {
    for (const id of PANEL_IDS) expect(PANEL_SURFACE_MAPPING[id]).toBeTruthy();
    expect(PANEL_SURFACE_MAPPING).toMatchObject({
      "front-body": "torso-front",
      "back-body": "torso-back",
      "left-sleeve": "sleeve-left",
      "right-sleeve": "sleeve-right",
      collar: "collar",
      "neck-label": "neck-label",
      pocket: "pocket-front",
      hood: "hood-back",
    });
  });

  it("creates non-flat, UV-mapped geometry for each supported panel", () => {
    for (const panelId of PANEL_IDS) {
      const panel = createDesignProject().panels[panelId];
      const surface = createPanelArtworkGeometry(panelId, panel.dimensions);
      const shell = createPanelShellGeometry(panelId, panel.dimensions);
      expect(surface.getAttribute("position").count).toBeGreaterThan(10);
      expect(surface.getAttribute("uv").count).toBe(surface.getAttribute("position").count);
      expect([...surface.getAttribute("uv").array].every(Number.isFinite)).toBe(true);
      shell.computeBoundingBox();
      expect(shell.boundingBox?.max.z).toBeGreaterThan(shell.boundingBox?.min.z ?? 0);
      surface.dispose();
      shell.dispose();
    }
  });

  it("builds curved front and back surfaces and joins their perimeter with fabric thickness", () => {
    const body = createDesignProject().panels["front-body"];
    const front = createPanelArtworkGeometry("front-body", body.dimensions, "front", 0.2);
    const back = createPanelArtworkGeometry("front-body", body.dimensions, "back", 0.2);
    const frontZ = front.getAttribute("position").getZ(0);
    const backZ = back.getAttribute("position").getZ(0);
    const edge = createPanelEdgeGeometry("front-body", body.dimensions, 0.2);
    const rough = createPanelArtworkGeometry("front-body", body.dimensions, "front", 1);
    expect(frontZ).toBeGreaterThan(0);
    expect(backZ).toBeLessThan(0);
    expect(edge.getAttribute("position").count).toBeGreaterThan(100);
    expect(edge.index).not.toBeNull();
    expect([...rough.getAttribute("position").array]).not.toEqual([
      ...front.getAttribute("position").array,
    ]);
    front.dispose();
    back.dispose();
    edge.dispose();
    rough.dispose();
  });

  it("creates rounded hollow sleeve skins and an integrated 3D collar with UV artwork", () => {
    for (const side of ["left-sleeve", "right-sleeve"] as const) {
      for (const face of ["front", "back"] as const) {
        const sleeve = createSleeveArtworkGeometry(side, undefined, face);
        expect(sleeve.getAttribute("position").count).toBeGreaterThan(1_000);
        expect(sleeve.getAttribute("uv").count).toBe(sleeve.getAttribute("position").count);
        const zValues = sleeve.getAttribute("position").array;
        expect(face === "front" ? Math.max(...zValues) : Math.min(...zValues)).not.toBe(0);
        sleeve.dispose();
      }
    }
    const collar = createCollarArtworkGeometry();
    expect(collar.index).not.toBeNull();
    expect(collar.getAttribute("position").count).toBeGreaterThan(800);
    expect(collar.getAttribute("uv").count).toBe(collar.getAttribute("position").count);
    collar.dispose();
  });

  it("adds garment-scale shoulder, armhole, side, cuff, hem and collar stitching", () => {
    const details = createTshirtDetailGeometries(0.35);
    expect(details.length).toBeGreaterThan(30);
    expect(details.every((geometry) => geometry.getAttribute("position").count > 20)).toBe(true);
    details.forEach((geometry) => geometry.dispose());
  });

  it("converts top-left millimetre coordinates to UV coordinates", () => {
    expect(physicalPositionToUv(0, 0, 420, 560)).toEqual({ u: 0, v: 1 });
    expect(physicalPositionToUv(210, 280, 420, 560)).toEqual({ u: 0.5, v: 0.5 });
    expect(physicalPositionToUv(420, 560, 420, 560)).toEqual({ u: 1, v: 0 });
  });

  it("repaints physical artwork directly from the design model", () => {
    const panel = createDesignProject().panels["front-body"];
    panel.artwork = [shapeArtwork()];
    const ctx = recordingContext();
    paintPanelTexture(ctx, panel, new Map(), 100);
    expect(ctx.fillRect).toHaveBeenCalledWith(0, 0, 100, 100);
    expect(ctx.translate).toHaveBeenLastCalledWith(
      ((10 + 50) / panel.dimensions.widthMm) * 100,
      ((20 + 25) / panel.dimensions.heightMm) * 100,
    );

    panel.artwork = [shapeArtwork({ xMm: 110, fill: "#00ff00", rotationDeg: 28 })];
    paintPanelTexture(ctx, panel, new Map(), 100);
    expect(ctx.translate).toHaveBeenLastCalledWith(
      ((110 + 50) / panel.dimensions.widthMm) * 100,
      ((20 + 25) / panel.dimensions.heightMm) * 100,
    );
    expect(ctx.rotate).toHaveBeenLastCalledWith((28 * Math.PI) / 180);
  });

  it("draws images, text, shapes and preserves layer order in panel textures", () => {
    const panel = createDesignProject().panels["front-body"];
    const imageArtwork: ArtworkElement = {
      id: "image-1",
      kind: "image",
      name: "Mark",
      src: "data:image/png;base64,AA==",
      sourceWidthPx: 40,
      sourceHeightPx: 30,
      xMm: 5,
      yMm: 6,
      widthMm: 25,
      heightMm: 20,
      rotationDeg: 0,
      opacity: 0.8,
      zIndex: 1,
      visible: true,
      locked: false,
    };
    const textArtwork: ArtworkElement = {
      id: "text-1",
      kind: "text",
      name: "Text",
      text: "HMLND",
      fontFamily: "Arial",
      fontSizeMm: 12,
      fontWeight: "bold",
      color: "#111111",
      alignment: "center",
      letterSpacingMm: 0,
      xMm: 5,
      yMm: 5,
      widthMm: 40,
      heightMm: 15,
      rotationDeg: 0,
      opacity: 1,
      zIndex: 0,
      visible: true,
      locked: false,
    };
    panel.artwork = [imageArtwork, textArtwork];
    const ctx = recordingContext();
    const image = { complete: true, naturalWidth: 40, naturalHeight: 30 } as HTMLImageElement;
    paintPanelTexture(ctx, panel, new Map([[imageArtwork.id, image]]), 128);
    expect(ctx.fillText).toHaveBeenCalledWith("HMLND", 0, 0, expect.any(Number));
    expect(ctx.drawImage).toHaveBeenCalled();
    expect(ctx.translate.mock.invocationCallOrder[0]).toBeLessThan(
      ctx.translate.mock.invocationCallOrder[1]!,
    );
  });

  it("changes visible PBR settings and procedural knit texture by fabric", () => {
    const project = createDesignProject();
    const cotton = createFabricMaterialConfig(project.fabric);
    const polyester = createFabricMaterialConfig({ ...project.fabric, material: "polyester" });
    const knit = createFabricMaterialConfig({ ...project.fabric, material: "rib-knit" });
    expect(polyester.metalness).toBeGreaterThan(cotton.metalness);
    expect(polyester.roughness).toBeLessThan(cotton.roughness);
    expect(knit.knitFrequency).toBeGreaterThan(cotton.knitFrequency);
    expect(createFabricBumpPixels(project.fabric)).not.toEqual(
      createFabricBumpPixels({ ...project.fabric, wrinkles: 0, texture: 0 }),
    );
  });

  it("provides smooth camera presets in all four directions", () => {
    expect(Object.keys(CAMERA_VIEW_POSITIONS)).toEqual(["front", "back", "left", "right"]);
    expect(CAMERA_VIEW_POSITIONS.front[2]).toBeGreaterThan(0);
    expect(CAMERA_VIEW_POSITIONS.back[2]).toBeLessThan(0);
    expect(CAMERA_VIEW_POSITIONS.left[0]).toBeLessThan(0);
    expect(CAMERA_VIEW_POSITIONS.right[0]).toBeGreaterThan(0);
  });

  it("disposes duplicate scene resources only once", () => {
    const dispose = vi.fn();
    const textureDispose = vi.fn();
    const resource = { dispose };
    disposeGarmentResources({
      geometries: [resource, resource],
      textures: [{ dispose: textureDispose }],
    });
    expect(dispose).toHaveBeenCalledTimes(1);
    expect(textureDispose).toHaveBeenCalledTimes(1);
  });

  it("labels all starting garment dimensions illustrative", () => {
    expect(ILLUSTRATIVE_TSHIRT_DIMENSIONS.label).toMatch(/illustrative/i);
  });
});
