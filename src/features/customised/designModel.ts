import { z } from "zod";

export const DESIGN_MODEL_VERSION = 2 as const;
export const DESIGN_STORAGE_KEY = "hmlnd.customised.design.v2";
export const DESIGN_UNITS = ["mm", "cm", "in"] as const;
export type DesignUnit = (typeof DESIGN_UNITS)[number];

export const PANEL_IDS = [
  "front-body",
  "back-body",
  "left-sleeve",
  "right-sleeve",
  "collar",
  "neck-label",
  "pocket",
  "hood",
] as const;
export type GarmentPanelId = (typeof PANEL_IDS)[number];

export type GarmentKind = "T-shirt" | "Sweatshirt" | "Hoodie";
export type GarmentColor = "black" | "white" | "cream";
export type ArtworkKind = "image" | "text" | "shape";
export type ShapeKind = "rectangle" | "circle" | "triangle" | "line";
export type FabricMaterial =
  "cotton" | "cotton-blend" | "polyester" | "rib-knit" | "fleece" | "mesh" | "piqué";

export interface PhysicalSize {
  widthMm: number;
  heightMm: number;
}

export interface ArtworkBase extends PhysicalSize {
  id: string;
  kind: ArtworkKind;
  name: string;
  /** Top-left position, relative to this panel, in millimetres. */
  xMm: number;
  yMm: number;
  rotationDeg: number;
  opacity: number;
  zIndex: number;
  visible: boolean;
  locked: boolean;
}

export interface ImageArtwork extends ArtworkBase {
  kind: "image";
  src: string;
  sourceWidthPx: number;
  sourceHeightPx: number;
  crop?: { xPx: number; yPx: number; widthPx: number; heightPx: number };
  surfaceAnchor?: {
    meshName: string;
    faceIndex: number;
    uv: { x: number; y: number };
    point: [number, number, number];
    normal: [number, number, number];
    widthUv: number;
    heightUv: number;
  };
}

export interface TextArtwork extends ArtworkBase {
  kind: "text";
  text: string;
  fontFamily: string;
  fontSizeMm: number;
  fontWeight: number | "normal" | "bold";
  color: string;
  alignment: "left" | "center" | "right";
  letterSpacingMm: number;
}

export interface ShapeArtwork extends ArtworkBase {
  kind: "shape";
  shape: ShapeKind;
  fill: string;
  stroke: string;
  strokeWidthMm: number;
}

export type ArtworkElement = ImageArtwork | TextArtwork | ShapeArtwork;

export interface PanelFabricSettings {
  color: string;
  material: FabricMaterial;
  roughness: number;
  brightness: number;
  texture: number;
  wrinkles: number;
  knitScale: number;
}

export interface GarmentPanel {
  id: GarmentPanelId;
  name: string;
  dimensions: PhysicalSize;
  dimensionsStatus: "provisional" | "approved";
  coordinateUnit: "mm";
  artwork: ArtworkElement[];
  fabric: PanelFabricSettings;
  backgroundColor: string;
}

export interface DesignProject {
  schemaVersion: typeof DESIGN_MODEL_VERSION;
  metadata: {
    id: string;
    name: string;
    createdAt: string;
    updatedAt: string;
  };
  garment: {
    kind: GarmentKind;
    variant: string;
    color: GarmentColor;
  };
  /** All stable panel slots are retained when garment types change. */
  panels: Record<GarmentPanelId, GarmentPanel>;
  fabric: PanelFabricSettings;
  designSettings: {
    displayUnit: DesignUnit;
    activePanelId: GarmentPanelId;
    zoom: number;
    snapToCenter: boolean;
    showGuides: boolean;
  };
}

export const PROVISIONAL_PANEL_DIMENSIONS: Record<GarmentPanelId, PhysicalSize> = {
  "front-body": { widthMm: 420, heightMm: 560 },
  "back-body": { widthMm: 420, heightMm: 560 },
  "left-sleeve": { widthMm: 280, heightMm: 190 },
  "right-sleeve": { widthMm: 280, heightMm: 190 },
  collar: { widthMm: 410, heightMm: 85 },
  "neck-label": { widthMm: 80, heightMm: 45 },
  pocket: { widthMm: 150, heightMm: 170 },
  hood: { widthMm: 330, heightMm: 360 },
};

export const PANEL_LABELS: Record<GarmentPanelId, string> = {
  "front-body": "Front body",
  "back-body": "Back body",
  "left-sleeve": "Left sleeve",
  "right-sleeve": "Right sleeve",
  collar: "Collar",
  "neck-label": "Neck label",
  pocket: "Pocket",
  hood: "Hood",
};

