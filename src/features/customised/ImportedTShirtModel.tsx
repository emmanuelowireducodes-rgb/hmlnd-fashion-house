import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLoader, useThree } from "@react-three/fiber";
import {
  Box3,
  BufferGeometry,
  CanvasTexture,
  Color,
  DataTexture,
  Group,
  LinearFilter,
  Mesh,
  MeshStandardMaterial,
  RGBAFormat,
  RepeatWrapping,
  SRGBColorSpace,
  UnsignedByteType,
  Vector2,
  Vector3,
} from "three";
import type { Object3D, Texture } from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import type { DesignProject, GarmentPanel } from "./designModel";
import { paintPanelTexture } from "./artworkTexture";
import { createFabricBumpPixels, createFabricMaterialConfig } from "./garment3d";
import { setTShirtPreviewStatus } from "./tshirtPreviewStatus";

const MODEL_URL = "/models/tshirt/preview/oversized_t-shirt-preview.glb";
const ATLAS_SIZE = 2048;
const ART_SIZE = 768;
const PANEL_IDS = ["front-body", "back-body", "left-sleeve", "right-sleeve"] as const;
type StudioSurface = (typeof PANEL_IDS)[number];
type SurfaceMap = Record<
  StudioSurface,
  {
    canvas: HTMLCanvasElement;
    context: CanvasRenderingContext2D;
    texture: CanvasTexture;
    uvMin: Vector2;
    uvMax: Vector2;
    orientation: PanelOrientation;
    flipY: boolean;
    materials: MeshStandardMaterial[];
    previewCanvas: HTMLCanvasElement;
    previewContext: CanvasRenderingContext2D;
    previewTexture: CanvasTexture;
    previewMaterials: MeshStandardMaterial[];
  }
>;
type PanelOrientation = { uvIncreasesWithX: boolean; uvIncreasesWithY: boolean };
const measuredArtworkPanels = new Set<StudioSurface>();
const surfaceArtworkImages = new Map<string, HTMLImageElement>();
const redrawLatestSurface = new Map<StudioSurface, () => void>();
type SurfaceIndices = Record<StudioSurface, number[]>;
type SurfaceBounds = Record<StudioSurface, { min: Vector2; max: Vector2 }>;
// UV chart ranges measured from the supplied preview GLB's TEXCOORD_0 atlas.
// Torso charts occupy the upper-left/right blocks; sleeve charts occupy the
// lower-left/right blocks. Keep classification in authored UV space.
const UV_CHARTS = {
  torso: { minU: 0.06, maxU: 0.97, minV: 0.08, maxV: 0.65, splitU: 0.515 },
  sleeve: { minU: 0.1, maxU: 0.94, minV: 0.77, maxV: 0.98, splitU: 0.515 },
} as const;

function classifyUvChart(u: number, v: number): StudioSurface | null {
  if (
    u >= UV_CHARTS.torso.minU &&
    u <= UV_CHARTS.torso.maxU &&
    v >= UV_CHARTS.torso.minV &&
    v <= UV_CHARTS.torso.maxV
  )
    return u < UV_CHARTS.torso.splitU ? "front-body" : "back-body";
  if (
    u >= UV_CHARTS.sleeve.minU &&
    u <= UV_CHARTS.sleeve.maxU &&
    v >= UV_CHARTS.sleeve.minV &&
    v <= UV_CHARTS.sleeve.maxV
  )
    return u < UV_CHARTS.sleeve.splitU ? "left-sleeve" : "right-sleeve";
  return null;
}

function createEmptyRegions() {
  return {
    indicesByMesh: new Map<Object3D, SurfaceIndices>(),
    bounds: Object.fromEntries(
      PANEL_IDS.map((id) => [
        id,
        { min: new Vector2(Infinity, Infinity), max: new Vector2(-Infinity, -Infinity) },
      ]),
    ) as SurfaceBounds,
    orientationSums: Object.fromEntries(
      PANEL_IDS.map((id) => [id, { x: 0, u: 0, xu: 0, y: 0, v: 0, yv: 0, count: 0 }]),
    ) as Record<
      StudioSurface,
      { x: number; u: number; xu: number; y: number; v: number; yv: number; count: number }
    >,
  };
}

