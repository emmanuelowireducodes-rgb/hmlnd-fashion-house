import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Canvas,
  Circle,
  FabricImage,
  IText,
  Line,
  Rect,
  Triangle,
  type FabricObject,
} from "fabric";
import {
  ArrowLeft,
  BringToFront,
  Check,
  ChevronDown,
  Copy,
  Eye,
  EyeOff,
  Layers3,
  Lock,
  LockKeyholeOpen,
  Redo2,
  RotateCcw,
  Save,
  Shirt,
  Trash2,
  Type,
  Undo2,
  Upload,
} from "lucide-react";
import { Logo } from "@/components/site/Logo";
import {
  canRedo,
  canUndo,
  createDesignHistory,
  recordDesignHistory,
  redoDesignHistory,
  undoDesignHistory,
  type DesignHistory,
} from "./designHistory";
import {
  colorHex,
  createDesignProject,
  createId,
  GARMENT_PANELS,
  millimetresToUnit,
  PANEL_IDS,
  PANEL_LABELS,
  physicalToScreen,
  replacePanelArtwork,
  screenToPhysical,
  touchProject,
  unitToMillimetres,
  type ArtworkElement,
  type DesignProject,
  type DesignUnit,
  type GarmentColor,
  type GarmentKind,
  type GarmentPanel,
  type GarmentPanelId,
  type ImageArtwork,
  type PanelFabricSettings,
  type ShapeArtwork,
  type ShapeKind,
  type TextArtwork,
} from "./designModel";
import { loadDesignProject, saveDesignProject } from "./designPersistence";
import { Garment3DViewer } from "./Garment3DViewer";

const GARMENTS: GarmentKind[] = ["T-shirt", "Sweatshirt", "Hoodie"];
const COLORS: GarmentColor[] = ["black", "white", "cream"];
const CANVAS_SIZE = 600;
const PANEL_FRAME: Record<GarmentPanelId, { x: number; y: number; width: number; height: number }> =
  {
    "front-body": { x: 190, y: 150, width: 220, height: 300 },
    "back-body": { x: 190, y: 150, width: 220, height: 300 },
    "left-sleeve": { x: 55, y: 190, width: 160, height: 180 },
    "right-sleeve": { x: 385, y: 190, width: 160, height: 180 },
    collar: { x: 215, y: 75, width: 170, height: 70 },
    "neck-label": { x: 260, y: 95, width: 80, height: 45 },
    pocket: { x: 225, y: 235, width: 150, height: 170 },
    hood: { x: 200, y: 80, width: 200, height: 230 },
  };
const DESIGN_UV_CHART = {
  "front-body": { u0: 0.0678, u1: 0.5109, v0: 0.0863, v1: 0.6399 },
  "back-body": { u0: 0.5176, u1: 0.9607, v0: 0.0863, v1: 0.6399 },
  "left-sleeve": { u0: 0.1163, u1: 0.4626, v0: 0.7857, v1: 0.9579 },
  "right-sleeve": { u0: 0.5371, u1: 0.8833, v0: 0.7857, v1: 0.9579 },
} as const;

type FabricDesignObject = FabricObject & {
  designId?: string;
  designName?: string;
  cropX?: number;
  cropY?: number;
  designSrc?: string;
  charSpacing?: number;
  fontSize?: number;
  fontFamily?: string;
  fontWeight?: number | string;
  textAlign?: string;
  text?: string;
  fill?: string;
  stroke?: string;
  strokeWidth?: number;
  getSrc?: () => string;
};

const unitAbbreviation: Record<DesignUnit, string> = { mm: "mm", cm: "cm", in: "in" };

function getPanelPath(panelId: GarmentPanelId, garment: GarmentKind): string {
  if (panelId === "left-sleeve") return "M170 190 L70 220 L110 360 L210 325 Z";
  if (panelId === "right-sleeve") return "M430 190 L530 220 L490 360 L390 325 Z";
  if (panelId === "collar") return "M215 110 Q300 55 385 110 L360 145 Q300 112 240 145 Z";
  if (panelId === "neck-label") return "M260 95 H340 V140 H260 Z";
  if (panelId === "pocket") return "M225 235 H375 V385 Q300 420 225 385 Z";
  if (panelId === "hood")
    return "M200 290 Q190 100 300 75 Q410 100 400 290 L365 270 Q365 150 300 135 Q235 150 235 270 Z";
  if (garment === "Sweatshirt")
    return "M220 105 L155 130 L65 245 L125 285 L180 230 L180 480 L420 480 L420 230 L475 285 L535 245 L445 130 L380 105 Z";
  if (garment === "Hoodie")
    return "M220 105 Q300 10 380 105 L445 130 L520 205 L465 260 L425 225 L425 480 L175 480 L175 225 L135 260 L80 205 L155 130 Z";
  return "M220 105 L155 130 L80 205 L135 260 L175 225 L175 480 L425 480 L425 225 L465 260 L520 205 L445 130 L380 105 Z";
}

function legacyViewName(panelId: GarmentPanelId): string {
  if (panelId === "front-body") return "Front";
  if (panelId === "back-body") return "Back";
  return PANEL_LABELS[panelId];
}

function objectDesignId(object: FabricObject): string {
  const designObject = object as FabricDesignObject;
  if (!designObject.designId) designObject.designId = createId();
  return designObject.designId;
}

function safeColor(value: unknown, fallback: string): string {
  return typeof value === "string" && value.startsWith("#") ? value : fallback;
}

