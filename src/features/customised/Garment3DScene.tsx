import {
  CameraControls,
  ContactShadows,
  type CameraControls as CameraControlsApi,
  useProgress,
} from "@react-three/drei";
import { Component, Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { ErrorInfo, ReactNode } from "react";
import { Canvas } from "@react-three/fiber";
import {
  CanvasTexture,
  Color,
  DataTexture,
  DoubleSide,
  LinearFilter,
  MathUtils,
  RepeatWrapping,
  SRGBColorSpace,
  UnsignedByteType,
  RGBAFormat,
} from "three";
import type { DesignProject, GarmentPanel } from "./designModel";
import { ImportedTShirtModel } from "./ImportedTShirtModel";
import { setTShirtPreviewStatus, useTShirtPreviewStatus } from "./tshirtPreviewStatus";
import { paintPanelTexture } from "./artworkTexture";
import {
  createFabricBumpPixels,
  createFabricMaterialConfig,
  createPanelEdgeGeometry,
  createPanelArtworkGeometry,
  createSleeveArtworkGeometry,
  createCollarArtworkGeometry,
  createTshirtDetailGeometries,
  CAMERA_VIEW_POSITIONS,
  disposeGarmentResources,
  PANEL_SURFACE_MAPPING,
} from "./garment3d";

const TEXTURE_SIZE = 768;
const EDGE_PANELS = ["front-body"] as const;

function ModelLoadingStatus() {
  const { progress, item } = useProgress();
  const percent = Math.round(progress);
  useEffect(() => {
    setTShirtPreviewStatus({ phase: "loading", progress: percent, item });
  }, [percent, item]);
  return null;
}

class ImportedModelErrorBoundary extends Component<
  { children: ReactNode },
  { error: Error | null }
> {
  override state: { error: Error | null } = { error: null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  override componentDidCatch(error: Error, _info: ErrorInfo) {
    console.error("HMLND uploaded T-shirt model failed", error);
    setTShirtPreviewStatus({ phase: "error", message: error.message });
  }

  override render() {
    if (this.state.error) return null;
    return this.props.children;
  }
}

function usePanelTexture(panel: GarmentPanel) {
  const [texture, setTexture] = useState<CanvasTexture | null>(null);
  const panelRef = useRef(panel);
  const paintRef = useRef<() => void>(() => undefined);
  const imageCacheRef = useRef(new Map<string, HTMLImageElement>());
  panelRef.current = panel;

  useEffect(() => {
    let disposed = false;
    const canvas = document.createElement("canvas");
    canvas.width = TEXTURE_SIZE;
    canvas.height = TEXTURE_SIZE;
    const context = canvas.getContext("2d");
    if (!context) return;

    const imageCache = imageCacheRef.current;
    const textureCanvas = new CanvasTexture(canvas);
    textureCanvas.colorSpace = SRGBColorSpace;
    textureCanvas.minFilter = LinearFilter;
    textureCanvas.magFilter = LinearFilter;
    const paint = () => {
      if (disposed) return;
      const currentPanel = panelRef.current;
      const imagesById = new Map<string, HTMLImageElement>();
      for (const item of currentPanel.artwork) {
        if (item.kind === "image") {
          const image = imageCache.get(item.src);
          if (image) imagesById.set(item.id, image);
        }
      }
      paintPanelTexture(context, currentPanel, imagesById, TEXTURE_SIZE);
      textureCanvas.needsUpdate = true;
    };
    paintRef.current = paint;

    setTexture(textureCanvas);
    return () => {
      disposed = true;
      for (const image of imageCache.values()) {
        image.onload = null;
        image.onerror = null;
        image.src = "";
      }
      disposeGarmentResources({ textures: [textureCanvas] });
    };
  }, []);

  useEffect(() => {
    const imageCache = imageCacheRef.current;
    const activeSources = new Set(
      panel.artwork.flatMap((item) => (item.kind === "image" ? [item.src] : [])),
    );
    for (const [src, image] of imageCache) {
      if (activeSources.has(src)) continue;
      image.onload = null;
      image.onerror = null;
      image.src = "";
      imageCache.delete(src);
    }
    for (const item of panel.artwork) {
      if (item.kind !== "image") continue;
      if (imageCache.has(item.src)) continue;
      const image = new Image();
      image.onload = () => paintRef.current();
      image.onerror = () => paintRef.current();
      imageCache.set(item.src, image);
      image.src = item.src;
    }
    paintRef.current();
  }, [panel, texture]);

  return texture;
}

function FabricSurface({ panel, faces }: { panel: GarmentPanel; faces: Array<"front" | "back"> }) {
  const surfaceId = PANEL_SURFACE_MAPPING[panel.id];
  const dimensions = panel.dimensions;
  const texture = usePanelTexture(panel);
  const faceKey = faces.join(",");
  const geometries = useMemo(() => {
    if (panel.id === "collar") return [createCollarArtworkGeometry(panel.fabric.wrinkles)];
    return faceKey.split(",").map((face) => {
      if (panel.id === "left-sleeve" || panel.id === "right-sleeve") {
        return createSleeveArtworkGeometry(
          panel.id,
          dimensions,
          face as "front" | "back",
          panel.fabric.wrinkles,
        );
      }
      return createPanelArtworkGeometry(
        panel.id,
        dimensions,
        face as "front" | "back",
        panel.fabric.wrinkles,
      );
    });
  }, [panel.id, dimensions, panel.fabric.wrinkles, faceKey]);
  const bump = useMemo(() => {
    const config = createFabricMaterialConfig(panel.fabric);
    const resolution = 96;
    const pixels = createFabricBumpPixels(panel.fabric, resolution);
    const data = new DataTexture(pixels, resolution, resolution, RGBAFormat, UnsignedByteType);
    data.wrapS = RepeatWrapping;
    data.wrapT = RepeatWrapping;
    data.repeat.set(3, 4);
    data.needsUpdate = true;
    data.magFilter = LinearFilter;
    data.minFilter = LinearFilter;
    return { data, bumpScale: config.bumpScale };
  }, [panel.fabric]);

  useEffect(() => () => disposeGarmentResources({ geometries }), [geometries]);
  useEffect(() => () => disposeGarmentResources({ textures: [bump.data] }), [bump]);

  const config = createFabricMaterialConfig(panel.fabric);
  const brightnessTint = new Color().setScalar(MathUtils.clamp(panel.fabric.brightness, 0, 2));
  return (
    <group>
      {geometries.map((geometry, index) => (
        <mesh
          key={`${faceKey}-${index}`}
          name={surfaceId}
          userData={{ designPanelId: panel.id, surfaceId }}
          geometry={geometry}
          castShadow
          receiveShadow
        >
          {texture ? (
            <meshStandardMaterial
              map={texture}
              color={brightnessTint}
              bumpMap={bump.data}
              bumpScale={bump.bumpScale}
              roughness={config.roughness}
              metalness={config.metalness}
              side={DoubleSide}
              polygonOffset
              polygonOffsetFactor={-2}
              transparent={false}
            />
          ) : (
            <meshStandardMaterial color={panel.fabric.color} roughness={0.82} side={DoubleSide} />
          )}
        </mesh>
      ))}
    </group>
  );
}

function TShirtModel({ project }: { project: DesignProject }) {
  const fabric = project.fabric;
  const edgeGeometries = useMemo(
    () =>
      EDGE_PANELS.map((id) =>
        createPanelEdgeGeometry(id, project.panels[id].dimensions, fabric.wrinkles),
      ),
    [project.panels, fabric.wrinkles],
  );
  useEffect(() => () => disposeGarmentResources({ geometries: edgeGeometries }), [edgeGeometries]);
  const seamGeometries = useMemo(
    () => createTshirtDetailGeometries(fabric.wrinkles),
    [fabric.wrinkles],
  );
  useEffect(() => () => disposeGarmentResources({ geometries: seamGeometries }), [seamGeometries]);

  return (
    <group>
      {edgeGeometries.map((geometry, index) => (
        <mesh key={`edge-${index}`} geometry={geometry} castShadow receiveShadow>
          <meshStandardMaterial color={fabric.color} roughness={0.9} side={DoubleSide} />
        </mesh>
      ))}
      <FabricSurface panel={project.panels["front-body"]} faces={["front"]} />
      <FabricSurface panel={project.panels["back-body"]} faces={["back"]} />
      <FabricSurface panel={project.panels["left-sleeve"]} faces={["front", "back"]} />
      <FabricSurface panel={project.panels["right-sleeve"]} faces={["front", "back"]} />
      <FabricSurface panel={project.panels.collar} faces={["front"]} />
      <FabricSurface panel={project.panels["neck-label"]} faces={["front"]} />
      {project.panels.pocket.artwork.length > 0 && (
        <FabricSurface panel={project.panels.pocket} faces={["front"]} />
      )}
      {seamGeometries.map((geometry, index) => (
        <mesh key={index} geometry={geometry} castShadow>
          <meshStandardMaterial color="#c1bbb0" roughness={0.92} metalness={0} />
        </mesh>
      ))}
    </group>
  );
}

type CameraView = keyof typeof CAMERA_VIEW_POSITIONS;
export type CameraControlsHandle = CameraControlsApi;

export function Garment3DScene({
  project,
  controlsRef,
  onSurfaceSelect,
  placement,
  cameraMode,
  onSurfaceMove,
  selectedArtwork,
  onDragStateChange,
  onArtworkTransform,
  isArtworkDragging,
}: {
  project: DesignProject;
  controlsRef: React.RefObject<CameraControlsHandle | null>;
  onSurfaceSelect?:
    | ((
        surface: "front-body" | "back-body" | "left-sleeve" | "right-sleeve",
        uv: { x: number; y: number },
        meshName: string,
        faceIndex: number,
        point: [number, number, number],
        normal: [number, number, number],
      ) => void)
    | undefined;
  placement?: { src: string; image?: HTMLImageElement } | null | undefined;
  cameraMode?: boolean | undefined;
  onSurfaceMove?:
    | ((
        surface: "front-body" | "back-body" | "left-sleeve" | "right-sleeve",
        uv: { x: number; y: number },
        buttons: number,
        meshName: string,
        faceIndex: number,
        point: [number, number, number],
        normal: [number, number, number],
      ) => void)
    | undefined;
  selectedArtwork?:
    | {
        id: string;
        surface: "front-body" | "back-body" | "left-sleeve" | "right-sleeve";
        uv: { x: number; y: number };
        widthUv: number;
        heightUv: number;
        rotationDeg: number;
      }
    | null
    | undefined;
  onDragStateChange?: ((dragging: boolean) => void) | undefined;
  onArtworkTransform?:
    ((transform: { widthUv: number; heightUv: number; rotationDeg: number }) => void) | undefined;
  isArtworkDragging?: boolean | undefined;
}) {
  const [view, setView] = useState<CameraView>("front");
  const [reducedMotion, setReducedMotion] = useState(false);
  const previewStatus = useTShirtPreviewStatus();
  const previewStartedAt = useRef(performance.now());
  useLayoutEffect(() => {
    setTShirtPreviewStatus({ phase: "loading", progress: 0 });
  }, []);
  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReducedMotion(media.matches);
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);
  const setCameraView = (next: CameraView) => {
    setView(next);
    const [x, y, z] = CAMERA_VIEW_POSITIONS[next];
    void controlsRef.current?.setLookAt(x, y, z, 0, 0.06, 0, !reducedMotion);
  };

  if (project.garment.kind !== "T-shirt")
    return (
      <div className="studio-3d-state" role="status">
        <strong>3D model in progress</strong>
        <span>
          The imported oversized T-shirt is available in this preview. Your{" "}
          {project.garment.kind.toLowerCase()} artwork remains in the project and its 2D pattern.
        </span>
      </div>
    );

  return (
    <div className="studio-3d-view" aria-label="Interactive 3D garment preview">
      <Canvas
        frameloop="demand"
        shadows
        dpr={[1, 1.25]}
        camera={{ position: [0, 0.12, 3.9], fov: 36, near: 0.1, far: 30 }}
        gl={{ antialias: true, alpha: false, powerPreference: "high-performance" }}
        onCreated={({ gl }) => {
          gl.setClearColor("#efeee9", 1);
        }}
      >
        <color attach="background" args={["#efeee9"]} />
        <ambientLight intensity={0.42} />
        <directionalLight
          position={[3.5, 4.5, 4]}
          intensity={2.15}
          castShadow
          shadow-mapSize={[512, 512]}
        />
        <directionalLight position={[-3, 2, -3]} intensity={0.8} />
        <directionalLight position={[-2, 1, 4]} intensity={0.45} />
        <ImportedModelErrorBoundary>
          <Suspense fallback={<ModelLoadingStatus />}>
            <ImportedTShirtModel
              project={project}
              previewStartedAt={previewStartedAt.current}
              onSurfaceSelect={onSurfaceSelect}
              placement={placement}
              onSurfaceMove={onSurfaceMove}
              selectedArtwork={selectedArtwork}
              onDragStateChange={onDragStateChange}
              onArtworkTransform={onArtworkTransform}
            />
          </Suspense>
        </ImportedModelErrorBoundary>
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -1.25, 0]} receiveShadow>
          <planeGeometry args={[14, 14]} />
          <shadowMaterial transparent opacity={0.18} />
        </mesh>
        <ContactShadows
          position={[0, -1.2, 0]}
          opacity={0.3}
          scale={5}
          blur={2.6}
          far={3}
          frames={1}
        />
        <CameraControls
          ref={controlsRef}
          makeDefault
          enabled={(cameraMode ?? false) && !isArtworkDragging && !selectedArtwork}
          minDistance={2.5}
          maxDistance={7.5}
        />
      </Canvas>
      {previewStatus.phase !== "ready" && (
        <div
          className="studio-3d-loading-overlay"
          role={previewStatus.phase === "error" ? "alert" : "status"}
          aria-live="polite"
        >
          {previewStatus.phase === "error" ? (
            <div className="studio-3d-state">
              <strong>Uploaded T-shirt could not be loaded</strong>
              <span>{previewStatus.message}</span>
              <button type="button" onClick={() => window.location.reload()}>
                Retry 3D preview
              </button>
            </div>
          ) : (
            <div className="studio-3d-state">
              <span className="studio-3d-spinner" />
              <strong>
                {previewStatus.phase === "preparing"
                  ? `Preparing garment surfaces… ${previewStatus.progress}%`
                  : `Loading uploaded oversized T-shirt… ${previewStatus.progress}%`}
              </strong>
              {previewStatus.phase === "loading" && previewStatus.item && (
                <span>{previewStatus.item.split("/").at(-1)}</span>
              )}
            </div>
          )}
        </div>
      )}
      <div className="studio-3d-toolbar" role="toolbar" aria-label="3D camera views">
        {(["front", "back", "left", "right"] as const).map((cameraView) => (
          <button
            key={cameraView}
            type="button"
            aria-pressed={view === cameraView}
            onClick={() => setCameraView(cameraView)}
          >
            {cameraView[0]?.toUpperCase()}
            {cameraView.slice(1)}
          </button>
        ))}
        <button type="button" aria-label="Reset camera" onClick={() => setCameraView("front")}>
          Reset
        </button>
      </div>
      <div className="studio-3d-label">IMPORTED OVERSIZED T-SHIRT · SOURCE MODEL</div>
    </div>
  );
}