async function createRegions(
  root: Object3D,
  onProgress: (progress: number) => void,
  isCancelled: () => boolean,
) {
  const { indicesByMesh, bounds, orientationSums } = createEmptyRegions();
  root.updateMatrixWorld(true);
  const meshes: Object3D[] = [];
  root.traverse((child) => {
    const mesh = child as Mesh & { isMesh?: boolean };
    if (mesh.isMesh && mesh.geometry?.getAttribute("position") && mesh.geometry.getAttribute("uv"))
      meshes.push(child);
  });
  const triangleCounts = meshes.map((child) => {
    const geometry = (child as Mesh).geometry;
    return (geometry.getIndex()?.count ?? geometry.getAttribute("position").count) / 3;
  });
  const totalTriangles = triangleCounts.reduce((sum, count) => sum + count, 0);
  let completedTriangles = 0;
  const a = new Vector3();
  const b = new Vector3();
  const c = new Vector3();
  const edgeA = new Vector3();
  const edgeB = new Vector3();
  const normal = new Vector3();
  const uv = new Vector2();

  for (let meshIndex = 0; meshIndex < meshes.length; meshIndex += 1) {
    const child = meshes[meshIndex]!;
    const mesh = child as Mesh;
    const geometry = mesh.geometry;
    const position = geometry.getAttribute("position");
    const texcoord = geometry.getAttribute("uv");
    const index = geometry.getIndex();
    const triangleCount = triangleCounts[meshIndex]!;
    const indices: SurfaceIndices = {
      "front-body": [],
      "back-body": [],
      "left-sleeve": [],
      "right-sleeve": [],
    };
    indicesByMesh.set(child, indices);
    for (let batchStart = 0; batchStart < triangleCount; batchStart += 8192) {
      const batchEnd = Math.min(batchStart + 8192, triangleCount);
      for (let triangle = batchStart; triangle < batchEnd; triangle += 1) {
        const offset = triangle * 3;
        const ia = index ? index.getX(offset) : offset;
        const ib = index ? index.getX(offset + 1) : offset + 1;
        const ic = index ? index.getX(offset + 2) : offset + 2;
        a.fromBufferAttribute(position, ia).applyMatrix4(child.matrixWorld);
        b.fromBufferAttribute(position, ib).applyMatrix4(child.matrixWorld);
        c.fromBufferAttribute(position, ic).applyMatrix4(child.matrixWorld);
        edgeA.subVectors(b, a);
        edgeB.subVectors(c, a);
        normal.crossVectors(edgeA, edgeB).normalize();
        const centerU = (texcoord.getX(ia) + texcoord.getX(ib) + texcoord.getX(ic)) / 3;
        const centerV = (texcoord.getY(ia) + texcoord.getY(ib) + texcoord.getY(ic)) / 3;
        const panel = classifyUvChart(centerU, centerV);
        // Keep trim and neckline charts on their original GLB material.
        if (!panel) continue;
        const centerX = (a.x + b.x + c.x) / 3;
        indices[panel].push(ia, ib, ic);
        uv.set(texcoord.getX(ia), texcoord.getY(ia));
        bounds[panel].min.min(uv);
        bounds[panel].max.max(uv);
        uv.set(texcoord.getX(ib), texcoord.getY(ib));
        bounds[panel].min.min(uv);
        bounds[panel].max.max(uv);
        uv.set(texcoord.getX(ic), texcoord.getY(ic));
        bounds[panel].min.min(uv);
        bounds[panel].max.max(uv);
        const centerY = (a.y + b.y + c.y) / 3;
        const sums = orientationSums[panel];
        sums.x += centerX;
        sums.u += centerU;
        sums.xu += centerX * centerU;
        sums.y += centerY;
        sums.v += centerV;
        sums.yv += centerY * centerV;
        sums.count += 1;
      }
      completedTriangles += batchEnd - batchStart;
      onProgress(completedTriangles / totalTriangles);
      await new Promise<void>((resolve) => window.setTimeout(resolve, 0));
      if (isCancelled()) return null;
    }
  }
  const orientation = Object.fromEntries(
    PANEL_IDS.map((id) => {
      const sums = orientationSums[id];
      const uCovariance = sums.count * sums.xu - sums.x * sums.u;
      const vCovariance = sums.count * sums.yv - sums.y * sums.v;
      return [
        id,
        {
          uvIncreasesWithX: uCovariance >= 0,
          uvIncreasesWithY: vCovariance >= 0,
        },
      ];
    }),
  ) as Record<StudioSurface, PanelOrientation>;
  return { indicesByMesh, bounds, orientation };
}

function makePanelTexture(
  base: Texture | null,
  panel: GarmentPanel,
  artwork: CanvasTexture | null,
  uvMin: Vector2,
  uvMax: Vector2,
  orientation: PanelOrientation,
  flipY: boolean,
  context: CanvasRenderingContext2D,
  texture: CanvasTexture,
) {
  context.clearRect(0, 0, ATLAS_SIZE, ATLAS_SIZE);
  if (base?.image) {
    context.filter = `brightness(${Math.max(0, Math.min(2, panel.fabric.brightness))})`;
    context.drawImage(base.image as CanvasImageSource, 0, 0, ATLAS_SIZE, ATLAS_SIZE);
    context.filter = "none";
  } else {
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, ATLAS_SIZE, ATLAS_SIZE);
  }

  context.save();
  const u0 = Math.min(uvMin.x, uvMax.x) * ATLAS_SIZE;
  const u1 = Math.max(uvMin.x, uvMax.x) * ATLAS_SIZE;
  const v0 = (flipY ? 1 - Math.max(uvMin.y, uvMax.y) : Math.min(uvMin.y, uvMax.y)) * ATLAS_SIZE;
  const v1 = (flipY ? 1 - Math.min(uvMin.y, uvMax.y) : Math.max(uvMin.y, uvMax.y)) * ATLAS_SIZE;
  context.beginPath();
  context.rect(u0, v0, u1 - u0, v1 - v0);
  context.clip();
  context.globalCompositeOperation = "multiply";
  context.fillStyle = panel.fabric.color || panel.backgroundColor;
  context.fillRect(0, 0, ATLAS_SIZE, ATLAS_SIZE);
  context.globalCompositeOperation = "source-over";
  if (artwork?.image) {
    const leftU = orientation.uvIncreasesWithX ? uvMin.x : uvMax.x;
    const rightU = orientation.uvIncreasesWithX ? uvMax.x : uvMin.x;
    const topV = orientation.uvIncreasesWithY ? uvMax.y : uvMin.y;
    const bottomV = orientation.uvIncreasesWithY ? uvMin.y : uvMax.y;
    const left = leftU * ATLAS_SIZE;
    const right = rightU * ATLAS_SIZE;
    const top = (flipY ? 1 - topV : topV) * ATLAS_SIZE;
    const bottom = (flipY ? 1 - bottomV : bottomV) * ATLAS_SIZE;
    context.setTransform(right - left, 0, 0, bottom - top, left, top);
    context.drawImage(artwork.image as CanvasImageSource, 0, 0, 1, 1);
    context.setTransform(1, 0, 0, 1, 0, 0);
  }
  context.restore();
  texture.needsUpdate = true;
}