export const GARMENT_PANELS: Record<GarmentKind, GarmentPanelId[]> = {
  "T-shirt": [
    "front-body",
    "back-body",
    "left-sleeve",
    "right-sleeve",
    "collar",
    "neck-label",
    "pocket",
  ],
  Sweatshirt: [
    "front-body",
    "back-body",
    "left-sleeve",
    "right-sleeve",
    "collar",
    "neck-label",
    "pocket",
  ],
  Hoodie: [
    "front-body",
    "back-body",
    "left-sleeve",
    "right-sleeve",
    "collar",
    "neck-label",
    "pocket",
    "hood",
  ],
};

export const DEFAULT_FABRIC: PanelFabricSettings = {
  color: "#e9e1d2",
  material: "cotton",
  roughness: 0.72,
  brightness: 1,
  texture: 0.45,
  wrinkles: 0.35,
  knitScale: 1,
};

export function millimetresToUnit(valueMm: number, unit: DesignUnit): number {
  if (unit === "cm") return valueMm / 10;
  if (unit === "in") return valueMm / 25.4;
  return valueMm;
}

export function unitToMillimetres(value: number, unit: DesignUnit): number {
  if (unit === "cm") return value * 10;
  if (unit === "in") return value * 25.4;
  return value;
}

export function createDesignProject(
  options: {
    id?: string;
    name?: string;
    kind?: GarmentKind;
    variant?: string;
    color?: GarmentColor;
    now?: string;
  } = {},
): DesignProject {
  const now = options.now ?? new Date().toISOString();
  const garmentColor = options.color ?? "cream";
  const panels = Object.fromEntries(
    PANEL_IDS.map((id) => {
      const dimensions = PROVISIONAL_PANEL_DIMENSIONS[id];
      const fabric = { ...DEFAULT_FABRIC, color: colorHex(garmentColor) };
      return [
        id,
        {
          id,
          name: PANEL_LABELS[id],
          dimensions: { ...dimensions },
          dimensionsStatus: "provisional" as const,
          coordinateUnit: "mm" as const,
          artwork: [],
          fabric,
          backgroundColor: fabric.color,
        },
      ];
    }),
  ) as unknown as Record<GarmentPanelId, GarmentPanel>;
  return {
    schemaVersion: DESIGN_MODEL_VERSION,
    metadata: {
      id: options.id ?? createId(),
      name: options.name ?? "Untitled design",
      createdAt: now,
      updatedAt: now,
    },
    garment: {
      kind: options.kind ?? "T-shirt",
      variant: options.variant ?? "regular",
      color: garmentColor,
    },
    panels,
    fabric: { ...DEFAULT_FABRIC, color: colorHex(garmentColor) },
    designSettings: {
      displayUnit: "cm",
      activePanelId: "front-body",
      zoom: 1,
      snapToCenter: true,
      showGuides: true,
    },
  };
}

export function colorHex(color: GarmentColor): string {
  return color === "black" ? "#191919" : color === "white" ? "#ffffff" : "#e9e1d2";
}

