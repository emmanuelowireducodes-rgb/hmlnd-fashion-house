import { Component, useEffect, useRef, useState } from "react";
import type { ComponentType, ErrorInfo, ReactNode } from "react";
import type { DesignProject } from "./designModel";
import type { CameraControlsHandle } from "./Garment3DScene";
type SceneProps = {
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
};
type SceneComponent = ComponentType<SceneProps>;

class SceneErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  override state: { error: Error | null } = { error: null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  override componentDidCatch(error: Error, _info: ErrorInfo) {
    console.error("HMLND 3D preview could not initialize", error);
  }

  override render() {
    if (this.state.error)
      return (
        <div className="studio-3d-state" role="alert">
          <strong>3D preview unavailable</strong>
          <span>
            {this.state.error.message || "The uploaded garment could not be loaded."} Your design
            remains saved in 2D.
          </span>
          <button type="button" onClick={() => window.location.reload()}>
            Retry 3D preview
          </button>
        </div>
      );
    return this.props.children;
  }
}

export function Garment3DViewer({
  project,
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
  onSurfaceSelect?: SceneProps["onSurfaceSelect"];
  placement?: { src: string; image?: HTMLImageElement } | null;
  cameraMode?: boolean;
  onSurfaceMove?: SceneProps["onSurfaceMove"];
  selectedArtwork?: SceneProps["selectedArtwork"];
  onDragStateChange?: SceneProps["onDragStateChange"];
  onArtworkTransform?: SceneProps["onArtworkTransform"];
  isArtworkDragging?: boolean;
}) {
  const [Scene, setScene] = useState<SceneComponent | null>(null);
  const [loadError, setLoadError] = useState(false);
  const controlsRef = useRef<CameraControlsHandle | null>(null);

  useEffect(() => {
    let active = true;
    void import("./Garment3DScene")
      .then((module) => {
        if (active) setScene(() => module.Garment3DScene);
      })
      .catch(() => {
        if (active) setLoadError(true);
      });
    return () => {
      active = false;
    };
  }, []);

  if (loadError)
    return (
      <div className="studio-3d-state" role="alert">
        <strong>3D preview could not be loaded</strong>
        <span>
          Refresh the workspace to try again. The 2D pattern and saved project are available.
        </span>
        <button type="button" onClick={() => window.location.reload()}>
          Retry 3D preview
        </button>
      </div>
    );
  if (!Scene)
    return (
      <div className="studio-3d-state" role="status" aria-live="polite">
        <span className="studio-3d-spinner" />
        <strong>Preparing 3D garment…</strong>
      </div>
    );

  return (
    <SceneErrorBoundary>
      <Scene
        project={project}
        controlsRef={controlsRef}
        onSurfaceSelect={onSurfaceSelect}
        placement={placement}
        cameraMode={cameraMode}
        onSurfaceMove={onSurfaceMove}
        selectedArtwork={selectedArtwork}
        onDragStateChange={onDragStateChange}
        onArtworkTransform={onArtworkTransform}
        isArtworkDragging={isArtworkDragging}
      />
    </SceneErrorBoundary>
  );
}