function useFabricBump(panel: GarmentPanel) {
  const bump = useMemo(() => {
    const size = 96;
    const data = new DataTexture(
      createFabricBumpPixels(panel.fabric, size),
      size,
      size,
      RGBAFormat,
      UnsignedByteType,
    );
    data.wrapS = RepeatWrapping;
    data.wrapT = RepeatWrapping;
    data.repeat.set(3, 4);
    data.needsUpdate = true;
    data.magFilter = LinearFilter;
    data.minFilter = LinearFilter;
    return { data, scale: createFabricMaterialConfig(panel.fabric).bumpScale };
  }, [panel.fabric]);
  useEffect(() => () => bump.data.dispose(), [bump]);
  return bump;
}

function useArtworkTexture(panel: GarmentPanel) {
  const invalidate = useThree((state) => state.invalidate);
  const [texture, setTexture] = useState<CanvasTexture | null>(null);
  const panelRef = useRef(panel);
  const paintRef = useRef<() => void>(() => undefined);
  const images = useRef(new Map<string, HTMLImageElement>());
  panelRef.current = panel;

  useEffect(() => {
    const canvas = document.createElement("canvas");
    canvas.width = ART_SIZE;
    canvas.height = ART_SIZE;
    const context = canvas.getContext("2d");
    if (!context) return;
    const imageCache = images.current;
    const nextTexture = new CanvasTexture(canvas);
    nextTexture.colorSpace = SRGBColorSpace;
    nextTexture.minFilter = LinearFilter;
    nextTexture.magFilter = LinearFilter;
    let disposed = false;
    paintRef.current = () => {
      if (disposed) return;
      const imageMap = new Map<string, HTMLImageElement>();
      for (const item of panelRef.current.artwork) {
        if (item.kind === "image") {
          const image = imageCache.get(item.src);
          if (image) imageMap.set(item.id, image);
        }
      }
      const currentPanel = panelRef.current;
      // Anchored images are drawn once into the GLB's UV atlas below. Drawing
      // them into the legacy panel artwork texture as well creates a ghost at
      // the old millimetre position whenever the anchor is moved.
      paintPanelTexture(
        context,
        {
          ...currentPanel,
          artwork: currentPanel.artwork.filter(
            (item) => item.kind !== "image" || !item.surfaceAnchor,
          ),
        },
        imageMap,
        ART_SIZE,
        false,
      );
      nextTexture.needsUpdate = true;
      invalidate();
    };
    setTexture(nextTexture);
    return () => {
      disposed = true;
      for (const image of imageCache.values()) {
        image.onload = null;
        image.onerror = null;
        image.src = "";
      }
      imageCache.clear();
      nextTexture.dispose();
    };
  }, [invalidate]);

  useEffect(() => {
    const activeSources = new Set(
      panel.artwork.flatMap((item) =>
        item.kind === "image" && !item.surfaceAnchor ? [item.src] : [],
      ),
    );
    for (const [src, image] of images.current) {
      if (activeSources.has(src)) continue;
      image.onload = null;
      image.onerror = null;
      image.src = "";
      images.current.delete(src);
    }
    for (const item of panel.artwork) {
      if (item.kind !== "image" || item.surfaceAnchor || images.current.has(item.src)) continue;
      const image = new Image();
      image.onload = () => paintRef.current();
      image.onerror = () => paintRef.current();
      images.current.set(item.src, image);
      image.src = item.src;
    }
    paintRef.current();
  }, [panel, texture]);
  return texture;
}

function createSubsetGeometry(source: BufferGeometry, indices: number[]) {
  const geometry = new BufferGeometry();
  for (const [name, attribute] of Object.entries(source.attributes)) {
    geometry.setAttribute(name, attribute);
  }
  geometry.setIndex(indices);
  return geometry;
}

type SurfaceArtworkSelection = {
  id: string;
  surface: StudioSurface;
  uv: { x: number; y: number };
  widthUv: number;
  heightUv: number;
  rotationDeg: number;
};

