import {
  BufferAttribute,
  BufferGeometry,
  CatmullRomCurve3,
  ExtrudeGeometry,
  Float32BufferAttribute,
  MathUtils,
  Shape,
  ShapeGeometry,
  TubeGeometry,
  Vector3,
} from "three";
import {
  PROVISIONAL_PANEL_DIMENSIONS,
  type PanelFabricSettings,
  type PhysicalSize,
  type GarmentPanelId,
} from "./designModel";

export type GarmentSurfaceId =
  | "torso-front"
  | "torso-back"
  | "sleeve-left"
  | "sleeve-right"
  | "collar"
  | "neck-label"
  | "pocket-front"
  | "hood-back";

/** Stable model panels are deliberately decoupled from the provisional mesh names. */
export const PANEL_SURFACE_MAPPING: Record<GarmentPanelId, GarmentSurfaceId> = {
  "front-body": "torso-front",
  "back-body": "torso-back",
  "left-sleeve": "sleeve-left",
  "right-sleeve": "sleeve-right",
  collar: "collar",
  "neck-label": "neck-label",
  pocket: "pocket-front",
  hood: "hood-back",
};

export const ILLUSTRATIVE_TSHIRT_DIMENSIONS = {
  width: 2.9,
  height: 2.55,
  depth: 0.2,
  label: "Illustrative proportions only",
} as const;

export const CAMERA_VIEW_POSITIONS = {
  front: [0, 0.12, 3.9],
  back: [0, 0.12, -3.9],
  left: [-3.9, 0.12, 0],
  right: [3.9, 0.12, 0],
} as const;

const bodyShape = (back = false) => {
  const shape = new Shape();
  shape.moveTo(-0.82, -1.08);
  shape.quadraticCurveTo(0, -1.12, 0.82, -1.08);
  shape.bezierCurveTo(0.79, -0.78, 0.745, -0.22, 0.77, 0.35);
  shape.quadraticCurveTo(0.79, 0.63, 0.68, 0.7);
  shape.quadraticCurveTo(0.56, 0.72, 0.46, 0.71);
  shape.quadraticCurveTo(0.36, 0.72, 0.3, 0.88);
  shape.quadraticCurveTo(0, back ? 0.93 : 0.66, -0.3, 0.88);
  shape.quadraticCurveTo(-0.36, 0.72, -0.46, 0.71);
  shape.quadraticCurveTo(-0.56, 0.72, -0.68, 0.7);
  shape.quadraticCurveTo(-0.79, 0.63, -0.77, 0.35);
  shape.bezierCurveTo(-0.745, -0.22, -0.79, -0.78, -0.82, -1.08);
  shape.closePath();
  return shape;
};

function sleeveShape(side: "left" | "right") {
  const sign = side === "left" ? -1 : 1;
  const shape = new Shape();
  shape.moveTo(sign * 0.61, 0.75);
  shape.bezierCurveTo(sign * 0.85, 0.84, sign * 1.13, 0.82, sign * 1.27, 0.63);
  shape.bezierCurveTo(sign * 1.4, 0.47, sign * 1.46, 0.25, sign * 1.43, 0.09);
  shape.quadraticCurveTo(sign * 1.15, 0.025, sign * 0.93, 0.1);
  shape.bezierCurveTo(sign * 0.83, 0.35, sign * 0.72, 0.52, sign * 0.54, 0.57);
  shape.closePath();
  return shape;
}

function collarShape() {
  const shape = new Shape();
  shape.moveTo(-0.34, 0.81);
  shape.quadraticCurveTo(-0.4, 1.035, 0, 1.055);
  shape.quadraticCurveTo(0.4, 1.035, 0.34, 0.81);
  shape.lineTo(0.27, 0.755);
  shape.quadraticCurveTo(0, 0.665, -0.27, 0.755);
  shape.closePath();
  return shape;
}

