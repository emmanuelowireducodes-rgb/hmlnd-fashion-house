import { OrbitControls as DreiOrbitControls } from "@react-three/drei";
import { Canvas } from "@react-three/fiber";
import { useEffect, useMemo, useRef, useState } from "react";
import type { ComponentRef } from "react";
import { Box3, Vector3 } from "three";
import type { Texture } from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import type { GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";

type GarmentAsset = { id: string; label: string; url: string };
const ASSETS: GarmentAsset[] = [
  { id: "tshirt", label: "Oversized T-shirt", url: "/models/tshirt/source/oversized_t-shirt.glb" },
  {
    id: "hoodie",
    label: "Midnight Flame Hoodie",
    url: "/models/hoodie/source/PYROVEX%20%20The%20Midnight%20Flame%20Hoodie.glb",
  },
];
const VIEWS = ["front", "back", "left", "right", "three-quarter"] as const;
type View = (typeof VIEWS)[number];
type OrbitControlsApi = ComponentRef<typeof DreiOrbitControls>;
function ModelPrimitive({ gltf, center, scale }: { gltf: GLTF; center: Vector3; scale: number }) {
  const scene = useMemo(() => {
    const scene = gltf.scene.clone(true);
    if (new URLSearchParams(window.location.search).has("meshColors")) {
      const colors = ["#e63946", "#2a9d8f", "#457b9d", "#e9c46a", "#9b5de5", "#f15bb5"];
      let index = 0;
      scene.traverse((child) => {
        const mesh = child as typeof child & {
          isMesh?: boolean;
          material?: import("three").Material | import("three").Material[];
        };
        if (!mesh.isMesh || !mesh.material) return;
        const color = colors[index++ % colors.length]!;
        const tint = (material: import("three").Material) => {
          const cloned = material.clone();
          const standard = cloned as typeof cloned & {
            color?: import("three").Color;
            map?: Texture | null;
            normalMap?: Texture | null;
          };
          standard.color?.set(color);
          standard.map = null;
          standard.normalMap = null;
          return cloned;
        };
        mesh.material = Array.isArray(mesh.material)
          ? mesh.material.map(tint)
          : mesh.material
            ? tint(mesh.material)
            : mesh.material;
      });
    }
    return scene;
  }, [gltf]);
  return (
    <group scale={scale} position={[-center.x * scale, -center.y * scale, -center.z * scale]}>
      <primitive object={scene} />
    </group>
  );
}

function boundsString(box: Box3) {
  const size = box.getSize(new Vector3());
  const center = box.getCenter(new Vector3());
  return `size ${size.x.toFixed(4)} × ${size.y.toFixed(4)} × ${size.z.toFixed(4)}; center ${center.x.toFixed(4)}, ${center.y.toFixed(4)}, ${center.z.toFixed(4)}`;
}

function TexturePreview({ texture, index }: { texture: Texture; index: number }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = canvasRef.current;
    const image = texture.image as CanvasImageSource & { width?: number; height?: number };
    if (!canvas || !image) return;
    const width = image.width || 1;
    const height = image.height || 1;
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    if (!context) return;
    context.drawImage(image, 0, 0, width, height);
  }, [texture]);
  const image = texture.image as { width?: number; height?: number } | undefined;
  return (
    <figure key={index} style={{ margin: 0 }}>
      <figcaption>
        {texture.name || texture.userData["name"] || `Map ${index + 1}`} · {image?.width ?? "?"} ×{" "}
        {image?.height ?? "?"}
      </figcaption>
      <canvas
        ref={canvasRef}
        style={{
          display: "block",
          width: "min(100%, 360px)",
          maxHeight: 300,
          objectFit: "contain",
          background: "#222",
        }}
      />
    </figure>
  );
}