export function createId(): string {
  return (
    globalThis.crypto?.randomUUID?.() ??
    `hmlnd-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
  );
}

export function physicalToScreen(valueMm: number, panelMm: number, panelScreenPx: number): number {
  return (valueMm / panelMm) * panelScreenPx;
}

export function screenToPhysical(valuePx: number, panelScreenPx: number, panelMm: number): number {
  return (valuePx / panelScreenPx) * panelMm;
}

export function placeArtwork(
  artwork: ArtworkElement,
  position: Pick<ArtworkBase, "xMm" | "yMm">,
  panel: GarmentPanel,
): ArtworkElement {
  const maxX = Math.max(0, panel.dimensions.widthMm - artwork.widthMm);
  const maxY = Math.max(0, panel.dimensions.heightMm - artwork.heightMm);
  return {
    ...artwork,
    xMm: clamp(position.xMm, 0, maxX),
    yMm: clamp(position.yMm, 0, maxY),
  };
}

export function replacePanelArtwork(
  project: DesignProject,
  panelId: GarmentPanelId,
  artwork: ArtworkElement[],
): DesignProject {
  const normalized = artwork.map((item, index) => ({ ...item, zIndex: index }));
  return touchProject({
    ...project,
    panels: {
      ...project.panels,
      [panelId]: { ...project.panels[panelId], artwork: normalized },
    },
  });
}

export function reorderArtwork(
  items: ArtworkElement[],
  id: string,
  direction: "forward" | "backward" | "front" | "back",
): ArtworkElement[] {
  const from = items.findIndex((item) => item.id === id);
  if (from < 0) return items;
  const to =
    direction === "front"
      ? items.length - 1
      : direction === "back"
        ? 0
        : from + (direction === "forward" ? 1 : -1);
  if (to < 0 || to >= items.length || to === from) return items;
  const next = [...items];
  const [item] = next.splice(from, 1);
  if (!item) return items;
  next.splice(to, 0, item);
  return next.map((artwork, zIndex) => ({ ...artwork, zIndex }));
}

export function touchProject(
  project: DesignProject,
  updatedAt = new Date().toISOString(),
): DesignProject {
  return { ...project, metadata: { ...project.metadata, updatedAt } };
}

const artworkBaseSchema = z.object({
  id: z.string().min(1),
  name: z.string(),
  xMm: z.number().finite(),
  yMm: z.number().finite(),
  widthMm: z.number().positive().finite(),
  heightMm: z.number().positive().finite(),
  rotationDeg: z.number().finite(),
  opacity: z.number().min(0).max(1),
  zIndex: z.number().int().nonnegative(),
  visible: z.boolean(),
  locked: z.boolean(),
});

const artworkSchema = z.discriminatedUnion("kind", [
  artworkBaseSchema.extend({
    kind: z.literal("image"),
    src: z.string().min(1),
    sourceWidthPx: z.number().positive(),
    sourceHeightPx: z.number().positive(),
    crop: z
      .object({
        xPx: z.number(),
        yPx: z.number(),
        widthPx: z.number().positive(),
        heightPx: z.number().positive(),
      })
      .optional(),
    surfaceAnchor: z
      .object({
        meshName: z.string(),
        faceIndex: z.number().int(),
        uv: z.object({ x: z.number(), y: z.number() }),
        point: z.tuple([z.number(), z.number(), z.number()]),
        normal: z.tuple([z.number(), z.number(), z.number()]),
        widthUv: z.number().positive(),
        heightUv: z.number().positive(),
      })
      .optional(),
  }),
  artworkBaseSchema.extend({
    kind: z.literal("text"),
    text: z.string(),
    fontFamily: z.string(),
    fontSizeMm: z.number().positive(),
    fontWeight: z.union([z.number(), z.literal("normal"), z.literal("bold")]),
    color: z.string(),
    alignment: z.enum(["left", "center", "right"]),
    letterSpacingMm: z.number(),
  }),
  artworkBaseSchema.extend({
    kind: z.literal("shape"),
    shape: z.enum(["rectangle", "circle", "triangle", "line"]),
    fill: z.string(),
    stroke: z.string(),
    strokeWidthMm: z.number().nonnegative(),
  }),
]);

const fabricSchema = z.object({
  color: z.string(),
  material: z.enum(["cotton", "cotton-blend", "polyester", "rib-knit", "fleece", "mesh", "piqué"]),
  roughness: z.number().min(0).max(1),
  brightness: z.number().min(0).max(2),
  texture: z.number().min(0).max(1),
  wrinkles: z.number().min(0).max(1),
  knitScale: z.number().positive(),
});

const panelSchema = z.object({
  id: z.enum(PANEL_IDS),
  name: z.string(),
  dimensions: z.object({ widthMm: z.number().positive(), heightMm: z.number().positive() }),
  dimensionsStatus: z.enum(["provisional", "approved"]),
  coordinateUnit: z.literal("mm"),
  artwork: z.array(artworkSchema),
  fabric: fabricSchema,
  backgroundColor: z.string(),
});

const designProjectSchema = z.object({
  schemaVersion: z.literal(DESIGN_MODEL_VERSION),
  metadata: z.object({
    id: z.string().min(1),
    name: z.string().min(1),
    createdAt: z.string(),
    updatedAt: z.string(),
  }),
  garment: z.object({
    kind: z.enum(["T-shirt", "Sweatshirt", "Hoodie"]),
    variant: z.string(),
    color: z.enum(["black", "white", "cream"]),
  }),
  panels: z.record(z.enum(PANEL_IDS), panelSchema),
  fabric: fabricSchema,
  designSettings: z.object({
    displayUnit: z.enum(DESIGN_UNITS),
    activePanelId: z.enum(PANEL_IDS),
    zoom: z.number().positive(),
    snapToCenter: z.boolean(),
    showGuides: z.boolean(),
  }),
});

export type DesignValidationResult =
  { success: true; data: DesignProject } | { success: false; error: z.ZodError };

export function validateDesignProject(value: unknown): DesignValidationResult {
  const parsed = designProjectSchema.safeParse(value);
  return parsed.success
    ? { success: true, data: parsed.data as DesignProject }
    : { success: false, error: parsed.error };
}

export function serializeDesignProject(project: DesignProject): string {
  const validated = validateDesignProject(project);
  if (!validated.success) throw validated.error;
  return JSON.stringify(validated.data);
}

export function deserializeDesignProject(raw: string): DesignProject | null {
  try {
    const result = validateDesignProject(JSON.parse(raw) as unknown);
    return result.success ? result.data : null;
  } catch {
    return null;
  }
}

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}