function roundedRectShape(centerX: number, centerY: number, width: number, height: number) {
  const radius = Math.min(width, height) * 0.08;
  const left = centerX - width / 2;
  const right = centerX + width / 2;
  const bottom = centerY - height / 2;
  const top = centerY + height / 2;
  const shape = new Shape();
  shape.moveTo(left + radius, bottom);
  shape.lineTo(right - radius, bottom);
  shape.quadraticCurveTo(right, bottom, right, bottom + radius);
  shape.lineTo(right, top - radius);
  shape.quadraticCurveTo(right, top, right - radius, top);
  shape.lineTo(left + radius, top);
  shape.quadraticCurveTo(left, top, left, top - radius);
  shape.lineTo(left, bottom + radius);
  shape.quadraticCurveTo(left, bottom, left + radius, bottom);
  shape.closePath();
  return shape;
}

function panelShape(panelId: GarmentPanelId): Shape {
  switch (panelId) {
    case "front-body":
      return bodyShape(false);
    case "back-body":
      return bodyShape(true);
    case "left-sleeve":
      return sleeveShape("left");
    case "right-sleeve":
      return sleeveShape("right");
    case "collar":
      return collarShape();
    case "neck-label":
      return roundedRectShape(0, 0.7, 0.31, 0.17);
    case "pocket":
      return roundedRectShape(0.39, 0.2, 0.37, 0.42);
    case "hood": {
      const hood = new Shape();
      hood.moveTo(-0.47, 0.5);
      hood.quadraticCurveTo(-0.56, 1.45, 0, 1.54);
      hood.quadraticCurveTo(0.56, 1.45, 0.47, 0.5);
      hood.quadraticCurveTo(0, 0.7, -0.47, 0.5);
      hood.closePath();
      return hood;
    }
  }
}

/** The panel UVs use bottom-left origin; artwork model coordinates use top-left origin. */
export function physicalPositionToUv(xMm: number, yMm: number, widthMm: number, heightMm: number) {
  return { u: xMm / widthMm, v: 1 - yMm / heightMm };
}

function panelScaleX(panelId: GarmentPanelId, dimensions: PhysicalSize) {
  // The rib collar is modeled as a curved band around the neck. Stretching its
  // screen-space shape to the flat pattern strip's aspect ratio makes it look huge.
  if (panelId === "collar") return 1;
  const boundsGeometry = new ShapeGeometry(panelShape(panelId), 24);
  boundsGeometry.computeBoundingBox();
  const bounds = boundsGeometry.boundingBox;
  const currentRatio = bounds
    ? (bounds.max.x - bounds.min.x) / Math.max(bounds.max.y - bounds.min.y, 0.0001)
    : dimensions.widthMm / dimensions.heightMm;
  boundsGeometry.dispose();
  return dimensions.widthMm / dimensions.heightMm / currentRatio;
}

function panelSurfaceBounds(panelId: GarmentPanelId, dimensions: PhysicalSize) {
  const geometry = new ShapeGeometry(panelShape(panelId), 32);
  geometry.scale(panelScaleX(panelId, dimensions), 1, 1);
  geometry.computeBoundingBox();
  const bounds = geometry.boundingBox;
  geometry.dispose();
  return bounds
    ? {
        minX: bounds.min.x,
        maxX: bounds.max.x,
        minY: bounds.min.y,
        maxY: bounds.max.y,
      }
    : { minX: -1, maxX: 1, minY: -1, maxY: 1 };
}

type SurfaceFace = "front" | "back";

function faceSign(face: SurfaceFace) {
  return face === "front" ? 1 : -1;
}

