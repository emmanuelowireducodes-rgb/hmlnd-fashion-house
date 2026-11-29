import { describe, expect, it } from "vitest";
import {
  createDesignProject,
  millimetresToUnit,
  placeArtwork,
  physicalToScreen,
  reorderArtwork,
  replacePanelArtwork,
  screenToPhysical,
  serializeDesignProject,
  unitToMillimetres,
  validateDesignProject,
  type TextArtwork,
} from "./designModel";

const textArtwork = (id: string, xMm = 20): TextArtwork => ({
  id,
  kind: "text",
  name: id,
  text: id,
  xMm,
  yMm: 30,
  widthMm: 50,
  heightMm: 20,
  rotationDeg: 0,
  opacity: 1,
  zIndex: 0,
  visible: true,
  locked: false,
  fontFamily: "sans-serif",
  fontSizeMm: 8,
  fontWeight: "normal",
  color: "#171715",
  alignment: "left",
  letterSpacingMm: 0,
});

describe("custom design model", () => {
  it("converts millimetres to millimetres, centimetres and inches", () => {
    expect(millimetresToUnit(25.4, "mm")).toBe(25.4);
    expect(millimetresToUnit(25.4, "cm")).toBe(2.54);
    expect(millimetresToUnit(25.4, "in")).toBe(1);
    expect(unitToMillimetres(1, "in")).toBe(25.4);
    expect(unitToMillimetres(2.54, "cm")).toBeCloseTo(25.4);
  });

  it("maps between physical coordinates and the screen without mutating physical values", () => {
    const pixels = physicalToScreen(100, 420, 220);
    expect(pixels).toBeCloseTo(52.38095);
    expect(screenToPhysical(pixels, 220, 420)).toBeCloseTo(100);
  });

  it("clamps artwork to the selected panel and keeps dimensions in millimetres", () => {
    const project = createDesignProject({ now: "2026-01-01T00:00:00.000Z" });
    const panel = project.panels["front-body"];
    const placed = placeArtwork(textArtwork("print"), { xMm: 999, yMm: -20 }, panel);
    expect(placed).toMatchObject({
      xMm: panel.dimensions.widthMm - 50,
      yMm: 0,
      widthMm: 50,
      heightMm: 20,
    });
  });

  it("keeps artwork independent when switching panel data", () => {
    const base = createDesignProject({ now: "2026-01-01T00:00:00.000Z" });
    const front = replacePanelArtwork(base, "front-body", [textArtwork("front-print")]);
    const both = replacePanelArtwork(front, "back-body", [textArtwork("back-print")]);
    expect(both.panels["front-body"].artwork.map((item) => item.id)).toEqual(["front-print"]);
    expect(both.panels["back-body"].artwork.map((item) => item.id)).toEqual(["back-print"]);
    expect(both.panels["left-sleeve"].artwork).toEqual([]);
  });

  it("reorders layers while normalizing z-index", () => {
    const items = [textArtwork("a"), textArtwork("b"), textArtwork("c")];
    expect(reorderArtwork(items, "b", "forward").map((item) => [item.id, item.zIndex])).toEqual([
      ["a", 0],
      ["c", 1],
      ["b", 2],
    ]);
    expect(reorderArtwork(items, "c", "back").map((item) => item.id)).toEqual(["c", "a", "b"]);
  });

  it("serializes and validates the renderer-independent design model", () => {
    const project = createDesignProject({
      id: "project-1",
      name: "Coastline tee",
      now: "2026-01-01T00:00:00.000Z",
    });
    const parsed: unknown = JSON.parse(serializeDesignProject(project));
    expect(validateDesignProject(parsed)).toMatchObject({ success: true });
    const invalid = {
      ...project,
      panels: {
        ...project.panels,
        "front-body": {
          ...project.panels["front-body"],
          dimensions: { widthMm: -1, heightMm: 10 },
        },
      },
    };
    expect(validateDesignProject(invalid).success).toBe(false);
  });
});