function drawSelectionHandles(
  context: CanvasRenderingContext2D,
  selection: SurfaceArtworkSelection,
  flipY: boolean,
) {
  const centerX = selection.uv.x * 512;
  const centerY = (flipY ? 1 - selection.uv.y : selection.uv.y) * 512;
  const width = selection.widthUv * 512;
  const height = selection.heightUv * 512;
  context.save();
  context.translate(centerX, centerY);
  context.rotate((selection.rotationDeg * Math.PI) / 180);
  context.strokeStyle = "#fff";
  context.lineWidth = 2;
  context.setLineDash([5, 3]);
  context.strokeRect(-width / 2, -height / 2, width, height);
  context.setLineDash([]);
  context.strokeStyle = "#171715";
  context.fillStyle = "#fff";
  for (const x of [-width / 2, width / 2]) {
    for (const y of [-height / 2, height / 2]) {
      context.fillRect(x - 5, y - 5, 10, 10);
      context.strokeRect(x - 5, y - 5, 10, 10);
    }
  }
  context.beginPath();
  context.moveTo(0, -height / 2);
  context.lineTo(0, -height / 2 - 20);
  context.stroke();
  context.beginPath();
  context.arc(0, -height / 2 - 20, 6, 0, Math.PI * 2);
  context.fill();
  context.stroke();
  context.restore();
}

function updateSurfaceTexture(
  prepared: { surfaces: SurfaceMap; sourceTexture: Texture | null },
  panelId: StudioSurface,
  panel: GarmentPanel,
  artwork: CanvasTexture | null,
  bump: ReturnType<typeof useFabricBump>,
  invalidate: () => void,
) {
  const surface = prepared.surfaces[panelId];
  const redraw = () => updateSurfaceTexture(prepared, panelId, panel, artwork, bump, invalidate);
  redrawLatestSurface.set(panelId, redraw);
  const startedAt = performance.now();
  makePanelTexture(
    prepared.sourceTexture,
    panel,
    artwork,
    surface.uvMin,
    surface.uvMax,
    surface.orientation,
    surface.flipY,
    surface.context,
    surface.texture,
  );
  for (const item of panel.artwork) {
    if (item.kind !== "image" || !item.surfaceAnchor || !item.visible) continue;
    let image = surfaceArtworkImages.get(item.src);
    if (!image) {
      image = new Image();
      surfaceArtworkImages.set(item.src, image);
      image.onload = () => {
        // Decode may finish after a drag changed the anchor. Always repaint
        // from the latest project snapshot for every surface using this asset.
        for (const repaint of redrawLatestSurface.values()) repaint();
      };
      image.src = item.src;
    }
    if (!image.complete || !image.naturalWidth) continue;
    const anchor = item.surfaceAnchor;
    const centerX = anchor.uv.x * ATLAS_SIZE;
    const centerY = (surface.flipY ? 1 - anchor.uv.y : anchor.uv.y) * ATLAS_SIZE;
    const width = (item.widthMm / panel.dimensions.widthMm) * ATLAS_SIZE;
    const height = (item.heightMm / panel.dimensions.heightMm) * ATLAS_SIZE;
    surface.context.save();
    surface.context.globalAlpha = item.opacity;
    surface.context.translate(centerX, centerY);
    surface.context.rotate((item.rotationDeg * Math.PI) / 180);
    surface.context.drawImage(image, -width / 2, -height / 2, width, height);
    surface.context.restore();
  }
  surface.texture.needsUpdate = true;
  if (!measuredArtworkPanels.has(panelId)) {
    measuredArtworkPanels.add(panelId);
    console.info(
      `[HMLND 3D timing] ${panelId} UV artwork texture: ${Math.round(performance.now() - startedAt)} ms`,
    );
  }
  const config = createFabricMaterialConfig(panel.fabric);
  for (const material of surface.materials) {
    material.roughness = config.roughness;
    material.metalness = config.metalness;
    material.bumpMap = bump.data;
    material.bumpScale = bump.scale;
    material.needsUpdate = true;
  }
  invalidate();
}

function estimatePreviewTextureBytes(prepared: {
  surfaces: SurfaceMap;
  ownedMaterials: MeshStandardMaterial[];
}) {
  const textures = new Map<string, Texture>();
  for (const surface of Object.values(prepared.surfaces))
    textures.set(surface.texture.uuid, surface.texture);
  for (const material of prepared.ownedMaterials) {
    for (const texture of [material.normalMap, material.metalnessMap, material.roughnessMap]) {
      if (texture) textures.set(texture.uuid, texture);
    }
  }
  let bytes = 0;
  for (const texture of textures.values()) {
    const image = texture.image as {
      width?: number;
      height?: number;
      naturalWidth?: number;
      naturalHeight?: number;
    };
    const width = image.width ?? image.naturalWidth ?? 0;
    const height = image.height ?? image.naturalHeight ?? 0;
    const usesMipmaps =
      texture.generateMipmaps && [1004, 1005, 1007, 1008].includes(texture.minFilter);
    bytes += width * height * 4 * (usesMipmaps ? 4 / 3 : 1);
  }
  return bytes;
}