function ModelPanel({ asset }: { asset: GarmentAsset }) {
  const controls = useRef<OrbitControlsApi>(null);
  const [gltf, setGltf] = useState<GLTF | null>(null);
  const [loadState, setLoadState] = useState("Loading with Three.js GLTFLoader…");
  const [view, setView] = useState<View>("front");
  useEffect(() => {
    let active = true;
    const loader = new GLTFLoader();
    loader.load(
      asset.url,
      (loaded) => {
        if (!active) return;
        setGltf(loaded);
        setLoadState("Loaded with Three.js GLTFLoader.");
      },
      (event) => {
        if (active && event.total > 0) {
          const next = Math.round((event.loaded / event.total) * 100);
          setLoadState(`Downloading GLB: ${next}%`);
        }
      },
      (error) => {
        console.error(`Failed to load ${asset.label}`, error);
        if (active)
          setLoadState(
            `GLTFLoader error: ${error instanceof Error ? error.message : String(error)}`,
          );
      },
    );
    return () => {
      active = false;
    };
  }, [asset]);

  const originalBox = useMemo(() => (gltf ? new Box3().setFromObject(gltf.scene) : null), [gltf]);
  const center = useMemo(
    () => originalBox?.getCenter(new Vector3()) ?? new Vector3(),
    [originalBox],
  );
  const size = useMemo(
    () => originalBox?.getSize(new Vector3()) ?? new Vector3(1, 1, 1),
    [originalBox],
  );
  const modelScale = 2.4 / Math.max(size.x, size.y, size.z);
  const meshReport = useMemo(() => {
    if (!gltf) return [];
    const rows: Array<{
      name: string;
      geometry: string;
      uv: string;
      position: string;
      rotation: string;
      scale: string;
      material: string;
    }> = [];
    gltf.scene.updateMatrixWorld(true);
    gltf.scene.traverse((child) => {
      const mesh = child as typeof child & {
        isMesh?: boolean;
        geometry?: import("three").BufferGeometry;
        material?: import("three").Material | import("three").Material[];
      };
      if (!mesh.isMesh || !mesh.geometry) return;
      const geometry = mesh.geometry;
      geometry.computeBoundingBox();
      const geomBox = geometry.boundingBox;
      const worldPosition = child
        .getWorldPosition(new Vector3())
        .toArray()
        .map((n) => n.toFixed(4))
        .join(", ");
      const worldRotation = child
        .getWorldQuaternion(child.quaternion.clone())
        .toArray()
        .slice(0, 3)
        .map((n) => n.toFixed(4))
        .join(", ");
      const worldScale = child
        .getWorldScale(child.scale.clone())
        .toArray()
        .map((n) => n.toFixed(4))
        .join(", ");
      const uv = geometry.getAttribute("uv");
      let uvText = "missing";
      if (uv) {
        let minU = Infinity,
          maxU = -Infinity,
          minV = Infinity,
          maxV = -Infinity;
        for (let i = 0; i < uv.count; i++) {
          minU = Math.min(minU, uv.getX(i));
          maxU = Math.max(maxU, uv.getX(i));
          minV = Math.min(minV, uv.getY(i));
          maxV = Math.max(maxV, uv.getY(i));
        }
        uvText = `${uv.count} vertices; U ${minU.toFixed(4)}–${maxU.toFixed(4)}, V ${minV.toFixed(4)}–${maxV.toFixed(4)}`;
      }
      const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      rows.push({
        name: `${child.name || "(unnamed)"} / ${geometry.name || "geometry"}`,
        geometry: geomBox ? boundsString(geomBox) : "n/a",
        uv: uvText,
        position: worldPosition,
        rotation: worldRotation,
        scale: worldScale,
        material: materials
          .map((material) => material?.name || material?.type || "none")
          .join(", "),
      });
    });
    return rows;
  }, [gltf]);
  const textures = useMemo(() => {
    if (!gltf) return [];
    const found = new Set<Texture>();
    gltf.scene.traverse((child) => {
      const mesh = child as typeof child & {
        isMesh?: boolean;
        material?: import("three").Material | import("three").Material[];
      };
      if (!mesh.isMesh) return;
      for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
        const maps = material as import("three").Material & {
          map?: Texture | null;
          normalMap?: Texture | null;
          roughnessMap?: Texture | null;
        };
        if (maps.map) found.add(maps.map);
        if (maps.normalMap) found.add(maps.normalMap);
        if (maps.roughnessMap) found.add(maps.roughnessMap);
      }
    });
    return [...found];
  }, [gltf]);

  const directionFor = (next: View) => {
    const directions: Record<View, [number, number, number]> = {
      front: [0, 0.03, 1],
      back: [0, 0.03, -1],
      left: [-1, 0.03, 0],
      right: [1, 0.03, 0],
      "three-quarter": [0.65, 0.22, 0.72],
    };
    return new Vector3(...directions[next]).normalize().multiplyScalar(4.3);
  };
  useEffect(() => {
    const requested = new URLSearchParams(window.location.search).get("view");
    if (requested && VIEWS.includes(requested as View)) setView(requested as View);
  }, []);
  useEffect(() => {
    if (!gltf || !controls.current) return;
    controls.current.target.set(0, 0, 0);
    controls.current.object.position.copy(directionFor(view));
    controls.current.update();
  }, [gltf, view]);

  return (
    <section style={{ border: "1px solid #bbb", padding: 16, minWidth: 0 }}>
      <h2 style={{ fontSize: 24, margin: "0 0 8px" }}>{asset.label}</h2>
      <div style={{ height: 460, position: "relative", background: "#e9e7e0" }}>
        <Canvas camera={{ position: [0, 0.1, 4.3], fov: 34, near: 0.01, far: 100 }}>
          <color attach="background" args={["#e9e7e0"]} />
          <ambientLight intensity={1.25} />
          <directionalLight position={[3, 5, 5]} intensity={2} />
          <directionalLight position={[-4, 2, -4]} intensity={1.2} />
          {gltf && <ModelPrimitive gltf={gltf} center={center} scale={modelScale} />}
          <DreiOrbitControls ref={controls} makeDefault enableDamping />
        </Canvas>
        {!gltf && (
          <div
            role="status"
            style={{ position: "absolute", left: 8, top: 8, background: "white", padding: 8 }}
          >
            {loadState}
          </div>
        )}
        <nav
          aria-label={`${asset.label} camera views`}
          style={{
            position: "absolute",
            left: 8,
            bottom: 8,
            display: "flex",
            gap: 6,
            flexWrap: "wrap",
          }}
        >
          {VIEWS.map((preset) => (
            <button
              key={preset}
              onClick={() => setView(preset)}
              style={{
                padding: "6px 10px",
                background: view === preset ? "#222" : "white",
                color: view === preset ? "white" : "#222",
                border: "1px solid #444",
              }}
            >
              {preset}
            </button>
          ))}
        </nav>
      </div>
      <p role="status">{loadState}</p>
      {gltf && originalBox && (
        <>
          <p>
            <strong>Scene bounds:</strong> {boundsString(originalBox)}; render normalization scale{" "}
            {modelScale.toFixed(4)}.
          </p>
          <p>
            <strong>GLTFLoader scene:</strong> {gltf.scene.name || "unnamed"}; {meshReport.length}{" "}
            mesh object(s); {gltf.animations.length} animation(s).
          </p>
          <details open>
            <summary>Mesh names, geometry, UVs and world transforms</summary>
            {meshReport.map((row, index) => (
              <pre
                key={index}
                style={{ whiteSpace: "pre-wrap", fontSize: 12, background: "#f4f2ed", padding: 10 }}
              >
                {row.name}
                {"\n"}geometry bounds: {row.geometry}
                {"\n"}UV: {row.uv}
                {"\n"}world position: {row.position}; rotation: {row.rotation}; scale: {row.scale}
                {"\n"}material: {row.material}
              </pre>
            ))}
          </details>
          <details>
            <summary>Embedded material maps ({textures.length})</summary>
            <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
              {textures.map((texture, index) => (
                <TexturePreview key={index} texture={texture} index={index} />
              ))}
            </div>
          </details>
        </>
      )}
    </section>
  );
}

export function AssetInspectionView() {
  const requestedAsset = new URLSearchParams(window.location.search).get("asset");
  const assets = ASSETS.filter((asset) => !requestedAsset || requestedAsset === asset.id);
  return (
    <main
      style={{
        padding: 24,
        color: "#222",
        fontFamily: "Arial, sans-serif",
        background: "#f4f2ed",
        minHeight: "100vh",
      }}
    >
      <h1 style={{ fontSize: 32, margin: "0 0 8px" }}>Downloaded garment asset inspection</h1>
      <p>
        Development preview using Three.js GLTFLoader. Models are centered and uniformly framed for
        visual inspection; source geometry is unchanged.
      </p>
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 560px), 1fr))",
          gap: 18,
        }}
      >
        {assets.map((asset) => (
          <ModelPanel key={asset.id} asset={asset} />
        ))}
      </div>
    </main>
  );
}