function naturalSurfaceDepth(
  panelId: GarmentPanelId,
  x: number,
  y: number,
  bounds: { minX: number; maxX: number; minY: number; maxY: number },
  face: SurfaceFace,
  wrinkleStrength: number,
) {
  const halfWidth = Math.max((bounds.maxX - bounds.minX) / 2, 0.001);
  const height = Math.max(bounds.maxY - bounds.minY, 0.001);
  const centerX = (bounds.minX + bounds.maxX) / 2;
  const u = MathUtils.clamp((x - centerX) / halfWidth, -1, 1);
  const v = MathUtils.clamp((y - bounds.minY) / height, 0, 1);
  const radial = Math.sqrt(Math.max(0, 1 - u * u));
  const isBody = panelId === "front-body" || panelId === "back-body";
  const isSleeve = panelId === "left-sleeve" || panelId === "right-sleeve";
  let depth = isBody ? 0.205 + 0.055 * radial : isSleeve ? 0.055 + 0.09 * radial : 0.035 * radial;
  if (panelId === "collar") depth += 0.025;
  if (panelId === "pocket") depth += 0.25;

  // Fine, low-amplitude waves avoid a waxy flat sheet without simulating cloth.
  const foldEnvelope = Math.exp(-Math.pow((v - (isSleeve ? 0.72 : 0.64)) / 0.27, 2));
  const foldWave = Math.sin(v * 8.5 + u * 2.3) * 0.45 + Math.sin(v * 5.2 - u * 3.7) * 0.25;
  const gravityFolds = [-0.72, -0.37, 0.12, 0.48, 0.76].reduce((sum, ridge, index) => {
    const channel = Math.exp(-Math.pow((u - ridge) / 0.07, 2));
    return sum + channel * Math.sin(v * 7 + index * 1.7) * 0.35;
  }, 0);
  const folds =
    (foldWave * foldEnvelope * 0.012 + gravityFolds * foldEnvelope * 0.01) *
    MathUtils.clamp(wrinkleStrength, 0, 1);
  return faceSign(face) * (depth + folds);
}

function sleevePath(panelId: GarmentPanelId, dimensions: PhysicalSize) {
  const sign = panelId === "left-sleeve" ? -1 : 1;
  const scaleX = panelScaleX(panelId, dimensions);
  const path = new CatmullRomCurve3(
    [
      new Vector3(sign * 0.44 * scaleX, 0.7, 0),
      new Vector3(sign * 0.68 * scaleX, 0.57, 0),
      new Vector3(sign * 0.96 * scaleX, 0.32, 0),
      new Vector3(sign * 1.18 * scaleX, 0.1, 0),
    ],
    false,
    "centripetal",
  );
  return { path, sign, scaleX };
}

function sleeveRadii(t: number) {
  const fullness = Math.sin(Math.PI * t);
  return { across: 0.25 + fullness * 0.09, depth: 0.17 + fullness * 0.04 };
}