export function ImportedTShirtModel({
  project,
  previewStartedAt,
  onSurfaceSelect,
  placement,
  onSurfaceMove,
  selectedArtwork,
  onDragStateChange,
  onArtworkTransform,
}: {
  project: DesignProject;
  previewStartedAt: number;
  onSurfaceSelect?:
    | ((
        surface: StudioSurface,
        uv: { x: number; y: number },
        meshName: string,
        faceIndex: number,
        point: [number, number, number],
        normal: [number, number, number],
      ) => void)
    | undefined;
  placement?: { src: string; image?: HTMLImageElement } | null | undefined;
  onSurfaceMove?:
    | ((
        surface: StudioSurface,
        uv: { x: number; y: number },
        buttons: number,
        meshName: string,
        faceIndex: number,
        point: [number, number, number],
        normal: [number, number, number],
      ) => void)
    | undefined;
  selectedArtwork?: SurfaceArtworkSelection | null | undefined;
  onDragStateChange?: ((dragging: boolean) => void) | undefined;
  onArtworkTransform?:
    ((transform: { widthUv: number; heightUv: number; rotationDeg: number }) => void) | undefined;
}) {
  const gltf = useLoader(GLTFLoader, MODEL_URL);
  const gl = useThree((state) => state.gl);
  const invalidate = useThree((state) => state.invalidate);
  const [regionResult, setRegionResult] = useState<{
    scene: Group;
    regions: NonNullable<Awaited<ReturnType<typeof createRegions>>>;
  } | null>(null);
  const firstFrameReported = useRef(false);
  const reportFirstFrame = useCallback(
    (current: { surfaces: SurfaceMap; ownedMaterials: MeshStandardMaterial[] }) => {
      if (firstFrameReported.current) return;
      firstFrameReported.current = true;
      setTShirtPreviewStatus({ phase: "ready" });
      console.info(
        `[HMLND 3D timing] actual GLB first frame: ${Math.round(performance.now() - previewStartedAt)} ms from opening 3D view; renderer has ${gl.info.memory.textures} GPU textures and ${gl.info.memory.geometries} geometries; estimated texture storage ${Math.round(estimatePreviewTextureBytes(current) / 1048576)} MiB`,
      );
    },
    [gl, previewStartedAt],
  );
  const frontPanel = project.panels["front-body"];
  const backPanel = project.panels["back-body"];
  const leftPanel = project.panels["left-sleeve"];
  const rightPanel = project.panels["right-sleeve"];
  const frontArt = useArtworkTexture(frontPanel);
  const backArt = useArtworkTexture(backPanel);
  const leftArt = useArtworkTexture(leftPanel);
  const rightArt = useArtworkTexture(rightPanel);
  const frontBump = useFabricBump(frontPanel);
  const backBump = useFabricBump(backPanel);
  const leftBump = useFabricBump(leftPanel);
  const rightBump = useFabricBump(rightPanel);

  useEffect(() => {
    const scene = gltf.scene.clone(true);
    let active = true;
    setRegionResult(null);
    const preparationStartedAt = performance.now();
    void createRegions(
      scene,
      (progress) => {
        if (active)
          setTShirtPreviewStatus({
            phase: "preparing",
            progress: Math.floor(progress * 20) * 5,
          });
      },
      () => !active,
    )
      .then((regions) => {
        if (active && regions) {
          console.info(
            `[HMLND 3D timing] UV geometry preparation: ${Math.round(performance.now() - preparationStartedAt)} ms`,
          );
          setRegionResult({ scene, regions });
        }
      })
      .catch((error: unknown) => {
        if (active)
          setTShirtPreviewStatus({
            phase: "error",
            message: error instanceof Error ? error.message : String(error),
          });
      });
    return () => {
      active = false;
    };
  }, [gltf]);

  useEffect(() => {
    const resource = performance
      .getEntriesByName(new URL(MODEL_URL, window.location.href).href)
      .filter((entry): entry is PerformanceResourceTiming => entry.entryType === "resource")
      .at(-1);
    const now = performance.now();
    const transferMs = resource ? resource.responseEnd - resource.startTime : null;
    const postResponseMs = resource ? Math.max(0, now - resource.responseEnd) : null;
    console.info(
      `[HMLND 3D timing] GLB transfer ${transferMs === null ? "unavailable" : `${Math.round(transferMs)} ms`}; GLTF parse + embedded texture decode ${postResponseMs === null ? "unavailable" : `${Math.round(postResponseMs)} ms`}`,
    );
  }, [gltf, previewStartedAt]);

  const prepared = useMemo(() => {
    if (!regionResult) return null;
    const { scene, regions } = regionResult;
    const baseMaterials: MeshStandardMaterial[] = [];
    scene.traverse((child) => {
      const mesh = child as Mesh & { isMesh?: boolean };
      if (!mesh.isMesh || !mesh.material) return;
      const material = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
      if ((material as MeshStandardMaterial)?.isMeshStandardMaterial) {
        baseMaterials.push(material as MeshStandardMaterial);
      }
    });
    const baseMaterial = baseMaterials[0] ?? null;
    const sourceTexture = baseMaterial?.map ?? null;
    const flipY = sourceTexture?.flipY ?? true;
    const surfaces = {} as SurfaceMap;
    for (const panelId of PANEL_IDS) {
      const canvas = document.createElement("canvas");
      canvas.width = ATLAS_SIZE;
      canvas.height = ATLAS_SIZE;
      const context = canvas.getContext("2d");
      if (!context) throw new Error("Could not create the garment UV texture canvas.");
      const texture = new CanvasTexture(canvas);
      texture.colorSpace = SRGBColorSpace;
      texture.flipY = flipY;
      texture.minFilter = LinearFilter;
      texture.magFilter = LinearFilter;
      const previewCanvas = document.createElement("canvas");
      previewCanvas.width = 512;
      previewCanvas.height = 512;
      const previewContext = previewCanvas.getContext("2d");
      if (!previewContext) throw new Error("Could not create surface artwork preview.");
      const previewTexture = new CanvasTexture(previewCanvas);
      previewTexture.colorSpace = SRGBColorSpace;
      previewTexture.flipY = flipY;
      previewTexture.minFilter = LinearFilter;
      previewTexture.magFilter = LinearFilter;
      surfaces[panelId] = {
        canvas,
        context,
        texture,
        uvMin: regions.bounds[panelId].min,
        uvMax: regions.bounds[panelId].max,
        orientation: regions.orientation[panelId],
        flipY,
        materials: [],
        previewCanvas,
        previewContext,
        previewTexture,
        previewMaterials: [],
      };
    }

    const ownedGeometries: BufferGeometry[] = [];
    const ownedMaterials: MeshStandardMaterial[] = [];
    const sourceMeshes: Object3D[] = [];
    scene.traverse((child) => {
      const mesh = child as Mesh & { isMesh?: boolean };
      if (mesh.isMesh && mesh.geometry) sourceMeshes.push(child);
    });
    for (const child of sourceMeshes) {
      const mesh = child as Mesh & { isMesh?: boolean };
      if (!mesh.isMesh || !mesh.geometry) continue;
      const geometryIndex = mesh.geometry.getIndex();
      if (!geometryIndex) continue;
      const splitIndices = regions.indicesByMesh.get(child);
      if (!splitIndices) continue;
      const group = mesh.parent;
      if (!group) continue;
      const sourceGeometry = mesh.geometry;
      const originalMaterial = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
      if (!originalMaterial || !(originalMaterial as MeshStandardMaterial).isMeshStandardMaterial)
        continue;
      const replacements = [] as Mesh[];
      for (const panelId of PANEL_IDS) {
        const subset = createSubsetGeometry(sourceGeometry, splitIndices[panelId]);
        if (subset.getIndex()?.count === 0) {
          subset.dispose();
          continue;
        }
        ownedGeometries.push(subset);
        const material = (originalMaterial as MeshStandardMaterial).clone();
        material.color = new Color("#ffffff");
        material.map = surfaces[panelId].texture;
        surfaces[panelId].materials.push(material);
        ownedMaterials.push(material);
        const part = new Mesh(subset, material);
        part.name = `${mesh.name || "ImportedTShirt"}-${panelId}`;
        part.userData["designPanelId"] = panelId;
        part.userData["sourceMeshName"] = mesh.name || "garment-mesh";
        part.castShadow = mesh.castShadow;
        part.receiveShadow = mesh.receiveShadow;
        part.onAfterRender = () => {
          reportFirstFrame({ surfaces, ownedMaterials });
          part.onAfterRender = () => undefined;
        };
        replacements.push(part);
        const previewMaterial = new MeshStandardMaterial({
          map: surfaces[panelId].previewTexture,
          transparent: true,
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: -1,
        });
        surfaces[panelId].previewMaterials.push(previewMaterial);
        ownedMaterials.push(previewMaterial);
        const previewPart = new Mesh(subset, previewMaterial);
        previewPart.userData["placementPreview"] = true;
        previewPart.raycast = () => undefined;
        replacements.push(previewPart);
      }
      const replacementGroup = new Group();
      replacementGroup.copy(mesh, false);
      group.remove(mesh);
      group.add(replacementGroup);
      for (const part of replacements) replacementGroup.add(part);
    }
    return { scene, surfaces, ownedGeometries, ownedMaterials, sourceTexture };
  }, [regionResult, reportFirstFrame]);

  useEffect(
    () => () => {
      if (!prepared) return;
      for (const surface of Object.values(prepared.surfaces)) {
        surface.texture.dispose();
        surface.previewTexture.dispose();
      }
      for (const geometry of prepared.ownedGeometries) geometry.dispose();
      for (const material of prepared.ownedMaterials) material.dispose();
    },
    [prepared],
  );
  useEffect(() => {
    if (prepared)
      updateSurfaceTexture(prepared, "front-body", frontPanel, frontArt, frontBump, invalidate);
  }, [prepared, frontPanel, frontArt, frontBump, invalidate]);
  useEffect(() => {
    if (prepared)
      updateSurfaceTexture(prepared, "back-body", backPanel, backArt, backBump, invalidate);
  }, [prepared, backPanel, backArt, backBump, invalidate]);
  useEffect(() => {
    if (prepared)
      updateSurfaceTexture(prepared, "left-sleeve", leftPanel, leftArt, leftBump, invalidate);
  }, [prepared, leftPanel, leftArt, leftBump, invalidate]);
  useEffect(() => {
    if (prepared)
      updateSurfaceTexture(prepared, "right-sleeve", rightPanel, rightArt, rightBump, invalidate);
  }, [prepared, rightPanel, rightArt, rightBump, invalidate]);
  const pointerUv = useRef<{ surface: StudioSurface; uv: { x: number; y: number } } | null>(null);
  const placementImage = useRef<HTMLImageElement | null>(null);
  const activeDrag = useRef<{
    pointerId: number;
    mode: "move" | "resize" | "rotate";
    startWidthUv: number;
    startHeightUv: number;
    startRotationDeg: number;
    rotationOffset: number;
    target: {
      setPointerCapture(pointerId: number): void;
      releasePointerCapture(pointerId: number): void;
    };
  } | null>(null);
  useEffect(() => {
    if (!placement?.src) {
      placementImage.current = null;
      return;
    }
    const image = placement.image ?? new Image();
    image.onload = () => invalidate();
    if (!placement.image) image.src = placement.src;
    placementImage.current = image;
    return () => {
      image.onload = null;
      placementImage.current = null;
    };
  }, [placement?.src, placement?.image, invalidate]);
  useEffect(() => {
    if (!prepared) return;
    for (const surface of Object.values(prepared.surfaces)) {
      surface.previewContext.clearRect(0, 0, 512, 512);
      surface.previewTexture.needsUpdate = true;
    }
    const hit = pointerUv.current;
    const image = placementImage.current;
    if (placement && hit && image?.complete && image.naturalWidth) {
      const target = prepared.surfaces[hit.surface];
      const x = hit.uv.x * 512;
      const y = (target.flipY ? 1 - hit.uv.y : hit.uv.y) * 512;
      const w = 512 * 0.14;
      const h = w * (image.naturalHeight / image.naturalWidth);
      target.previewContext.drawImage(image, x - w / 2, y - h / 2, w, h);
      target.previewTexture.needsUpdate = true;
    }
    if (selectedArtwork) {
      const target = prepared.surfaces[selectedArtwork.surface];
      drawSelectionHandles(target.previewContext, selectedArtwork, target.flipY);
      target.previewTexture.needsUpdate = true;
    }
    invalidate();
  }, [prepared, placement, selectedArtwork, invalidate]);
  const frame = useMemo(() => {
    gltf.scene.updateMatrixWorld(true);
    const bounds = new Box3().setFromObject(gltf.scene);
    const center = bounds.getCenter(new Vector3());
    const size = bounds.getSize(new Vector3());
    const scale = 2.4 / Math.max(size.x, size.y, size.z);
    return { scale, position: center.multiplyScalar(-scale) };
  }, [gltf]);

  if (!prepared) return null;

  return (
    <group
      scale={frame.scale}
      position={frame.position.toArray()}
      onPointerDown={(event) => {
        if (event.object.userData["placementPreview"] || !selectedArtwork || !event.uv) return;
        const surfaceId = event.object.userData["designPanelId"] as StudioSurface | undefined;
        const surface = surfaceId ? prepared.surfaces[surfaceId] : null;
        if (!surface) return;
        const canvasX = event.uv.x * 512;
        const canvasY = (surface.flipY ? 1 - event.uv.y : event.uv.y) * 512;
        const centerX = selectedArtwork.uv.x * 512;
        const centerY = (surface.flipY ? 1 - selectedArtwork.uv.y : selectedArtwork.uv.y) * 512;
        const deltaX = canvasX - centerX;
        const deltaY = canvasY - centerY;
        const radians = (selectedArtwork.rotationDeg * Math.PI) / 180;
        const localCanvasX = deltaX * Math.cos(radians) + deltaY * Math.sin(radians);
        const localCanvasY = -deltaX * Math.sin(radians) + deltaY * Math.cos(radians);
        const halfWidth = (selectedArtwork.widthUv * 512) / 2;
        const halfHeight = (selectedArtwork.heightUv * 512) / 2;
        let mode: "move" | "resize" | "rotate" | null = null;
        if (Math.hypot(localCanvasX, localCanvasY + halfHeight + 20) <= 12) {
          mode = "rotate";
        } else if (
          Math.abs(Math.abs(localCanvasX) - halfWidth) <= 12 &&
          Math.abs(Math.abs(localCanvasY) - halfHeight) <= 12
        ) {
          mode = "resize";
        } else if (Math.abs(localCanvasX) <= halfWidth && Math.abs(localCanvasY) <= halfHeight) {
          mode = "move";
        }
        if (!mode) return;
        event.stopPropagation();
        const target = event.target as unknown as {
          setPointerCapture(pointerId: number): void;
          releasePointerCapture(pointerId: number): void;
        };
        try {
          target.setPointerCapture(event.pointerId);
          activeDrag.current = {
            pointerId: event.pointerId,
            mode,
            startWidthUv: selectedArtwork.widthUv,
            startHeightUv: selectedArtwork.heightUv,
            startRotationDeg: selectedArtwork.rotationDeg,
            rotationOffset:
              selectedArtwork.rotationDeg -
              ((Math.atan2(deltaY, deltaX) + Math.PI / 2) * 180) / Math.PI,
            target,
          };
          onDragStateChange?.(true);
        } catch {
          activeDrag.current = null;
          onDragStateChange?.(false);
        }
      }}
      onPointerUp={(event) => {
        if (activeDrag.current?.pointerId !== event.pointerId) return;
        event.stopPropagation();
        const active = activeDrag.current;
        activeDrag.current = null;
        try {
          active.target.releasePointerCapture(event.pointerId);
        } catch {
          /* already released */
        }
        onDragStateChange?.(false);
      }}
      onPointerCancel={(event) => {
        if (activeDrag.current?.pointerId !== event.pointerId) return;
        const active = activeDrag.current;
        activeDrag.current = null;
        try {
          active.target.releasePointerCapture(event.pointerId);
        } catch {
          /* already released */
        }
        onDragStateChange?.(false);
      }}
      onLostPointerCapture={(event) => {
        if (activeDrag.current?.pointerId !== event.pointerId) return;
        activeDrag.current = null;
        onDragStateChange?.(false);
      }}
      onClick={(event) => {
        if (event.object.userData["placementPreview"]) return;
        const surface = event.object.userData["designPanelId"] as StudioSurface | undefined;
        if (!surface || !event.uv) return;
        event.stopPropagation();
        onSurfaceSelect?.(
          surface,
          { x: event.uv.x, y: event.uv.y },
          String(event.object.userData["sourceMeshName"] ?? event.object.name),
          event.faceIndex ?? -1,
          event.point.toArray() as [number, number, number],
          (event.normal?.toArray() ?? [0, 0, 1]) as [number, number, number],
        );
      }}
      onPointerMove={(event) => {
        const surface = event.object.userData["designPanelId"] as StudioSurface | undefined;
        if (!surface || !event.uv || event.object.userData["placementPreview"]) return;
        pointerUv.current = { surface, uv: { x: event.uv.x, y: event.uv.y } };
        for (const target of Object.values(prepared?.surfaces ?? {})) {
          target.previewContext.clearRect(0, 0, 512, 512);
          target.previewTexture.needsUpdate = true;
        }
        const image = placementImage.current;
        if (placement && image?.complete && image.naturalWidth && prepared) {
          const target = prepared.surfaces[surface];
          const x = event.uv.x * 512;
          const y = (target.flipY ? 1 - event.uv.y : event.uv.y) * 512;
          const w = 512 * 0.14;
          const h = w * (image.naturalHeight / image.naturalWidth);
          target.previewContext.drawImage(image, x - w / 2, y - h / 2, w, h);
          target.previewTexture.needsUpdate = true;
        }
        if (selectedArtwork && prepared) {
          const selectedSurface = prepared.surfaces[selectedArtwork.surface];
          drawSelectionHandles(
            selectedSurface.previewContext,
            selectedArtwork,
            selectedSurface.flipY,
          );
          selectedSurface.previewTexture.needsUpdate = true;
        }
        if (activeDrag.current?.pointerId === event.pointerId) {
          event.stopPropagation();
          const active = activeDrag.current;
          if (active.mode === "move") {
            onSurfaceMove?.(
              surface,
              pointerUv.current.uv,
              1,
              String(event.object.userData["sourceMeshName"] ?? event.object.name),
              event.faceIndex ?? -1,
              event.point.toArray() as [number, number, number],
              (event.normal?.toArray() ?? [0, 0, 1]) as [number, number, number],
            );
          } else if (selectedArtwork && event.uv) {
            const selectedSurface = prepared.surfaces[selectedArtwork.surface];
            const centerX = selectedArtwork.uv.x * 512;
            const centerY =
              (selectedSurface.flipY ? 1 - selectedArtwork.uv.y : selectedArtwork.uv.y) * 512;
            const canvasX = event.uv.x * 512;
            const canvasY = (prepared.surfaces[surface].flipY ? 1 - event.uv.y : event.uv.y) * 512;
            const deltaX = canvasX - centerX;
            const deltaY = canvasY - centerY;
            if (active.mode === "rotate") {
              const rotationDeg =
                ((Math.atan2(deltaY, deltaX) + Math.PI / 2) * 180) / Math.PI +
                active.rotationOffset;
              onArtworkTransform?.({
                widthUv: active.startWidthUv,
                heightUv: active.startHeightUv,
                rotationDeg,
              });
            } else {
              const radians = (active.startRotationDeg * Math.PI) / 180;
              const localX = deltaX * Math.cos(radians) + deltaY * Math.sin(radians);
              const localY = -deltaX * Math.sin(radians) + deltaY * Math.cos(radians);
              const factor = Math.max(
                0.25,
                Math.min(
                  4,
                  Math.max(
                    Math.abs(localX) / Math.max(1, active.startWidthUv * 256),
                    Math.abs(localY) / Math.max(1, active.startHeightUv * 256),
                  ),
                ),
              );
              onArtworkTransform?.({
                widthUv: active.startWidthUv * factor,
                heightUv: active.startHeightUv * factor,
                rotationDeg: active.startRotationDeg,
              });
            }
          }
        }
        invalidate();
      }}
      onPointerOut={() => {
        if (activeDrag.current) return;
        pointerUv.current = null;
        for (const target of Object.values(prepared.surfaces)) {
          target.previewContext.clearRect(0, 0, 512, 512);
          target.previewTexture.needsUpdate = true;
        }
        invalidate();
      }}
    >
      <primitive object={prepared.scene} />
    </group>
  );
}