export function CustomisedEditor({ onExit }: { onExit: () => void }) {
  const canvasElement = useRef<HTMLCanvasElement>(null);
  const canvasRef = useRef<Canvas | null>(null);
  const projectRef = useRef<DesignProject>(createDesignProject());
  const historyRef = useRef<DesignHistory<DesignProject>>(createDesignHistory(projectRef.current));
  const panelIdRef = useRef<GarmentPanelId>("front-body");
  const hydrating = useRef(false);
  const syncRef = useRef<() => DesignProject>(() => projectRef.current);
  const spaceHeld = useRef(false);
  const shortcutHandlers = useRef<{
    undo: () => void;
    redo: () => void;
    addText: () => void;
    deleteSelection: () => void;
  }>({
    undo: () => undefined,
    redo: () => undefined,
    addText: () => undefined,
    deleteSelection: () => undefined,
  });
  const panStart = useRef<{ x: number; y: number; tx: number; ty: number } | null>(null);
  const [project, setProject] = useState(projectRef.current);
  const [panelId, setPanelId] = useState<GarmentPanelId>("front-body");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  const [guideX, setGuideX] = useState(false);
  const [guideY, setGuideY] = useState(false);
  const [notice, setNotice] = useState("");
  const [uploadedImages, setUploadedImages] = useState<
    Array<{
      id: string;
      name: string;
      src: string;
      width: number;
      height: number;
      image: HTMLImageElement;
    }>
  >([]);
  const [placementImageId, setPlacementImageId] = useState<string | null>(null);
  const [cameraMode, setCameraMode] = useState(true);
  const [isArtworkDragging, setIsArtworkDragging] = useState(false);
  const dragUpdateAt = useRef(0);
  const dragStartSnapshot = useRef<DesignProject | null>(null);
  const [busy, setBusy] = useState(true);
  const [saving, setSaving] = useState(false);
  const [canUndoState, setCanUndoState] = useState(false);
  const [canRedoState, setCanRedoState] = useState(false);
  const stageMode = "3d" as const;

  projectRef.current = project;
  panelIdRef.current = panelId;
  const garment = project.garment.kind;
  const color = project.garment.color;
  const activePanel = project.panels[panelId];
  const panelFrame = PANEL_FRAME[panelId];
  const selectedFabric = canvasRef.current?.getActiveObjects() ?? [];
  const selectedElement = useMemo(
    () => activePanel.artwork.find((item) => item.id === selectedId) ?? null,
    [activePanel.artwork, selectedId],
  );
  const selectedSurfaceArtwork = useMemo(() => {
    if (!selectedElement) return null;
    if (selectedElement.kind === "image" && selectedElement.surfaceAnchor) {
      return {
        id: selectedElement.id,
        surface: panelId as "front-body" | "back-body" | "left-sleeve" | "right-sleeve",
        uv: selectedElement.surfaceAnchor.uv,
        widthUv: selectedElement.surfaceAnchor.widthUv,
        heightUv: selectedElement.surfaceAnchor.heightUv,
        rotationDeg: selectedElement.rotationDeg,
      };
    }
    if (!(panelId in DESIGN_UV_CHART)) return null;
    const chart = DESIGN_UV_CHART[panelId as keyof typeof DESIGN_UV_CHART];
    return {
      id: selectedElement.id,
      surface: panelId as "front-body" | "back-body" | "left-sleeve" | "right-sleeve",
      uv: {
        x:
          chart.u0 +
          ((selectedElement.xMm + selectedElement.widthMm / 2) / activePanel.dimensions.widthMm) *
            (chart.u1 - chart.u0),
        y:
          chart.v1 -
          ((selectedElement.yMm + selectedElement.heightMm / 2) / activePanel.dimensions.heightMm) *
            (chart.v1 - chart.v0),
      },
      widthUv: (selectedElement.widthMm / activePanel.dimensions.widthMm) * (chart.u1 - chart.u0),
      heightUv:
        (selectedElement.heightMm / activePanel.dimensions.heightMm) * (chart.v1 - chart.v0),
      rotationDeg: selectedElement.rotationDeg,
    };
  }, [selectedElement, panelId, activePanel.dimensions]);
  const availablePanels = GARMENT_PANELS[garment];

  const setProjectAndRecord = useCallback((next: DesignProject, record = true) => {
    projectRef.current = next;
    setProject(next);
    if (record) {
      historyRef.current = recordDesignHistory(historyRef.current, next);
      setCanUndoState(canUndo(historyRef.current));
      setCanRedoState(canRedo(historyRef.current));
    }
  }, []);

  const handleArtworkDragState = useCallback(
    (dragging: boolean) => {
      setIsArtworkDragging(dragging);
      if (dragging) {
        dragStartSnapshot.current = projectRef.current;
        return;
      }
      if (dragStartSnapshot.current && projectRef.current !== dragStartSnapshot.current) {
        // Live updates are intentionally unrecorded during the gesture; commit
        // the one persistent artwork object's final transform once on release.
        setProjectAndRecord(projectRef.current, true);
      }
      dragStartSnapshot.current = null;
    },
    [setProjectAndRecord],
  );

  const handleSurfaceArtworkTransform = useCallback(
    (transform: { widthUv: number; heightUv: number; rotationDeg: number }) => {
      if (!selectedId) return;
      const current = projectRef.current;
      const surfaceId = PANEL_IDS.find((id) =>
        current.panels[id].artwork.some((item) => item.id === selectedId),
      );
      if (!surfaceId) return;
      const panel = current.panels[surfaceId];
      const panels = { ...current.panels };
      panels[surfaceId] = {
        ...panel,
        artwork: panel.artwork.map((item) => {
          if (item.id !== selectedId || item.kind !== "image" || !item.surfaceAnchor) return item;
          return {
            ...item,
            widthMm: Math.max(1, transform.widthUv * panel.dimensions.widthMm),
            heightMm: Math.max(1, transform.heightUv * panel.dimensions.heightMm),
            rotationDeg: transform.rotationDeg,
            surfaceAnchor: {
              ...item.surfaceAnchor,
              widthUv: transform.widthUv,
              heightUv: transform.heightUv,
            },
          };
        }),
      };
      setProjectAndRecord({ ...current, panels }, false);
    },
    [selectedId, setProjectAndRecord],
  );

  const objectsToPanel = useCallback(
    (instance: Canvas, targetProject = projectRef.current): DesignProject => {
      const selectedPanelId = panelIdRef.current;
      const panel = targetProject.panels[selectedPanelId];
      const frame = PANEL_FRAME[selectedPanelId];
      const canvasArtwork = instance
        .getObjects()
        .map((object, zIndex): ArtworkElement | null => {
          const item = object as FabricDesignObject;
          const existing = panel.artwork.find((entry) => entry.id === item.designId);
          const id = objectDesignId(object);
          const base = {
            id,
            name:
              item.designName ||
              (item.text?.trim() ? item.text.trim().slice(0, 32) : `Artwork ${zIndex + 1}`),
            xMm: screenToPhysical(
              (object.left ?? 0) - frame.x,
              frame.width,
              panel.dimensions.widthMm,
            ),
            yMm: screenToPhysical(
              (object.top ?? 0) - frame.y,
              frame.height,
              panel.dimensions.heightMm,
            ),
            widthMm: screenToPhysical(
              object.getScaledWidth(),
              frame.width,
              panel.dimensions.widthMm,
            ),
            heightMm: screenToPhysical(
              object.getScaledHeight(),
              frame.height,
              panel.dimensions.heightMm,
            ),
            rotationDeg: object.angle ?? 0,
            opacity: object.opacity ?? 1,
            zIndex,
            visible: object.visible,
            locked: !object.selectable,
          };
          const type = (object.type ?? object.constructor.name).toLowerCase();
          if (type.includes("image")) {
            const image = object as FabricImage & FabricDesignObject;
            const src = image.getSrc?.() ?? image.designSrc;
            if (!src) return null;
            return {
              ...base,
              kind: "image",
              src,
              sourceWidthPx: existing?.kind === "image" ? existing.sourceWidthPx : image.width || 1,
              sourceHeightPx:
                existing?.kind === "image" ? existing.sourceHeightPx : image.height || 1,
              ...(existing?.kind === "image" && existing.surfaceAnchor
                ? { surfaceAnchor: existing.surfaceAnchor }
                : {}),
              ...(image.width && image.height && (image.cropX || image.cropY)
                ? {
                    crop: {
                      xPx: image.cropX ?? 0,
                      yPx: image.cropY ?? 0,
                      widthPx: image.width,
                      heightPx: image.height,
                    },
                  }
                : {}),
            } satisfies ImageArtwork;
          }
          if (type.includes("text")) {
            const fontSizeMm = screenToPhysical(
              (item.fontSize ?? 24) * (object.scaleY ?? 1),
              frame.height,
              panel.dimensions.heightMm,
            );
            return {
              ...base,
              kind: "text",
              text: item.text ?? "",
              fontFamily: item.fontFamily ?? "sans-serif",
              fontSizeMm: Math.max(0.1, fontSizeMm),
              fontWeight: item.fontWeight === "bold" ? "bold" : Number(item.fontWeight) || "normal",
              color: safeColor(item.fill, colorHex(targetProject.garment.color)),
              alignment:
                item.textAlign === "center" || item.textAlign === "right" ? item.textAlign : "left",
              letterSpacingMm: screenToPhysical(
                (item.charSpacing ?? 0) / 1000,
                frame.width,
                panel.dimensions.widthMm,
              ),
            } satisfies TextArtwork;
          }
          if (["rect", "circle", "triangle", "line"].includes(type)) {
            return {
              ...base,
              kind: "shape",
              shape: type === "rect" ? "rectangle" : (type as ShapeKind),
              fill: safeColor(item.fill, "#a98653"),
              stroke: safeColor(item.stroke, "#171715"),
              strokeWidthMm: screenToPhysical(
                item.strokeWidth ?? 1,
                frame.width,
                panel.dimensions.widthMm,
              ),
            } satisfies ShapeArtwork;
          }
          return null;
        })
        .filter((item): item is ArtworkElement => item !== null);
      const canvasIds = new Set(canvasArtwork.map((item) => item.id));
      const anchoredArtwork = panel.artwork.filter(
        (item) => item.kind === "image" && item.surfaceAnchor && !canvasIds.has(item.id),
      );
      const artwork = [...canvasArtwork, ...anchoredArtwork];
      return replacePanelArtwork(targetProject, selectedPanelId, artwork);
    },
    [],
  );

  syncRef.current = () => {
    const instance = canvasRef.current;
    if (!instance || hydrating.current) return projectRef.current;
    return objectsToPanel(instance);
  };

  const syncCanvasToModel = useCallback(
    (record = true) => {
      const instance = canvasRef.current;
      if (!instance || hydrating.current) return projectRef.current;
      const next = objectsToPanel(instance);
      setProjectAndRecord(next, record);
      return next;
    },
    [objectsToPanel, setProjectAndRecord],
  );

  const renderPanel = useCallback(async (targetPanelId: GarmentPanelId) => {
    const instance = canvasRef.current;
    if (!instance) return;
    const panel = projectRef.current.panels[targetPanelId];
    const frame = PANEL_FRAME[targetPanelId];
    hydrating.current = true;
    setBusy(true);
    try {
      instance.clear();
      const sorted = [...panel.artwork].sort((a, b) => a.zIndex - b.zIndex);
      for (const element of sorted) {
        let object: FabricObject;
        const left = frame.x + physicalToScreen(element.xMm, panel.dimensions.widthMm, frame.width);
        const top =
          frame.y + physicalToScreen(element.yMm, panel.dimensions.heightMm, frame.height);
        const width = physicalToScreen(element.widthMm, panel.dimensions.widthMm, frame.width);
        const height = physicalToScreen(element.heightMm, panel.dimensions.heightMm, frame.height);
        const controls = {
          left,
          top,
          angle: element.rotationDeg,
          opacity: element.opacity,
          visible: element.visible,
          selectable: !element.locked,
          evented: !element.locked,
          cornerColor: "#9d8058",
          transparentCorners: false,
          originX: "left" as const,
          originY: "top" as const,
        };
        if (element.kind === "image") {
          const image = await FabricImage.fromURL(element.src);
          if (element.crop)
            image.set({
              cropX: element.crop.xPx,
              cropY: element.crop.yPx,
              width: element.crop.widthPx,
              height: element.crop.heightPx,
            });
          image.set({
            ...controls,
            scaleX: width / Math.max(1, image.width),
            scaleY: height / Math.max(1, image.height),
            lockUniScaling: !element.crop,
          });
          (image as FabricDesignObject).designSrc = element.src;
          object = image;
        } else if (element.kind === "text") {
          const text = new IText(element.text, {
            ...controls,
            fontFamily: element.fontFamily,
            fontSize: physicalToScreen(element.fontSizeMm, panel.dimensions.heightMm, frame.height),
            fontWeight: element.fontWeight,
            fill: element.color,
            textAlign: element.alignment,
            charSpacing:
              physicalToScreen(element.letterSpacingMm, panel.dimensions.widthMm, frame.width) *
              1000,
            editable: !element.locked,
          });
          if (text.width > 0) text.scaleX = width / text.width;
          if (text.height > 0) text.scaleY = height / text.height;
          object = text;
        } else {
          const shape = makeShape(
            element.shape,
            width,
            height,
            element.fill,
            element.stroke,
            physicalToScreen(element.strokeWidthMm, panel.dimensions.widthMm, frame.width),
          );
          shape.set(controls);
          object = shape;
        }
        const designObject = object as FabricDesignObject;
        designObject.designId = element.id;
        designObject.designName = element.name;
        instance.add(object);
      }
      instance.requestRenderAll();
      setSelectedId(null);
    } catch {
      setNotice("Some artwork could not be restored. The saved design data remains available.");
    } finally {
      hydrating.current = false;
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    const instance = canvasElement.current;
    if (!instance) return;
    const fabricCanvas = new Canvas(instance, {
      width: CANVAS_SIZE,
      height: CANVAS_SIZE,
      preserveObjectStacking: true,
      selection: true,
      stopContextMenu: true,
    });
    canvasRef.current = fabricCanvas;

    const keepInsidePanel = (object: FabricObject) => {
      const frame = PANEL_FRAME[panelIdRef.current];
      const bounds = object.getBoundingRect();
      const panelRight = frame.x + frame.width;
      const panelBottom = frame.y + frame.height;
      const minLeft = frame.x + (object.left ?? 0) - bounds.left;
      const maxLeft = panelRight - bounds.width + (object.left ?? 0) - bounds.left;
      const minTop = frame.y + (object.top ?? 0) - bounds.top;
      const maxTop = panelBottom - bounds.height + (object.top ?? 0) - bounds.top;
      let left = Math.min(maxLeft, Math.max(minLeft, object.left ?? 0));
      let top = Math.min(maxTop, Math.max(minTop, object.top ?? 0));
      let snappedX = false;
      let snappedY = false;
      if (
        projectRef.current.designSettings.snapToCenter &&
        Math.abs(bounds.left + bounds.width / 2 - (frame.x + frame.width / 2)) < 8
      ) {
        left = frame.x + (frame.width - object.getScaledWidth()) / 2;
        snappedX = true;
      }
      if (
        projectRef.current.designSettings.snapToCenter &&
        Math.abs(bounds.top + bounds.height / 2 - (frame.y + frame.height / 2)) < 8
      ) {
        top = frame.y + (frame.height - object.getScaledHeight()) / 2;
        snappedY = true;
      }
      setGuideX(snappedX);
      setGuideY(snappedY);
      if (left !== object.left || top !== object.top) {
        object.set({ left, top });
        object.setCoords();
      }
    };

    const refreshSelection = () => {
      const selected = fabricCanvas.getActiveObject();
      setSelectedId(selected ? objectDesignId(selected) : null);
    };
    const onAddedOrRemoved = () => {
      if (!hydrating.current) syncRef.current();
      if (!hydrating.current) {
        const next = syncRef.current();
        projectRef.current = next;
        setProject(next);
        historyRef.current = recordDesignHistory(historyRef.current, next);
        setCanUndoState(canUndo(historyRef.current));
        setCanRedoState(canRedo(historyRef.current));
      }
      refreshSelection();
    };
    fabricCanvas.on("object:moving", (event) => {
      if (event.target) keepInsidePanel(event.target);
      syncCanvasToModel(false);
    });
    fabricCanvas.on("object:scaling", (event) => {
      if (event.target) keepInsidePanel(event.target);
      syncCanvasToModel(false);
    });
    fabricCanvas.on("object:rotating", (event) => {
      if (event.target) keepInsidePanel(event.target);
      syncCanvasToModel(false);
    });
    fabricCanvas.on("object:modified", () => {
      setGuideX(false);
      setGuideY(false);
      syncCanvasToModel();
    });
    fabricCanvas.on("object:added", onAddedOrRemoved);
    fabricCanvas.on("object:removed", onAddedOrRemoved);
    fabricCanvas.on("selection:created", refreshSelection);
    fabricCanvas.on("selection:updated", refreshSelection);
    fabricCanvas.on("selection:cleared", refreshSelection);
    fabricCanvas.on("text:changed", () => syncCanvasToModel());
    fabricCanvas.on("text:editing:exited", () => syncCanvasToModel());

    let pan: { x: number; y: number; tx: number; ty: number } | null = null;
    fabricCanvas.on("mouse:down", (event) => {
      const e = event.e as MouseEvent;
      if (!spaceHeld.current && e.button !== 1) return;
      const transform = fabricCanvas.viewportTransform;
      pan = { x: e.clientX, y: e.clientY, tx: transform[4], ty: transform[5] };
      panStart.current = pan;
      fabricCanvas.selection = false;
      fabricCanvas.setCursor("grabbing");
    });
    fabricCanvas.on("mouse:move", (event) => {
      if (!pan) return;
      const e = event.e as MouseEvent;
      const transform = [
        ...fabricCanvas.viewportTransform,
      ] as typeof fabricCanvas.viewportTransform;
      transform[4] = pan.tx + e.clientX - pan.x;
      transform[5] = pan.ty + e.clientY - pan.y;
      fabricCanvas.setViewportTransform(transform);
      fabricCanvas.requestRenderAll();
    });
    fabricCanvas.on("mouse:up", () => {
      if (!pan) return;
      pan = null;
      panStart.current = null;
      fabricCanvas.selection = true;
      fabricCanvas.setCursor("default");
    });

    const restored = loadDesignProject() ?? createDesignProject();
    projectRef.current = restored;
    historyRef.current = createDesignHistory(restored);
    panelIdRef.current = restored.designSettings.activePanelId;
    setProject(restored);
    setPanelId(restored.designSettings.activePanelId);
    setZoom(restored.designSettings.zoom);
    setCanUndoState(false);
    setCanRedoState(false);
    void renderPanel(restored.designSettings.activePanelId);

    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const typing = target?.matches("input, textarea, select, [contenteditable='true']");
      if (event.code === "Space" && !typing) {
        spaceHeld.current = true;
        event.preventDefault();
      }
      if (typing) return;
      const command = event.ctrlKey || event.metaKey;
      if (command && event.key.toLowerCase() === "z") {
        event.preventDefault();
        if (event.shiftKey) shortcutHandlers.current.redo();
        else shortcutHandlers.current.undo();
      } else if (command && event.key.toLowerCase() === "y") {
        event.preventDefault();
        shortcutHandlers.current.redo();
      } else if (!command && event.key.toLowerCase() === "t") {
        event.preventDefault();
        shortcutHandlers.current.addText();
      } else if (
        (event.key === "Delete" || event.key === "Backspace") &&
        fabricCanvas.getActiveObjects().length
      ) {
        event.preventDefault();
        shortcutHandlers.current.deleteSelection();
      } else if (event.key === "Escape") {
        fabricCanvas.discardActiveObject();
        fabricCanvas.requestRenderAll();
      }
    };
    const onKeyUp = (event: KeyboardEvent) => {
      if (event.code === "Space") spaceHeld.current = false;
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      fabricCanvas.dispose();
      canvasRef.current = null;
    };
    // Canvas is mounted once; event handlers read the latest model through refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (canvasRef.current) void renderPanel(panelId);
    // Panel switching is the only render trigger; model edits are serialized from Fabric.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [panelId]);

  const selectPanel = (nextId: GarmentPanelId) => {
    if (nextId === panelId || busy) return;
    syncCanvasToModel(false);
    const nextProject = {
      ...projectRef.current,
      designSettings: { ...projectRef.current.designSettings, activePanelId: nextId },
    };
    projectRef.current = nextProject;
    setProject(nextProject);
    panelIdRef.current = nextId;
    setSelectedId(null);
    setPanelId(nextId);
  };

  const updatePanelArtwork = (
    mutate: (artwork: ArtworkElement[]) => ArtworkElement[],
    record = true,
  ) => {
    const base = syncCanvasToModel(false);
    const next = replacePanelArtwork(base, panelId, mutate(base.panels[panelId].artwork));
    setProjectAndRecord(next, record);
    return next;
  };

  const addText = () => {
    const instance = canvasRef.current;
    if (!instance || busy) return;
    const wording = window.prompt("Enter your garment text", "Your text");
    if (wording === null || !wording.trim()) return;
    const panel = projectRef.current.panels[panelId];
    const frame = PANEL_FRAME[panelId];
    const text = new IText(wording.trim(), {
      left: frame.x + frame.width * 0.32,
      top: frame.y + frame.height * 0.38,
      fontSize: 30,
      fontFamily: '"futura-pt", Futura, sans-serif',
      fontWeight: "normal",
      fill: color === "black" ? "#fff" : "#171715",
      editable: true,
      cornerColor: "#9d8058",
      transparentCorners: false,
      originX: "left",
      originY: "top",
    });
    const designObject = text as FabricDesignObject;
    designObject.designId = createId();
    designObject.designName = "Text";
    instance.add(text);
    instance.setActiveObject(text);
    instance.requestRenderAll();
    setSelectedId(designObject.designId);
  };

  const addImage = async (file?: File) => {
    if (!file || busy) return;
    if (
      !["image/png", "image/jpeg", "image/webp"].includes(file.type) ||
      file.size > 5 * 1024 * 1024
    ) {
      setNotice("Choose a PNG, JPEG or WebP image under 5 MB. SVG upload is not enabled yet.");
      return;
    }
    setBusy(true);
    try {
      const src = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () =>
          typeof reader.result === "string"
            ? resolve(reader.result)
            : reject(new Error("Could not read image"));
        reader.onerror = () => reject(reader.error ?? new Error("Could not read image"));
        reader.readAsDataURL(file);
      });
      const probe = new Image();
      probe.src = src;
      await probe.decode();
      if (
        !probe.naturalWidth ||
        !probe.naturalHeight ||
        probe.naturalWidth > 6000 ||
        probe.naturalHeight > 6000 ||
        probe.naturalWidth * probe.naturalHeight > 24_000_000
      ) {
        setNotice("Artwork must be no larger than 6,000 × 6,000 pixels or 24 megapixels.");
        return;
      }
      const imageAsset = {
        id: createId(),
        name: file.name.replace(/\.[^.]+$/, "").slice(0, 32) || "Artwork",
        src,
        width: probe.naturalWidth,
        height: probe.naturalHeight,
        image: probe,
      };
      setUploadedImages((items) => [...items, imageAsset]);
      setPlacementImageId(imageAsset.id);
      setCameraMode(false);
      setNotice("Move over the T-shirt and click to place your artwork.");
    } catch {
      setNotice("This image could not be decoded. Choose a valid PNG, JPEG or WebP file.");
    } finally {
      setBusy(false);
    }
  };

  const addShape = (shape: ShapeKind) => {
    const instance = canvasRef.current;
    if (!instance || busy) return;
    const panel = projectRef.current.panels[panelId];
    const frame = PANEL_FRAME[panelId];
    const w = physicalToScreen(100, panel.dimensions.widthMm, frame.width);
    const h = physicalToScreen(100, panel.dimensions.heightMm, frame.height);
    const object = makeShape(shape, w, h, "#a98653", "#171715", 2);
    object.set({
      left: frame.x + frame.width * 0.35,
      top: frame.y + frame.height * 0.35,
      originX: "left",
      originY: "top",
      cornerColor: "#9d8058",
      transparentCorners: false,
    });
    const designObject = object as FabricDesignObject;
    designObject.designId = createId();
    designObject.designName = shape[0]!.toUpperCase() + shape.slice(1);
    instance.add(object);
    instance.setActiveObject(object);
    instance.requestRenderAll();
    setSelectedId(designObject.designId);
  };

  const updateSelected = (changes: Partial<ArtworkElement>) => {
    if (!selectedId || busy) return;
    const selected = selectedFabric.find((object) => objectDesignId(object) === selectedId);
    if (selected) {
      if ("rotationDeg" in changes) selected.rotate(changes.rotationDeg ?? 0);
      if ("opacity" in changes) selected.set({ opacity: changes.opacity });
      if ("visible" in changes) selected.set({ visible: changes.visible });
      if ("locked" in changes)
        selected.set({ selectable: !changes.locked, evented: !changes.locked });
      if ("xMm" in changes || "yMm" in changes) {
        const panel = projectRef.current.panels[panelId];
        const frame = PANEL_FRAME[panelId];
        selected.set({
          left:
            frame.x +
            physicalToScreen(
              changes.xMm ?? selected.left! - frame.x,
              panel.dimensions.widthMm,
              frame.width,
            ),
          top:
            frame.y +
            physicalToScreen(
              changes.yMm ?? selected.top! - frame.y,
              panel.dimensions.heightMm,
              frame.height,
            ),
        });
      }
      if ("widthMm" in changes || "heightMm" in changes) {
        const panel = projectRef.current.panels[panelId];
        const frame = PANEL_FRAME[panelId];
        selected.set({
          scaleX:
            physicalToScreen(
              changes.widthMm ??
                screenToPhysical(selected.getScaledWidth(), frame.width, panel.dimensions.widthMm),
              panel.dimensions.widthMm,
              frame.width,
            ) / Math.max(1, selected.width),
          scaleY:
            physicalToScreen(
              changes.heightMm ??
                screenToPhysical(
                  selected.getScaledHeight(),
                  frame.height,
                  panel.dimensions.heightMm,
                ),
              panel.dimensions.heightMm,
              frame.height,
            ) / Math.max(1, selected.height),
        });
      }
      if ("name" in changes) (selected as FabricDesignObject).designName = changes.name;
      const text = selected as FabricDesignObject;
      if ("text" in changes && changes.kind === "text") text.set({ text: changes.text });
      if ("fontFamily" in changes && changes.kind === "text")
        text.set({ fontFamily: changes.fontFamily });
      if ("fontWeight" in changes && changes.kind === "text")
        text.set({ fontWeight: changes.fontWeight });
      if ("color" in changes && changes.kind === "text") text.set({ fill: changes.color });
      if ("alignment" in changes && changes.kind === "text")
        text.set({ textAlign: changes.alignment });
      if ("fontSizeMm" in changes && changes.kind === "text") {
        const panel = projectRef.current.panels[panelId];
        const frame = PANEL_FRAME[panelId];
        const current = panel.artwork.find((item) => item.id === selectedId);
        text.set({
          fontSize: physicalToScreen(
            changes.fontSizeMm ?? 8,
            panel.dimensions.heightMm,
            frame.height,
          ),
        });
        if (current && text.width && text.height) {
          text.set({
            scaleX:
              physicalToScreen(current.widthMm, panel.dimensions.widthMm, frame.width) / text.width,
            scaleY:
              physicalToScreen(current.heightMm, panel.dimensions.heightMm, frame.height) /
              text.height,
          });
        }
      }
      if ("letterSpacingMm" in changes && changes.kind === "text") {
        const panel = projectRef.current.panels[panelId];
        const frame = PANEL_FRAME[panelId];
        text.set({
          charSpacing:
            physicalToScreen(changes.letterSpacingMm ?? 0, panel.dimensions.widthMm, frame.width) *
            1000,
        });
      }
      if ("fill" in changes && changes.kind === "shape") text.set({ fill: changes.fill });
      if ("stroke" in changes && changes.kind === "shape") text.set({ stroke: changes.stroke });
      if ("strokeWidthMm" in changes && changes.kind === "shape") {
        const panel = projectRef.current.panels[panelId];
        const frame = PANEL_FRAME[panelId];
        text.set({
          strokeWidth: physicalToScreen(
            changes.strokeWidthMm ?? 1,
            panel.dimensions.widthMm,
            frame.width,
          ),
        });
      }
      selected.setCoords();
      canvasRef.current?.requestRenderAll();
    }
    updatePanelArtwork((artwork) =>
      artwork.map((item) =>
        item.id === selectedId ? ({ ...item, ...changes } as ArtworkElement) : item,
      ),
    );
  };

  const duplicateSelected = async () => {
    const selected = selectedFabric.length === 1 ? selectedFabric[0] : null;
    if (!selected || busy) return;
    const duplicate = await selected.clone();
    const source = selected as FabricDesignObject;
    const copy = duplicate as FabricDesignObject;
    copy.designId = createId();
    copy.designName = `${source.designName || "Artwork"} copy`;
    copy.set({ left: (duplicate.left ?? 0) + 12, top: (duplicate.top ?? 0) + 12 });
    canvasRef.current?.add(duplicate);
    canvasRef.current?.setActiveObject(duplicate);
    canvasRef.current?.requestRenderAll();
    setSelectedId(copy.designId);
  };

  const deleteSelection = () => {
    const instance = canvasRef.current;
    if (!instance || busy) return;
    instance.getActiveObjects().forEach((object) => instance.remove(object));
    instance.discardActiveObject();
    instance.requestRenderAll();
    setSelectedId(null);
  };

  const reorderSelected = (front: boolean) => {
    const instance = canvasRef.current;
    const selected = instance?.getActiveObject();
    if (!instance || !selected || busy) return;
    if (front) instance.bringObjectToFront(selected);
    else instance.sendObjectToBack(selected);
    instance.requestRenderAll();
    syncCanvasToModel();
  };

  const changeUnit = (unit: DesignUnit) => {
    const next = touchProject({
      ...projectRef.current,
      designSettings: { ...projectRef.current.designSettings, displayUnit: unit },
    });
    projectRef.current = next;
    setProject(next);
  };

  const changeZoom = (nextZoom: number) => {
    const value = Math.min(2.5, Math.max(0.5, nextZoom));
    setZoom(value);
    canvasRef.current?.setZoom(value);
    const next = touchProject({
      ...projectRef.current,
      designSettings: { ...projectRef.current.designSettings, zoom: value },
    });
    projectRef.current = next;
    setProject(next);
  };

  const undo = () => {
    if (!canUndo(historyRef.current)) return;
    const result = undoDesignHistory(historyRef.current);
    historyRef.current = result.history;
    projectRef.current = result.value;
    setProject(result.value);
    const nextPanel = result.value.designSettings.activePanelId;
    panelIdRef.current = nextPanel;
    setPanelId(nextPanel);
    setCanUndoState(canUndo(result.history));
    setCanRedoState(canRedo(result.history));
    void renderPanel(nextPanel);
  };

  const redo = () => {
    if (!canRedo(historyRef.current)) return;
    const result = redoDesignHistory(historyRef.current);
    historyRef.current = result.history;
    projectRef.current = result.value;
    setProject(result.value);
    const nextPanel = result.value.designSettings.activePanelId;
    panelIdRef.current = nextPanel;
    setPanelId(nextPanel);
    setCanUndoState(canUndo(result.history));
    setCanRedoState(canRedo(result.history));
    void renderPanel(nextPanel);
  };

  const save = () => {
    setSaving(true);
    try {
      const finalProject = syncCanvasToModel(false);
      saveDesignProject(finalProject);
      setNotice("Design saved on this device.");
    } catch {
      setNotice("This design could not be saved on this device.");
    } finally {
      setSaving(false);
    }
  };

  const reopen = () => {
    const restored = loadDesignProject();
    if (!restored) {
      setNotice("No saved design or recoverable earlier draft was found on this device.");
      return;
    }
    projectRef.current = restored;
    historyRef.current = createDesignHistory(restored);
    setProject(restored);
    setPanelId(restored.designSettings.activePanelId);
    panelIdRef.current = restored.designSettings.activePanelId;
    setZoom(restored.designSettings.zoom);
    setCanUndoState(false);
    setCanRedoState(false);
    void renderPanel(restored.designSettings.activePanelId);
    setNotice("Saved design reopened.");
  };

  const changeGarment = (kind: GarmentKind) => {
    const current = syncCanvasToModel(false);
    const nextId = GARMENT_PANELS[kind].includes(panelId) ? panelId : "front-body";
    const next = touchProject({
      ...current,
      garment: { ...current.garment, kind },
      designSettings: { ...current.designSettings, activePanelId: nextId },
    });
    setProjectAndRecord(next);
    panelIdRef.current = nextId;
    setPanelId(nextId);
    if (nextId === panelId) void renderPanel(nextId);
  };

  const changeGarmentColor = (nextColor: GarmentColor) => {
    const current = syncCanvasToModel(false);
    const hex = colorHex(nextColor);
    const next = touchProject({
      ...current,
      garment: { ...current.garment, color: nextColor },
      fabric: { ...current.fabric, color: hex },
      panels: Object.fromEntries(
        PANEL_IDS.map((id) => [
          id,
          {
            ...current.panels[id],
            backgroundColor: hex,
            fabric: { ...current.panels[id].fabric, color: hex },
          },
        ]),
      ) as DesignProject["panels"],
    });
    setProjectAndRecord(next);
  };

  const displayMeasurement = (valueMm: number) =>
    millimetresToUnit(valueMm, project.designSettings.displayUnit).toFixed(1);
  shortcutHandlers.current = { undo, redo, addText, deleteSelection };

  return (
    <section className="custom-editor custom-studio">
      <header className="studio-workbar">
        <div className="studio-workbar__identity">
          <button
            className="studio-workbar__back"
            onClick={onExit}
            disabled={busy}
            aria-label="Back to customised"
          >
            <ArrowLeft size={17} />
          </button>
          <Logo className="studio-workbar__logo" />
          <span className="studio-workbar__divider" />
          <div className="studio-workbar__project">
            <span>DESIGN STUDIO</span>
            <strong>{project.metadata.name}</strong>
          </div>
        </div>
        <div className="studio-workbar__context">
          <label htmlFor="garment">Garment</label>
          <span className="studio-workbar__select">
            <Shirt size={15} />
            <select
              id="garment"
              value={garment}
              disabled={busy}
              onChange={(event) => changeGarment(event.target.value as GarmentKind)}
            >
              {GARMENTS.map((item) => (
                <option key={item}>{item}</option>
              ))}
            </select>
            <ChevronDown size={14} />
          </span>
          <label htmlFor="measure-unit">Units</label>
          <select
            id="measure-unit"
            value={project.designSettings.displayUnit}
            onChange={(event) => changeUnit(event.target.value as DesignUnit)}
          >
            {(["mm", "cm", "in"] as const).map((unit) => (
              <option key={unit} value={unit}>
                {unitAbbreviation[unit]}
              </option>
            ))}
          </select>
        </div>
        <div className="studio-workbar__actions">
          <button
            className="studio-action studio-action--quiet"
            onClick={undo}
            disabled={!canUndoState || busy}
            aria-label="Undo (Ctrl+Z)"
          >
            <Undo2 size={15} />
          </button>
          <button
            className="studio-action studio-action--quiet"
            onClick={redo}
            disabled={!canRedoState || busy}
            aria-label="Redo (Ctrl+Y)"
          >
            <Redo2 size={15} />
          </button>
          <span className="studio-workbar__saved">
            <Check size={14} /> Local project
          </span>
          <button className="studio-action studio-action--quiet" onClick={reopen} disabled={busy}>
            Open draft
          </button>
          <button className="studio-action studio-action--save" onClick={save} disabled={saving}>
            <Save size={15} /> Save
          </button>
          <button className="studio-workbar__exit" onClick={onExit} disabled={busy}>
            Exit
          </button>
        </div>
      </header>

      <div className="studio-workspace">
        <aside className="studio-panel studio-panel--left" aria-label="Design tools">
          <div className="studio-panel__section">
            <div className="studio-panel__title">
              <span>01</span>
              <h2>Pattern panels</h2>
            </div>
            <p className="studio-panel__copy">Each piece keeps its own artwork and coordinates.</p>
            <div className="studio-panel__views" role="group" aria-label="Garment panels">
              {availablePanels.map((id) => (
                <button
                  key={id}
                  disabled={busy}
                  aria-pressed={panelId === id}
                  aria-label={legacyViewName(id)}
                  className={panelId === id ? "is-active" : ""}
                  onClick={() => selectPanel(id)}
                >
                  <span className={`studio-panel__viewmark studio-panel__viewmark--${id}`} />
                  {PANEL_LABELS[id]}
                </button>
              ))}
            </div>
            <p className="studio-panel__note">
              Dimensions are provisional canvas references. They are not approved garment
              measurements.
            </p>
            <div className="studio-panel__measure">
              <span>Panel size</span>
              <strong>
                {displayMeasurement(activePanel.dimensions.widthMm)} ×{" "}
                {displayMeasurement(activePanel.dimensions.heightMm)}{" "}
                {unitAbbreviation[project.designSettings.displayUnit]}
              </strong>
              <small>Provisional</small>
            </div>
          </div>
          <div className="studio-panel__section">
            <div className="studio-panel__title">
              <span>02</span>
              <h2>Add artwork</h2>
            </div>
            <button className="studio-tool" onClick={addText} disabled={busy}>
              <Type size={16} />
              <span>Add text</span>
              <span className="studio-tool__shortcut">T</span>
            </button>
            <label className={`studio-tool ${busy ? "is-disabled" : ""}`}>
              <Upload size={16} />
              <span>Upload artwork</span>
              <input
                aria-label="Upload artwork"
                type="file"
                accept="image/png,image/jpeg,image/webp"
                hidden
                disabled={busy}
                onChange={(event) => void addImage(event.target.files?.[0])}
              />
            </label>
            {uploadedImages.length > 0 && (
              <div className="studio-layer-list" aria-label="Uploaded artwork library">
                {uploadedImages.map((asset) => (
                  <button
                    key={asset.id}
                    type="button"
                    className={`studio-layer ${placementImageId === asset.id ? "is-selected" : ""}`}
                    aria-pressed={placementImageId === asset.id}
                    onClick={() => {
                      setPlacementImageId(asset.id);
                      setNotice(`Place ${asset.name} by moving over the shirt and clicking.`);
                    }}
                  >
                    <img src={asset.src} alt="" width="32" height="32" />
                    <span>{asset.name} · Place</span>
                  </button>
                ))}
              </div>
            )}
            <div className="studio-shape-tools" aria-label="Add shape">
              {(["rectangle", "circle", "triangle", "line"] as ShapeKind[]).map((shape) => (
                <button type="button" key={shape} disabled={busy} onClick={() => addShape(shape)}>
                  {shape}
                </button>
              ))}
            </div>
            <p className="studio-panel__note">
              PNG, JPEG or WebP · max 5 MB. Keyboard: T adds text, Space-drag pans.
            </p>
          </div>
          <div className="studio-panel__section studio-layers">
            <div className="studio-panel__title">
              <span>03</span>
              <h2>Artwork layers</h2>
              <span className="studio-layer-count">{activePanel.artwork.length}</span>
            </div>
            {activePanel.artwork.length ? (
              <div className="studio-layer-list">
                {[...activePanel.artwork]
                  .sort((a, b) => b.zIndex - a.zIndex)
                  .map((item) => (
                    <div
                      key={item.id}
                      className={`studio-layer-row ${selectedId === item.id ? "is-selected" : ""}`}
                    >
                      <button
                        type="button"
                        className="studio-layer"
                        aria-pressed={selectedId === item.id}
                        onClick={() => {
                          const target = canvasRef.current
                            ?.getObjects()
                            .find((object) => objectDesignId(object) === item.id);
                          if (target) {
                            canvasRef.current?.setActiveObject(target);
                            canvasRef.current?.requestRenderAll();
                            setSelectedId(item.id);
                          }
                        }}
                      >
                        <Layers3 size={14} />
                        <span>{item.name || item.kind}</span>
                      </button>
                      <button
                        type="button"
                        className="studio-layer-action"
                        aria-label={item.visible ? `Hide ${item.name}` : `Show ${item.name}`}
                        onClick={() => updateSelectedById(item.id, { visible: !item.visible })}
                      >
                        {item.visible ? <Eye size={13} /> : <EyeOff size={13} />}
                      </button>
                      <button
                        type="button"
                        className="studio-layer-action"
                        aria-label={item.locked ? `Unlock ${item.name}` : `Lock ${item.name}`}
                        onClick={() => updateSelectedById(item.id, { locked: !item.locked })}
                      >
                        {item.locked ? <LockKeyholeOpen size={13} /> : <Lock size={13} />}
                      </button>
                    </div>
                  ))}
              </div>
            ) : (
              <p className="studio-empty-layers">Add artwork to this piece to begin.</p>
            )}
          </div>
        </aside>

        <main className="studio-stage" aria-label="Garment design preview">
          <div className="studio-stage__top">
            <div>
              <p className="studio-stage__eyebrow">
                {stageMode === "3d" ? "LIVE 3D GARMENT" : "2D PATTERN WORKSPACE"}
              </p>
              <h1>
                {garment} <span>/</span> {PANEL_LABELS[panelId]}
              </h1>
            </div>
            <div className="studio-stage__top-actions">
              <span className="studio-stage__view-switch" aria-label="Workspace">
                <strong>3D Garment</strong>
              </span>
              <button
                type="button"
                className="studio-action studio-action--quiet"
                aria-pressed={cameraMode}
                onClick={() => setCameraMode((value) => !value)}
              >
                {cameraMode ? "Camera mode" : "Artwork mode"}
              </button>
              <div className="studio-stage__viewtag">
                <span className="studio-stage__live-dot" />{" "}
                {stageMode === "3d"
                  ? "Imported 3D garment"
                  : activePanel.dimensionsStatus === "provisional"
                    ? "Provisional pattern"
                    : "Approved pattern"}
              </div>
            </div>
          </div>
          <div className={`studio-stage__canvas-wrap studio-stage__canvas-wrap--${stageMode}`}>
            <div className="studio-stage__pattern-pane">
              <div className="custom-canvas" aria-busy={busy}>
                <canvas
                  ref={canvasElement}
                  aria-label={`${garment} ${PANEL_LABELS[panelId]} design canvas`}
                />
                <svg
                  className={`custom-garment custom-garment--${color}`}
                  viewBox="0 0 600 600"
                  aria-hidden="true"
                >
                  <path d={getPanelPath(panelId, garment)} />
                  <path
                    className="custom-garment-detail"
                    d={
                      panelId === "front-body" && garment === "Hoodie"
                        ? "M300 180 L300 460 M266 140 Q300 174 334 140"
                        : panelId === "front-body"
                          ? "M266 120 Q300 165 334 120"
                          : ""
                    }
                  />
                </svg>
                <div
                  className="custom-print-zone"
                  style={{
                    left: `${panelFrame.x / 6}%`,
                    top: `${panelFrame.y / 6}%`,
                    width: `${panelFrame.width / 6}%`,
                    height: `${panelFrame.height / 6}%`,
                  }}
                />
                {guideX && <span className="studio-align-guide studio-align-guide--x" />}
                {guideY && <span className="studio-align-guide studio-align-guide--y" />}
              </div>
            </div>
            {stageMode === "3d" && (
              <div className="studio-stage__model-pane">
                <Garment3DViewer
                  project={project}
                  placement={uploadedImages.find((image) => image.id === placementImageId) ?? null}
                  cameraMode={cameraMode}
                  selectedArtwork={selectedSurfaceArtwork}
                  onDragStateChange={handleArtworkDragState}
                  onArtworkTransform={handleSurfaceArtworkTransform}
                  isArtworkDragging={isArtworkDragging}
                  onSurfaceSelect={(surface, uv, meshName, faceIndex, point, normal) => {
                    const asset = uploadedImages.find((image) => image.id === placementImageId);
                    if (asset) {
                      const widthUv = 0.14;
                      const heightUv = widthUv * (asset.height / asset.width);
                      const panel = projectRef.current.panels[surface];
                      const imageArtwork: ImageArtwork = {
                        id: createId(),
                        kind: "image",
                        name: asset.name,
                        src: asset.src,
                        sourceWidthPx: asset.width,
                        sourceHeightPx: asset.height,
                        xMm: 0,
                        yMm: 0,
                        widthMm: panel.dimensions.widthMm * widthUv,
                        heightMm: panel.dimensions.heightMm * heightUv,
                        rotationDeg: 0,
                        opacity: 1,
                        zIndex: panel.artwork.length,
                        visible: true,
                        locked: false,
                        surfaceAnchor: {
                          meshName,
                          faceIndex,
                          uv,
                          point,
                          normal,
                          widthUv,
                          heightUv,
                        },
                      };
                      const next = replacePanelArtwork(projectRef.current, surface, [
                        ...panel.artwork,
                        imageArtwork,
                      ]);
                      setProjectAndRecord(next);
                      setPanelId(surface);
                      setSelectedId(imageArtwork.id);
                      setPlacementImageId(null);
                      setCameraMode(false);
                      setNotice(`${asset.name} placed on ${PANEL_LABELS[surface]}.`);
                      return;
                    }
                    setPanelId(surface);
                    setProjectAndRecord(
                      {
                        ...projectRef.current,
                        designSettings: {
                          ...projectRef.current.designSettings,
                          activePanelId: surface,
                        },
                      },
                      false,
                    );
                    const anchorMatch = projectRef.current.panels[surface].artwork.find(
                      (item) =>
                        item.kind === "image" &&
                        item.surfaceAnchor &&
                        Math.abs(item.surfaceAnchor.uv.x - uv.x) <=
                          item.surfaceAnchor.widthUv / 2 &&
                        Math.abs(item.surfaceAnchor.uv.y - uv.y) <= item.surfaceAnchor.heightUv / 2,
                    );
                    const chart = DESIGN_UV_CHART[surface];
                    const panel = projectRef.current.panels[surface];
                    const xMm =
                      ((uv.x - chart.u0) / (chart.u1 - chart.u0)) * panel.dimensions.widthMm;
                    const yFraction = (uv.y - chart.v0) / (chart.v1 - chart.v0);
                    const match =
                      anchorMatch ??
                      panel.artwork.find((item) => {
                        const yA = yFraction * panel.dimensions.heightMm;
                        const yB = (1 - yFraction) * panel.dimensions.heightMm;
                        return (
                          xMm >= item.xMm &&
                          xMm <= item.xMm + item.widthMm &&
                          ((yA >= item.yMm && yA <= item.yMm + item.heightMm) ||
                            (yB >= item.yMm && yB <= item.yMm + item.heightMm))
                        );
                      });
                    setSelectedId(match?.id ?? null);
                    if (match) setCameraMode(false);
                    else setCameraMode(true);
                    setNotice(
                      match ? `Selected ${match.name}.` : `Selected ${PANEL_LABELS[surface]}.`,
                    );
                  }}
                  onSurfaceMove={(surface, uv, buttons, meshName, faceIndex, point, normal) => {
                    if (buttons !== 1 || placementImageId || !selectedId) return;
                    const now = performance.now();
                    if (now - dragUpdateAt.current < 70) return;
                    dragUpdateAt.current = now;
                    const current = projectRef.current;
                    const fromPanel = PANEL_IDS.find((id) =>
                      current.panels[id].artwork.some((item) => item.id === selectedId),
                    );
                    if (!fromPanel) return;
                    const source = current.panels[fromPanel].artwork.find(
                      (item) => item.id === selectedId,
                    );
                    if (!source) return;
                    if (source.kind !== "image" || !source.surfaceAnchor) {
                      const chart = DESIGN_UV_CHART[fromPanel as keyof typeof DESIGN_UV_CHART];
                      if (!chart) return;
                      const panel = current.panels[fromPanel];
                      const nextX =
                        ((uv.x - chart.u0) / (chart.u1 - chart.u0)) * panel.dimensions.widthMm -
                        source.widthMm / 2;
                      const yFraction = (uv.y - chart.v0) / (chart.v1 - chart.v0);
                      const yA = yFraction * panel.dimensions.heightMm - source.heightMm / 2;
                      const yB = (1 - yFraction) * panel.dimensions.heightMm - source.heightMm / 2;
                      const nextY =
                        Math.abs(yA - source.yMm) <= Math.abs(yB - source.yMm) ? yA : yB;
                      const moved = { ...source, xMm: nextX, yMm: nextY } as ArtworkElement;
                      const frame = PANEL_FRAME[fromPanel];
                      const object = canvasRef.current
                        ?.getObjects()
                        .find((candidate) => objectDesignId(candidate) === selectedId);
                      if (object) {
                        object.set({
                          left:
                            frame.x +
                            physicalToScreen(nextX, panel.dimensions.widthMm, frame.width),
                          top:
                            frame.y +
                            physicalToScreen(nextY, panel.dimensions.heightMm, frame.height),
                        });
                        object.setCoords();
                      }
                      const panels = {
                        ...current.panels,
                        [fromPanel]: {
                          ...panel,
                          artwork: panel.artwork.map((item) =>
                            item.id === selectedId ? moved : item,
                          ),
                        },
                      };
                      setProjectAndRecord({ ...current, panels }, false);
                      return;
                    }
                    const moved = {
                      ...source,
                      surfaceAnchor: {
                        ...source.surfaceAnchor,
                        meshName,
                        faceIndex,
                        uv,
                        point,
                        normal,
                      },
                    };
                    const panels = { ...current.panels };
                    panels[fromPanel] = {
                      ...panels[fromPanel],
                      artwork: panels[fromPanel].artwork.filter((item) => item.id !== selectedId),
                    };
                    panels[surface] = {
                      ...panels[surface],
                      artwork: [
                        ...panels[surface].artwork.filter((item) => item.id !== selectedId),
                        moved,
                      ],
                    };
                    setPanelId(surface);
                    setProjectAndRecord({ ...current, panels }, false);
                  }}
                />
              </div>
            )}
            {stageMode === "3d" && (
              <p className="studio-stage__controls-hint">
                Drag to rotate · Scroll to zoom · Right-drag to pan
              </p>
            )}
          </div>
          <div className="studio-stage__footer">
            {stageMode !== "3d" ? (
              <>
                <span className="studio-stage__panel-status">
                  Artwork is stored in <strong>mm</strong>; zoom changes only the view.
                </span>
                <div className="studio-stage__zoom">
                  <button
                    type="button"
                    aria-label="Zoom out"
                    disabled={zoom <= 0.5}
                    onClick={() => changeZoom(zoom - 0.1)}
                  >
                    −
                  </button>
                  <span>{Math.round(zoom * 100)}%</span>
                  <button
                    type="button"
                    aria-label="Zoom in"
                    disabled={zoom >= 2.5}
                    onClick={() => changeZoom(zoom + 0.1)}
                  >
                    ＋
                  </button>
                  <button type="button" onClick={() => changeZoom(1)}>
                    Fit
                  </button>
                </div>
              </>
            ) : (
              <span className="studio-stage__panel-status">
                Live artwork follows the selected project panel and its saved physical coordinates.
              </span>
            )}
          </div>
          <p className="custom-editor__notice" role="status">
            {busy
              ? "Updating pattern…"
              : notice ||
                `${activePanel.artwork.length} layer${activePanel.artwork.length === 1 ? "" : "s"} on ${PANEL_LABELS[panelId]}. Dimensions are provisional.`}
          </p>
        </main>

        <aside className="studio-panel studio-panel--right" aria-label="Design properties">
          <div className="studio-inspector__heading">
            <div>
              <p className="studio-stage__eyebrow">INSPECTOR</p>
              <h2>Properties</h2>
            </div>
            <button
              type="button"
              className="studio-icon-button"
              aria-label="Reset selected rotation"
              disabled={!selectedElement || busy}
              onClick={() => updateSelected({ rotationDeg: 0 })}
            >
              <RotateCcw size={15} />
            </button>
          </div>
          <div className="studio-inspector__section">
            <h3>Selected artwork</h3>
            {selectedElement ? (
              <>
                <label className="studio-property">
                  <span>Layer name</span>
                  <input
                    aria-label="Layer name"
                    value={selectedElement.name}
                    onChange={(event) => updateSelected({ name: event.target.value })}
                  />
                </label>
                <div className="studio-property-grid">
                  <label>
                    <span>X ({unitAbbreviation[project.designSettings.displayUnit]})</span>
                    <input
                      aria-label="Artwork X position"
                      type="number"
                      step="0.1"
                      value={displayMeasurement(selectedElement.xMm)}
                      onChange={(event) =>
                        updateSelected({
                          xMm: unitToMillimetres(
                            Number(event.target.value),
                            project.designSettings.displayUnit,
                          ),
                        })
                      }
                    />
                  </label>
                  <label>
                    <span>Y ({unitAbbreviation[project.designSettings.displayUnit]})</span>
                    <input
                      aria-label="Artwork Y position"
                      type="number"
                      step="0.1"
                      value={displayMeasurement(selectedElement.yMm)}
                      onChange={(event) =>
                        updateSelected({
                          yMm: unitToMillimetres(
                            Number(event.target.value),
                            project.designSettings.displayUnit,
                          ),
                        })
                      }
                    />
                  </label>
                </div>
                <div className="studio-property-grid">
                  <label>
                    <span>Width ({unitAbbreviation[project.designSettings.displayUnit]})</span>
                    <input
                      aria-label="Artwork width"
                      type="number"
                      min="0.1"
                      step="0.1"
                      value={displayMeasurement(selectedElement.widthMm)}
                      onChange={(event) =>
                        updateSelected({
                          widthMm: unitToMillimetres(
                            Number(event.target.value),
                            project.designSettings.displayUnit,
                          ),
                        })
                      }
                    />
                  </label>
                  <label>
                    <span>Height ({unitAbbreviation[project.designSettings.displayUnit]})</span>
                    <input
                      aria-label="Artwork height"
                      type="number"
                      min="0.1"
                      step="0.1"
                      value={displayMeasurement(selectedElement.heightMm)}
                      onChange={(event) =>
                        updateSelected({
                          heightMm: unitToMillimetres(
                            Number(event.target.value),
                            project.designSettings.displayUnit,
                          ),
                        })
                      }
                    />
                  </label>
                </div>
                <label className="studio-property">
                  <span>Rotation</span>
                  <div className="studio-property__input">
                    <input
                      aria-label="Rotation"
                      type="number"
                      min="-360"
                      max="360"
                      value={selectedElement.rotationDeg}
                      onChange={(event) =>
                        updateSelected({ rotationDeg: Number(event.target.value) })
                      }
                    />
                    <span>°</span>
                  </div>
                </label>
                <label className="studio-range">
                  <span>Opacity</span>
                  <input
                    aria-label="Opacity"
                    type="range"
                    min="0"
                    max="100"
                    value={Math.round(selectedElement.opacity * 100)}
                    onChange={(event) =>
                      updateSelected({ opacity: Number(event.target.value) / 100 })
                    }
                  />
                  <small>{Math.round(selectedElement.opacity * 100)}%</small>
                </label>
                {selectedElement.kind === "text" && (
                  <TextControls
                    item={selectedElement}
                    unit={project.designSettings.displayUnit}
                    onChange={updateSelected}
                  />
                )}
                {selectedElement.kind === "shape" && (
                  <ShapeControls
                    item={selectedElement}
                    unit={project.designSettings.displayUnit}
                    onChange={updateSelected}
                  />
                )}
                {selectedElement.kind === "image" && (
                  <button
                    type="button"
                    className="studio-tool studio-crop"
                    onClick={cropSelectedImage}
                  >
                    <span>Crop to square</span>
                  </button>
                )}
                <div className="studio-inspector__actions">
                  <button
                    type="button"
                    onClick={() => void duplicateSelected()}
                    disabled={selectedFabric.length !== 1}
                  >
                    <Copy size={13} /> Duplicate
                  </button>
                  <button type="button" onClick={() => reorderSelected(true)}>
                    <BringToFront size={13} /> To front
                  </button>
                  <button type="button" onClick={() => reorderSelected(false)}>
                    To back
                  </button>
                  <button type="button" onClick={deleteSelection}>
                    <Trash2 size={13} /> Delete selected
                  </button>
                </div>
              </>
            ) : (
              <p className="studio-inspector__empty">
                Select a pattern layer or artwork object to edit its physical position and
                appearance.
              </p>
            )}
          </div>
          <div className="studio-inspector__section">
            <h3>Garment colour</h3>
            <div className="studio-colour-list">
              {COLORS.map((item) => (
                <button
                  key={item}
                  disabled={busy}
                  className={`studio-colour ${color === item ? "is-active" : ""}`}
                  onClick={() => changeGarmentColor(item)}
                  aria-label={item}
                  aria-pressed={color === item}
                >
                  <span style={{ background: colorHex(item) }} />
                  {item}
                  <small>{color === item ? <Check size={13} /> : null}</small>
                </button>
              ))}
            </div>
          </div>
          <div className="studio-inspector__section">
            <h3>Panel fabric</h3>
            <div className="studio-fabric-controls">
              <label>
                <span>Material</span>
                <select
                  aria-label="Fabric material"
                  value={activePanel.fabric.material}
                  onChange={(event) =>
                    updateActivePanelFabric(
                      "material",
                      event.target.value as PanelFabricSettings["material"],
                    )
                  }
                >
                  {[
                    ["cotton", "Cotton"],
                    ["cotton-blend", "Cotton blend"],
                    ["polyester", "Polyester"],
                    ["rib-knit", "Rib knit"],
                    ["fleece", "Fleece"],
                    ["mesh", "Mesh"],
                    ["piqué", "Piqué"],
                  ].map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="studio-fabric-controls__colour">
                <span>Panel colour</span>
                <input
                  aria-label="Panel fabric colour"
                  type="color"
                  value={activePanel.fabric.color}
                  onChange={(event) => updateActivePanelFabric("color", event.target.value)}
                />
              </label>
              {(
                [
                  ["roughness", "Roughness", 0, 1, 0.01],
                  ["texture", "Surface texture", 0, 1, 0.01],
                  ["wrinkles", "Wrinkle strength", 0, 1, 0.01],
                  ["brightness", "Brightness", 0.4, 1.5, 0.01],
                  ["knitScale", "Knit scale", 0.5, 4, 0.05],
                ] as const
              ).map(([key, label, min, max, step]) => (
                <label className="studio-fabric-controls__range" key={key}>
                  <span>{label}</span>
                  <output>{activePanel.fabric[key].toFixed(2)}</output>
                  <input
                    aria-label={label}
                    type="range"
                    min={min}
                    max={max}
                    step={step}
                    value={activePanel.fabric[key]}
                    onChange={(event) => updateActivePanelFabric(key, Number(event.target.value))}
                  />
                </label>
              ))}
            </div>
            <p className="studio-panel__note studio-panel__note--fabric">
              Material lighting and texture are illustrative in the provisional 3D model.
            </p>
          </div>
          <div className="studio-inspector__foot">
            <span>{activePanel.name.toUpperCase()}</span>
            <span>{activePanel.dimensionsStatus.toUpperCase()} DIMENSIONS · MM CANONICAL</span>
          </div>
        </aside>
      </div>
    </section>
  );

  function updateSelectedById(id: string, changes: Partial<ArtworkElement>) {
    const item = projectRef.current.panels[panelId].artwork.find((artwork) => artwork.id === id);
    if (!item) return;
    const instance = canvasRef.current;
    const object = instance?.getObjects().find((candidate) => objectDesignId(candidate) === id);
    if (object) {
      if ("visible" in changes) object.set({ visible: changes.visible });
      if ("locked" in changes)
        object.set({ selectable: !changes.locked, evented: !changes.locked });
      object.setCoords();
      instance?.requestRenderAll();
    }
    updatePanelArtwork((items) =>
      items.map((artwork) =>
        artwork.id === id ? ({ ...artwork, ...changes } as ArtworkElement) : artwork,
      ),
    );
  }

  function cropSelectedImage() {
    if (!selectedElement || selectedElement.kind !== "image") return;
    const object = canvasRef.current?.getActiveObject() as
      (FabricImage & FabricDesignObject) | undefined;
    if (!object) return;
    const side = Math.min(object.width, object.height);
    const cropX = Math.max(0, ((object.width ?? side) - side) / 2);
    const cropY = Math.max(0, ((object.height ?? side) - side) / 2);
    object.set({ cropX, cropY, width: side, height: side });
    object.setCoords();
    canvasRef.current?.requestRenderAll();
    const crop = { xPx: cropX, yPx: cropY, widthPx: side, heightPx: side };
    updateSelected({
      crop,
      widthMm: Math.min(selectedElement.widthMm, selectedElement.heightMm),
      heightMm: Math.min(selectedElement.widthMm, selectedElement.heightMm),
    } as Partial<ImageArtwork>);
  }

  function updateActivePanelFabric(
    key: keyof PanelFabricSettings,
    value: PanelFabricSettings[keyof PanelFabricSettings],
  ) {
    const current = projectRef.current;
    const panel = current.panels[panelId];
    const nextFabric = { ...panel.fabric, [key]: value } as PanelFabricSettings;
    setProjectAndRecord(
      touchProject({
        ...current,
        panels: {
          ...current.panels,
          [panelId]: {
            ...panel,
            fabric: nextFabric,
            ...(key === "color" ? { backgroundColor: String(value) } : {}),
          },
        },
      }),
    );
  }
}

function makeShape(
  shape: ShapeKind,
  width: number,
  height: number,
  fill: string,
  stroke: string,
  strokeWidth: number,
): FabricObject {
  const style = { fill, stroke, strokeWidth, strokeUniform: true };
  if (shape === "circle")
    return new Circle({ ...style, radius: Math.max(width, height) / 2, scaleX: 1, scaleY: 1 });
  if (shape === "triangle") return new Triangle({ ...style, width, height });
  if (shape === "line") return new Line([0, 0, width, height], { ...style, fill: "", stroke });
  return new Rect({ ...style, width, height });
}

function TextControls({
  item,
  unit,
  onChange,
}: {
  item: TextArtwork;
  unit: DesignUnit;
  onChange: (changes: Partial<ArtworkElement>) => void;
}) {
  return (
    <div className="studio-artwork-kind">
      <label>
        <span>Text</span>
        <input
          aria-label="Text content"
          value={item.text}
          onChange={(event) => onChange({ text: event.target.value } as Partial<TextArtwork>)}
        />
      </label>
      <label>
        <span>Typeface</span>
        <select
          aria-label="Font family"
          value={item.fontFamily}
          onChange={(event) => onChange({ fontFamily: event.target.value } as Partial<TextArtwork>)}
        >
          <option value='"futura-pt", Futura, sans-serif'>HMLND Sans</option>
          <option value="Arial, sans-serif">Arial</option>
          <option value="Georgia, serif">Georgia</option>
          <option value="serif">Serif</option>
        </select>
      </label>
      <div className="studio-property-grid">
        <label>
          <span>Font size ({unit})</span>
          <input
            aria-label="Text font size"
            type="number"
            min="0.1"
            step="0.1"
            value={millimetresToUnit(item.fontSizeMm, unit).toFixed(1)}
            onChange={(event) =>
              onChange({
                fontSizeMm: unitToMillimetres(Number(event.target.value), unit),
              } as Partial<TextArtwork>)
            }
          />
        </label>
        <label>
          <span>Weight</span>
          <select
            aria-label="Font weight"
            value={String(item.fontWeight)}
            onChange={(event) =>
              onChange({
                fontWeight: event.target.value === "bold" ? "bold" : Number(event.target.value),
              } as Partial<TextArtwork>)
            }
          >
            <option value="normal">Regular</option>
            <option value="bold">Bold</option>
            <option value="600">Semibold</option>
          </select>
        </label>
      </div>
      <div className="studio-property-grid">
        <label>
          <span>Colour</span>
          <input
            aria-label="Text colour"
            type="color"
            value={item.color}
            onChange={(event) => onChange({ color: event.target.value } as Partial<TextArtwork>)}
          />
        </label>
        <label>
          <span>Alignment</span>
          <select
            aria-label="Text alignment"
            value={item.alignment}
            onChange={(event) =>
              onChange({
                alignment: event.target.value as TextArtwork["alignment"],
              } as Partial<TextArtwork>)
            }
          >
            <option value="left">Left</option>
            <option value="center">Centre</option>
            <option value="right">Right</option>
          </select>
        </label>
      </div>
      <label>
        <span>Letter spacing ({unit})</span>
        <input
          aria-label="Letter spacing"
          type="number"
          step="0.1"
          value={millimetresToUnit(item.letterSpacingMm, unit).toFixed(1)}
          onChange={(event) =>
            onChange({
              letterSpacingMm: unitToMillimetres(Number(event.target.value), unit),
            } as Partial<TextArtwork>)
          }
        />
      </label>
    </div>
  );
}

function ShapeControls({
  item,
  unit,
  onChange,
}: {
  item: ShapeArtwork;
  unit: DesignUnit;
  onChange: (changes: Partial<ArtworkElement>) => void;
}) {
  return (
    <div className="studio-artwork-kind">
      <div className="studio-property-grid">
        <label>
          <span>Fill</span>
          <input
            aria-label="Shape fill"
            type="color"
            value={item.fill}
            onChange={(event) => onChange({ fill: event.target.value } as Partial<ShapeArtwork>)}
          />
        </label>
        <label>
          <span>Stroke</span>
          <input
            aria-label="Shape stroke"
            type="color"
            value={item.stroke}
            onChange={(event) => onChange({ stroke: event.target.value } as Partial<ShapeArtwork>)}
          />
        </label>
      </div>
      <label>
        <span>Stroke width ({unit})</span>
        <input
          aria-label="Stroke width"
          type="number"
          min="0"
          step="0.1"
          value={millimetresToUnit(item.strokeWidthMm, unit).toFixed(1)}
          onChange={(event) =>
            onChange({
              strokeWidthMm: unitToMillimetres(Number(event.target.value), unit),
            } as Partial<ShapeArtwork>)
          }
        />
      </label>
    </div>
  );
}