/** A half-tube skin for the front or back of the sleeve; the cuff remains open. */
export function createSleeveArtworkGeometry(
  panelId: "left-sleeve" | "right-sleeve",
  dimensions: PhysicalSize = PROVISIONAL_PANEL_DIMENSIONS[panelId],
  face: SurfaceFace = "front",
  wrinkleStrength = 0.35,
): BufferGeometry {
  const { path } = sleevePath(panelId, dimensions);
  const panelBounds = panelSurfaceBounds(panelId, dimensions);
  const stations = 56;
  const around = 36;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const sideSign = faceSign(face);
  for (let station = 0; station <= stations; station++) {
    const s = station / stations;
    const center = path.getPoint(s);
    const tangent = path.getTangent(s).normalize();
    const acrossX = -tangent.y;
    const acrossY = tangent.x;
    const radii = sleeveRadii(s);
    for (let ring = 0; ring <= around; ring++) {
      const angle = -Math.PI / 2 + (ring / around) * Math.PI;
      const across = Math.sin(angle) * radii.across;
      const x = center.x + acrossX * across;
      const y = center.y + acrossY * across;
      const fold =
        Math.cos(angle) *
        Math.sin(s * 8 + angle * 1.6) *
        Math.exp(-Math.pow((s - 0.68) / 0.24, 2)) *
        0.006 *
        wrinkleStrength;
      const z = sideSign * (Math.cos(angle) * radii.depth + fold);
      positions.push(x, y, z);
      uvs.push(
        MathUtils.clamp((x - panelBounds.minX) / (panelBounds.maxX - panelBounds.minX), 0, 1),
        MathUtils.clamp((y - panelBounds.minY) / (panelBounds.maxY - panelBounds.minY), 0, 1),
      );
    }
  }
  const row = around + 1;
  for (let station = 0; station < stations; station++) {
    for (let ring = 0; ring < around; ring++) {
      const a = station * row + ring;
      const b = (station + 1) * row + ring;
      const c = b + 1;
      const d = a + 1;
      if (face === "front") indices.push(a, b, d, b, c, d);
      else indices.push(a, d, b, b, d, c);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

/** Raised rib-knit neckband follows the actual elliptical neckline in 3D. */
export function createCollarArtworkGeometry(wrinkleStrength = 0.35): BufferGeometry {
  const path: Array<{ x: number; y: number; z: number; u: number }> = [];
  const frontDepth = (x: number) => 0.19 + 0.06 * Math.sqrt(Math.max(0, 1 - Math.pow(x / 0.75, 2)));
  for (let step = 0; step <= 32; step++) {
    const t = step / 32;
    const x = -0.31 + t * 0.62;
    const side = Math.abs(x / 0.31);
    path.push({ x, y: 0.67 + 0.21 * Math.pow(side, 1.5), z: frontDepth(x), u: t * 0.5 });
  }
  for (let step = 1; step <= 8; step++) {
    const t = step / 8;
    path.push({ x: 0.31, y: 0.88, z: frontDepth(0.31) * (1 - 2 * t), u: 0.5 + t * 0.05 });
  }
  for (let step = 1; step <= 32; step++) {
    const t = step / 32;
    const x = 0.31 - t * 0.62;
    const side = Math.abs(x / 0.31);
    path.push({
      x,
      y: 0.88 + 0.09 * (1 - side),
      z: -frontDepth(x),
      u: 0.55 + t * 0.4,
    });
  }
  for (let step = 1; step <= 8; step++) {
    const t = step / 8;
    path.push({ x: -0.31, y: 0.88, z: -frontDepth(0.31) * (1 - t * 2), u: 0.95 + t * 0.05 });
  }
  const around = path.length - 1;
  const heightSegments = 10;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  for (let ring = 0; ring <= around; ring++) {
    const point = path[ring]!;
    for (let level = 0; level <= heightSegments; level++) {
      const t = level / heightSegments;
      const radialScale = 1 + t * 0.05;
      const fold = Math.sin(ring * 0.13) * Math.sin(t * Math.PI) * 0.0008 * wrinkleStrength;
      positions.push(point.x * radialScale, point.y + t * 0.065 + fold, point.z * radialScale);
      uvs.push(point.u, t);
    }
  }
  const row = heightSegments + 1;
  for (let ring = 0; ring < around; ring++) {
    for (let level = 0; level < heightSegments; level++) {
      const a = ring * row + level;
      const b = (ring + 1) * row + level;
      const c = b + 1;
      const d = a + 1;
      indices.push(a, b, d, b, c, d);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function subdivideShape(geometry: ShapeGeometry, levels = 3): BufferGeometry {
  const source = geometry.toNonIndexed();
  const sourcePositions = source.getAttribute("position");
  const sourceUvs = source.getAttribute("uv");
  type Vertex = [number, number, number, number, number];
  let triangles: Array<[Vertex, Vertex, Vertex]> = [];
  for (let index = 0; index < sourcePositions.count; index += 3) {
    const read = (vertexIndex: number): Vertex => [
      sourcePositions.getX(vertexIndex),
      sourcePositions.getY(vertexIndex),
      sourcePositions.getZ(vertexIndex),
      sourceUvs.getX(vertexIndex),
      sourceUvs.getY(vertexIndex),
    ];
    triangles.push([read(index), read(index + 1), read(index + 2)]);
  }
  source.dispose();

  const midpoint = (a: Vertex, b: Vertex): Vertex => [
    (a[0] + b[0]) / 2,
    (a[1] + b[1]) / 2,
    (a[2] + b[2]) / 2,
    (a[3] + b[3]) / 2,
    (a[4] + b[4]) / 2,
  ];
  for (let level = 0; level < levels; level++) {
    const refined: typeof triangles = [];
    for (const [a, b, c] of triangles) {
      const ab = midpoint(a, b);
      const bc = midpoint(b, c);
      const ca = midpoint(c, a);
      refined.push([a, ab, ca], [ab, b, bc], [ca, bc, c], [ab, bc, ca]);
    }
    triangles = refined;
  }

  const positions: number[] = [];
  const uvs: number[] = [];
  for (const triangle of triangles) {
    for (const vertex of triangle) {
      positions.push(vertex[0], vertex[1], vertex[2]);
      uvs.push(vertex[3], vertex[4]);
    }
  }
  const result = new BufferGeometry();
  result.setAttribute("position", new Float32BufferAttribute(positions, 3));
  result.setAttribute("uv", new Float32BufferAttribute(uvs, 2));
  return result;
}

function indexSmoothSurface(geometry: BufferGeometry): BufferGeometry {
  const positions = geometry.getAttribute("position");
  const uvs = geometry.getAttribute("uv");
  const uniquePositions: number[] = [];
  const uniqueUvs: number[] = [];
  const indices: number[] = [];
  const vertices = new Map<string, number>();
  for (let index = 0; index < positions.count; index++) {
    const x = positions.getX(index);
    const y = positions.getY(index);
    const z = positions.getZ(index);
    const u = uvs.getX(index);
    const v = uvs.getY(index);
    const key = [x, y, z, u, v].map((value) => Math.round(value * 100_000)).join(":");
    let vertex = vertices.get(key);
    if (vertex === undefined) {
      vertex = uniquePositions.length / 3;
      vertices.set(key, vertex);
      uniquePositions.push(x, y, z);
      uniqueUvs.push(u, v);
    }
    indices.push(vertex);
  }
  const indexed = new BufferGeometry();
  indexed.setAttribute("position", new Float32BufferAttribute(uniquePositions, 3));
  indexed.setAttribute("uv", new Float32BufferAttribute(uniqueUvs, 2));
  indexed.setIndex(indices);
  return indexed;
}

export function createPanelArtworkGeometry(
  panelId: GarmentPanelId,
  dimensions: PhysicalSize = PROVISIONAL_PANEL_DIMENSIONS[panelId],
  face: SurfaceFace = "front",
  wrinkleStrength = 0.35,
): BufferGeometry {
  const geometry = new ShapeGeometry(panelShape(panelId), 24);
  geometry.scale(panelScaleX(panelId, dimensions), 1, 1);
  geometry.computeBoundingBox();
  const bounds = geometry.boundingBox;
  if (!bounds) return geometry;
  const sizeX = Math.max(bounds.max.x - bounds.min.x, 0.0001);
  const sizeY = Math.max(bounds.max.y - bounds.min.y, 0.0001);
  const uvs: number[] = [];
  const positions = geometry.getAttribute("position");
  for (let index = 0; index < positions.count; index++) {
    const x = positions.getX(index);
    const y = positions.getY(index);
    uvs.push((x - bounds.min.x) / sizeX, (y - bounds.min.y) / sizeY);
  }
  geometry.setAttribute("uv", new BufferAttribute(new Float32Array(uvs), 2));
  const surface = subdivideShape(geometry, 3);
  geometry.dispose();
  const surfacePositions = surface.getAttribute("position");
  for (let index = 0; index < surfacePositions.count; index++) {
    const x = surfacePositions.getX(index);
    const y = surfacePositions.getY(index);
    surfacePositions.setZ(
      index,
      naturalSurfaceDepth(
        panelId,
        x,
        y,
        { minX: bounds.min.x, maxX: bounds.max.x, minY: bounds.min.y, maxY: bounds.max.y },
        face,
        wrinkleStrength,
      ),
    );
  }
  surfacePositions.needsUpdate = true;
  const smoothSurface = indexSmoothSurface(surface);
  surface.dispose();
  smoothSurface.computeVertexNormals();
  return smoothSurface;
}

function makeTube(points: Vector3[], radius: number, closed = false): TubeGeometry | null {
  if (points.length < 2) return null;
  const first = points[0];
  const last = points.at(-1);
  if (closed && first && last && first.distanceToSquared(last) < 0.000001) points.pop();
  const curve = new CatmullRomCurve3(points, closed, "centripetal");
  return new TubeGeometry(curve, Math.max(24, points.length * 2), radius, 5, closed);
}

/** Curved top-stitch and rib details sit just above the mapped panel faces. */
export function createTshirtDetailGeometries(wrinkleStrength = 0.35): TubeGeometry[] {
  const details: TubeGeometry[] = [];
  const frontBody = PROVISIONAL_PANEL_DIMENSIONS["front-body"];
  const sleeveDims = PROVISIONAL_PANEL_DIMENSIONS["right-sleeve"];
  const addStitch = (
    panelId: GarmentPanelId,
    dimensions: PhysicalSize,
    xy: Array<[number, number]>,
    face: SurfaceFace,
    radius = 0.003,
    closed = false,
  ) => {
    const scaleX = panelScaleX(panelId, dimensions);
    const bounds = panelSurfaceBounds(panelId, dimensions);
    const curve = new CatmullRomCurve3(
      xy.map(([x, y]) => new Vector3(x * scaleX, y, 0)),
      closed,
      "centripetal",
    );
    const points = curve
      .getPoints(Math.max(24, xy.length * 8))
      .map(
        (point) =>
          new Vector3(
            point.x,
            point.y,
            naturalSurfaceDepth(panelId, point.x, point.y, bounds, face, wrinkleStrength) +
              faceSign(face) * 0.006,
          ),
      );
    const geometry = makeTube(points, radius, closed);
    if (geometry) details.push(geometry);
  };

  // Raised double-needle seams follow a dropped shoulder and curved armhole.
  for (const face of ["front", "back"] as const) {
    for (const sign of [-1, 1]) {
      addStitch(
        "front-body",
        frontBody,
        [
          [sign * 0.34, 0.86],
          [sign * 0.51, 0.82],
          [sign * 0.7, 0.72],
        ],
        face,
      );
      addStitch(
        "front-body",
        frontBody,
        [
          [sign * 0.7, 0.72],
          [sign * 0.75, 0.65],
          [sign * 0.79, 0.53],
          [sign * 0.79, 0.45],
        ],
        face,
        0.0026,
      );
      addStitch(
        "front-body",
        frontBody,
        [
          [sign * 0.79, 0.42],
          [sign * 0.79, -0.28],
          [sign * 0.79, -0.97],
        ],
        face,
        0.0024,
      );
    }
    const hem = Array.from({ length: 35 }, (_, index): [number, number] => {
      const x = -0.77 + (index / 34) * 1.54;
      return [x, -1.025 + 0.03 * Math.pow(x / 0.82, 2)];
    });
    addStitch("front-body", frontBody, hem, face, 0.0032);
    addStitch(
      "front-body",
      frontBody,
      hem.map(([x, y]) => [x, y + 0.025]),
      face,
      0.0018,
    );
  }

  for (const panelId of ["left-sleeve", "right-sleeve"] as const) {
    const { path } = sleevePath(panelId, PROVISIONAL_PANEL_DIMENSIONS[panelId]);
    for (const station of [0.92, 0.965]) {
      const center = path.getPoint(station);
      const tangent = path.getTangent(station).normalize();
      const acrossX = -tangent.y;
      const acrossY = tangent.x;
      const radii = sleeveRadii(station);
      const points = Array.from({ length: 40 }, (_, index) => {
        const angle = (index / 40) * Math.PI * 2;
        return new Vector3(
          center.x + acrossX * radii.across * Math.sin(angle),
          center.y + acrossY * radii.across * Math.sin(angle),
          radii.depth * Math.cos(angle),
        );
      });
      const seam = makeTube(points, 0.0025, true);
      if (seam) details.push(seam);
    }
  }

  for (let rib = 0; rib < 20; rib++) {
    const angle = (rib / 20) * Math.PI * 2;
    const sin = Math.sin(angle);
    const cos = Math.cos(angle);
    const front = cos >= 0;
    const baseY = front
      ? 0.68 + 0.2 * Math.pow(Math.abs(sin), 1.55)
      : 0.9 + 0.035 * Math.pow(Math.abs(sin), 1.4);
    const points = Array.from({ length: 8 }, (_, index) => {
      const t = index / 7;
      return new Vector3(
        sin * (0.31 + t * 0.035),
        baseY + t * 0.065,
        cos * (0.19 + t * 0.035) + faceSign(front ? "front" : "back") * 0.003,
      );
    });
    const ribGeometry = makeTube(points, 0.0018);
    if (ribGeometry) details.push(ribGeometry);
  }

  return details;
}

/** Narrow perimeter faces join the mapped front and back pattern surfaces. */
export function createPanelEdgeGeometry(
  panelId: GarmentPanelId,
  dimensions: PhysicalSize = PROVISIONAL_PANEL_DIMENSIONS[panelId],
  wrinkleStrength = 0.35,
): BufferGeometry {
  const shapeGeometry = new ShapeGeometry(panelShape(panelId), 32);
  shapeGeometry.scale(panelScaleX(panelId, dimensions), 1, 1);
  shapeGeometry.computeBoundingBox();
  const bounds = shapeGeometry.boundingBox!;
  shapeGeometry.dispose();
  const shape = panelShape(panelId);
  const scaleX = panelScaleX(panelId, dimensions);
  const outline = shape.getPoints(64).slice(0, -1);
  const positions: number[] = [];
  const indices: number[] = [];
  const minMax = { minX: bounds.min.x, maxX: bounds.max.x, minY: bounds.min.y, maxY: bounds.max.y };
  for (let index = 0; index < outline.length; index++) {
    const current = outline[index]!;
    const x1 = current.x * scaleX;
    const y1 = current.y;
    const front1 = naturalSurfaceDepth(panelId, x1, y1, minMax, "front", wrinkleStrength);
    const back1 = naturalSurfaceDepth(panelId, x1, y1, minMax, "back", wrinkleStrength);
    positions.push(x1, y1, front1, x1, y1, back1);
    const next = (index + 1) % outline.length;
    const front = index * 2;
    const back = front + 1;
    const nextFront = next * 2;
    const nextBack = nextFront + 1;
    indices.push(front, nextFront, back, nextFront, nextBack, back);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

export function createPanelShellGeometry(
  panelId: GarmentPanelId,
  dimensions: PhysicalSize = PROVISIONAL_PANEL_DIMENSIONS[panelId],
): ExtrudeGeometry {
  const geometry = new ExtrudeGeometry(panelShape(panelId), {
    depth: 0.09,
    bevelEnabled: true,
    bevelSegments: 3,
    bevelSize: 0.018,
    bevelThickness: 0.018,
    curveSegments: 20,
  });
  geometry.scale(panelScaleX(panelId, dimensions), 1, 1);
  geometry.translate(0, 0, -0.045);
  geometry.computeVertexNormals();
  return geometry;
}

export interface FabricMaterialConfig {
  color: string;
  roughness: number;
  metalness: number;
  bumpScale: number;
  knitFrequency: number;
}

export function createFabricMaterialConfig(fabric: PanelFabricSettings): FabricMaterialConfig {
  const materialResponse: Record<
    PanelFabricSettings["material"],
    { roughness: number; metalness: number; knit: number }
  > = {
    cotton: { roughness: 0.9, metalness: 0, knit: 1 },
    "cotton-blend": { roughness: 0.76, metalness: 0.015, knit: 1.25 },
    polyester: { roughness: 0.48, metalness: 0.08, knit: 1.7 },
    "rib-knit": { roughness: 0.84, metalness: 0, knit: 3.2 },
    fleece: { roughness: 0.94, metalness: 0, knit: 0.65 },
    mesh: { roughness: 0.7, metalness: 0.025, knit: 2.4 },
    piqué: { roughness: 0.82, metalness: 0, knit: 2.2 },
  };
  const response = materialResponse[fabric.material];
  return {
    color: fabric.color,
    roughness: clamp(fabric.roughness * 0.55 + response.roughness * 0.45, 0.18, 1),
    metalness: response.metalness,
    bumpScale: clamp(fabric.texture * 0.045 + fabric.wrinkles * 0.028, 0, 0.08),
    knitFrequency: response.knit * fabric.knitScale,
  };
}

export function createFabricBumpPixels(fabric: PanelFabricSettings, resolution = 96): Uint8Array {
  const config = createFabricMaterialConfig(fabric);
  const pixels = new Uint8Array(resolution * resolution * 4);
  const hash = (x: number, y: number) => {
    let value = (Math.imul(x + 1, 374761393) + Math.imul(y + 1, 668265263)) | 0;
    value = Math.imul(value ^ (value >>> 13), 1274126177);
    return ((value ^ (value >>> 16)) >>> 0) / 0xffffffff;
  };
  const gridSize = Math.max(8, Math.round(16 * config.knitFrequency));
  const smoothNoise = (x: number, y: number) => {
    const gx = (x / resolution) * gridSize;
    const gy = (y / resolution) * gridSize;
    const x0 = Math.floor(gx);
    const y0 = Math.floor(gy);
    const tx0 = gx - x0;
    const ty0 = gy - y0;
    const tx = tx0 * tx0 * (3 - 2 * tx0);
    const ty = ty0 * ty0 * (3 - 2 * ty0);
    const at = (dx: number, dy: number) => hash((x0 + dx) % gridSize, (y0 + dy) % gridSize);
    const top = at(0, 0) * (1 - tx) + at(1, 0) * tx;
    const bottom = at(0, 1) * (1 - tx) + at(1, 1) * tx;
    return top * (1 - ty) + bottom * ty;
  };
  for (let y = 0; y < resolution; y++) {
    for (let x = 0; x < resolution; x++) {
      const i = (y * resolution + x) * 4;
      const grain = (smoothNoise(x, y) - 0.5) * 12 + (hash(x, y) - 0.5) * 3;
      const value = Math.round(clamp(128 + grain * fabric.texture, 0, 255));
      pixels[i] = value;
      pixels[i + 1] = value;
      pixels[i + 2] = value;
      pixels[i + 3] = 255;
    }
  }
  return pixels;
}

export function disposeGarmentResources(resources: {
  geometries?: Array<{ dispose: () => void }>;
  materials?: Array<{ dispose: () => void }>;
  textures?: Array<{ dispose: () => void }>;
}) {
  for (const geometry of new Set(resources.geometries ?? [])) geometry.dispose();
  for (const material of new Set(resources.materials ?? [])) material.dispose();
  for (const texture of new Set(resources.textures ?? [])) texture.dispose();
}

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}
