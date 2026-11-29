import { loadDraft, type CustomisedDraft, type GarmentView } from "./draft";
import {
  createDesignProject,
  createId,
  DESIGN_STORAGE_KEY,
  deserializeDesignProject,
  PROVISIONAL_PANEL_DIMENSIONS,
  replacePanelArtwork,
  serializeDesignProject,
  type ArtworkElement,
  type DesignProject,
  type GarmentPanelId,
} from "./designModel";

export const LEGACY_DESIGN_DRAFT_KEY = "hmlnd.customised.draft.v1";

const legacyFrames: Record<GarmentView, { x: number; y: number; width: number; height: number }> = {
  front: { x: 190, y: 150, width: 220, height: 300 },
  back: { x: 190, y: 150, width: 220, height: 300 },
  "left-sleeve": { x: 55, y: 190, width: 160, height: 180 },
  "right-sleeve": { x: 385, y: 190, width: 160, height: 180 },
};

const legacyPanels: Record<GarmentView, GarmentPanelId> = {
  front: "front-body",
  back: "back-body",
  "left-sleeve": "left-sleeve",
  "right-sleeve": "right-sleeve",
};

type LegacyFabricObject = {
  type?: string;
  left?: number;
  top?: number;
  width?: number;
  height?: number;
  scaleX?: number;
  scaleY?: number;
  angle?: number;
  opacity?: number;
  originX?: string;
  originY?: string;
  text?: string;
  fontFamily?: string;
  fontSize?: number;
  fontWeight?: number | string;
  fill?: string;
  textAlign?: string;
  charSpacing?: number;
  src?: string;
};

export function migrateLegacyDraft(
  draft: CustomisedDraft,
  now = new Date().toISOString(),
): DesignProject {
  let project = createDesignProject({ kind: draft.garment, color: draft.color, now });
  for (const view of Object.keys(legacyPanels) as GarmentView[]) {
    const raw = draft.views[view];
    if (!raw) continue;
    try {
      const parsed = JSON.parse(raw) as { objects?: LegacyFabricObject[] };
      if (!Array.isArray(parsed.objects)) continue;
      const panelId = legacyPanels[view];
      const frame = legacyFrames[view];
      const panelSize = PROVISIONAL_PANEL_DIMENSIONS[panelId];
      const artwork = parsed.objects.flatMap((object, index) => {
        const element = legacyObjectToArtwork(object, index, frame, panelSize);
        return element ? [element] : [];
      });
      project = replacePanelArtwork(project, panelId, artwork);
    } catch {
      // A damaged view is skipped while the other recoverable views are retained.
    }
  }
  return {
    ...project,
    metadata: { ...project.metadata, updatedAt: now },
    designSettings: { ...project.designSettings, activePanelId: "front-body" },
  };
}

export function loadDesignProject(
  storage: Pick<Storage, "getItem"> = localStorage,
): DesignProject | null {
  try {
    const current = storage.getItem(DESIGN_STORAGE_KEY);
    if (current) {
      const project = deserializeDesignProject(current);
      if (project) return project;
    }
    const legacyRaw = storage.getItem(LEGACY_DESIGN_DRAFT_KEY);
    const legacy = legacyRaw ? decodeLegacyDraft(legacyRaw) : loadDraft(storage);
    return legacy ? migrateLegacyDraft(legacy) : null;
  } catch {
    return null;
  }
}

export function saveDesignProject(
  project: DesignProject,
  storage: Pick<Storage, "setItem"> = localStorage,
): void {
  storage.setItem(DESIGN_STORAGE_KEY, serializeDesignProject(project));
}

function decodeLegacyDraft(raw: string): CustomisedDraft | null {
  try {
    const parsed = JSON.parse(raw) as Partial<CustomisedDraft>;
    if (parsed.version !== 1 || !parsed.views) return null;
    const views = parsed.views;
    if (
      !["front", "back", "left-sleeve", "right-sleeve"].every(
        (key) => typeof views[key as GarmentView] === "string",
      )
    )
      return null;
    if (!["T-shirt", "Sweatshirt", "Hoodie"].includes(parsed.garment ?? "")) return null;
    if (!["black", "white", "cream"].includes(parsed.color ?? "")) return null;
    return parsed as CustomisedDraft;
  } catch {
    return null;
  }
}

function legacyObjectToArtwork(
  object: LegacyFabricObject,
  index: number,
  frame: { x: number; y: number; width: number; height: number },
  physical: { widthMm: number; heightMm: number },
): ArtworkElement | null {
  const widthPx = positive(object.width, 40) * positive(object.scaleX, 1);
  const heightPx = positive(object.height, 30) * positive(object.scaleY, 1);
  const originXOffset =
    object.originX === "center" ? widthPx / 2 : object.originX === "right" ? widthPx : 0;
  const originYOffset =
    object.originY === "center" ? heightPx / 2 : object.originY === "bottom" ? heightPx : 0;
  const xPx = finite(object.left, frame.x) - originXOffset - frame.x;
  const yPx = finite(object.top, frame.y) - originYOffset - frame.y;
  const common = {
    id: createId(),
    name: object.text?.trim() || `Artwork ${index + 1}`,
    xMm: (xPx / frame.width) * physical.widthMm,
    yMm: (yPx / frame.height) * physical.heightMm,
    widthMm: (widthPx / frame.width) * physical.widthMm,
    heightMm: (heightPx / frame.height) * physical.heightMm,
    rotationDeg: finite(object.angle, 0),
    opacity: Math.min(1, Math.max(0, finite(object.opacity, 1))),
    zIndex: index,
    visible: true,
    locked: false,
  };
  const type = (object.type ?? "").toLowerCase();
  if (type.includes("text") || type === "itext") {
    return {
      ...common,
      kind: "text",
      text: object.text ?? "",
      fontFamily: object.fontFamily ?? "sans-serif",
      fontSizeMm: (positive(object.fontSize, 30) / frame.width) * physical.widthMm,
      fontWeight: object.fontWeight === "bold" ? "bold" : Number(object.fontWeight) || "normal",
      color: typeof object.fill === "string" ? object.fill : "#171715",
      alignment:
        object.textAlign === "right" || object.textAlign === "center" ? object.textAlign : "left",
      letterSpacingMm: (finite(object.charSpacing, 0) / 1000 / frame.width) * physical.widthMm,
    };
  }
  if (type.includes("image") && object.src) {
    return {
      ...common,
      kind: "image",
      src: object.src,
      sourceWidthPx: positive(object.width, 1),
      sourceHeightPx: positive(object.height, 1),
    };
  }
  return null;
}

function positive(value: number | undefined, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? value : fallback;
}

function finite(value: number | undefined, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}
