import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Canvas, FabricImage } from "fabric";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DESIGN_STORAGE_KEY } from "./designModel";
import { CustomisedEditor } from "./Editor";

vi.mock("./Garment3DViewer", () => ({
  Garment3DViewer: () => <div data-testid="mock-3d-garment" />,
}));

vi.mock("fabric", () => {
  class FakeObject {
    type: string;
    left = 0;
    top = 0;
    width = 100;
    height = 30;
    scaleX = 1;
    scaleY = 1;
    angle = 0;
    opacity = 1;
    visible = true;
    selectable = true;
    evented = true;
    text = "";
    fontSize = 30;
    fontFamily = "sans-serif";
    fontWeight: string | number = "normal";
    fill = "#171715";
    stroke = "#171715";
    strokeWidth = 1;
    originX = "left";
    originY = "top";
    designId?: string;
    designName?: string;
    designSrc?: string;
    constructor(type = "object", options: Partial<FakeObject> = {}) {
      this.type = type;
      Object.assign(this, options);
    }
    set(options: Partial<FakeObject>) {
      Object.assign(this, options);
    }
    setCoords() {}
    getBoundingRect() {
      return {
        left: this.left,
        top: this.top,
        width: this.getScaledWidth(),
        height: this.getScaledHeight(),
      };
    }
    getScaledWidth() {
      return this.width * this.scaleX;
    }
    getScaledHeight() {
      return this.height * this.scaleY;
    }
    rotate(angle: number) {
      this.angle = angle;
    }
    clone() {
      return Promise.resolve(new FakeObject(this.type, { ...this }));
    }
    toObject() {
      return { ...this };
    }
  }
  class FakeText extends FakeObject {
    constructor(text: string, options: Partial<FakeObject> = {}) {
      super("i-text", { ...options, text });
    }
  }
  class FakeImage extends FakeObject {
    source = "";
    constructor(options: Partial<FakeObject> = {}) {
      super("image", options);
    }
    getSrc() {
      return this.designSrc || this.source;
    }
  }
  class FakeCanvas {
    static latest: FakeCanvas;
    handlers = new Map<string, (event: { target?: FakeObject; e: MouseEvent }) => void>();
    objects: FakeObject[] = [];
    active: FakeObject | null = null;
    viewportTransform: [number, number, number, number, number, number] = [1, 0, 0, 1, 0, 0];
    selection = true;
    constructor(_element: HTMLCanvasElement) {
      FakeCanvas.latest = this;
    }
    on(name: string, handler: (event: { target?: FakeObject; e: MouseEvent }) => void) {
      this.handlers.set(name, handler);
    }
    clear() {
      this.objects = [];
      this.active = null;
    }
    add(object: FakeObject) {
      this.objects.push(object);
      this.handlers.get("object:added")?.({ target: object, e: new MouseEvent("click") });
    }
    setActiveObject(object: FakeObject) {
      this.active = object;
      this.handlers.get("selection:created")?.({ target: object, e: new MouseEvent("click") });
    }
    getActiveObject() {
      return this.active;
    }
    getActiveObjects() {
      return this.active ? [this.active] : [];
    }
    discardActiveObject() {
      this.active = null;
      this.handlers.get("selection:cleared")?.({ e: new MouseEvent("click") });
    }
    remove(object: FakeObject) {
      this.objects = this.objects.filter((item) => item !== object);
      this.handlers.get("object:removed")?.({ target: object, e: new MouseEvent("click") });
    }
    requestRenderAll() {}
    getObjects() {
      return this.objects;
    }
    setZoom(value: number) {
      this.viewportTransform = [value, 0, 0, value, 0, 0];
    }
    setViewportTransform(value: [number, number, number, number, number, number]) {
      this.viewportTransform = value;
    }
    setCursor(_cursor: string) {}
    bringObjectToFront(object: FakeObject) {
      this.objects = [...this.objects.filter((item) => item !== object), object];
    }
    sendObjectToBack(object: FakeObject) {
      this.objects = [object, ...this.objects.filter((item) => item !== object)];
    }
    dispose() {}
  }
  class FakeRect extends FakeObject {
    constructor(options: Partial<FakeObject> = {}) {
      super("rect", options);
    }
  }
  class FakeCircle extends FakeObject {
    constructor(options: Partial<FakeObject> = {}) {
      super("circle", options);
    }
  }
  class FakeTriangle extends FakeObject {
    constructor(options: Partial<FakeObject> = {}) {
      super("triangle", options);
    }
  }
  class FakeLine extends FakeObject {
    constructor(_points: number[], options: Partial<FakeObject> = {}) {
      super("line", options);
    }
  }
  return {
    Canvas: FakeCanvas,
    FabricImage: { fromURL: vi.fn(async (src: string) => new FakeImage({ designSrc: src })) },
    IText: FakeText,
    Rect: FakeRect,
    Circle: FakeCircle,
    Triangle: FakeTriangle,
    Line: FakeLine,
  };
});

type TestObject = {
  type: string;
  left: number;
  top: number;
  width: number;
  height: number;
  scaleX: number;
  scaleY: number;
  angle: number;
  text: string;
  designId?: string;
  designName?: string;
  designSrc?: string;
  getBoundingRect: () => { left: number; top: number; width: number; height: number };
  getScaledWidth: () => number;
  getScaledHeight: () => number;
};
type TestCanvas = {
  objects: TestObject[];
  handlers: Map<string, (event: { target?: TestObject; e: MouseEvent }) => void>;
};
const testCanvas = () => (Canvas as unknown as { latest: TestCanvas }).latest;

afterEach(() => {
  localStorage.clear();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

const waitForCanvas = () =>
  waitFor(() =>
    expect(document.querySelector(".custom-canvas")).toHaveAttribute("aria-busy", "false"),
  );

describe("customised design studio editor", () => {
  it("keeps independent physical artwork on each garment panel", async () => {
    render(<CustomisedEditor onExit={() => undefined} />);
    expect(screen.getByRole("button", { name: "3D Garment" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.getByRole("button", { name: "2D Pattern" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Split" })).not.toBeInTheDocument();
    expect(screen.getByTestId("mock-3d-garment")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "2D Pattern" }));
    expect(screen.queryByTestId("mock-3d-garment")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "3D Garment" }));
    expect(screen.getByTestId("mock-3d-garment")).toBeInTheDocument();
    await waitForCanvas();
    fireEvent.click(screen.getByRole("button", { name: /^Add text/ }));
    expect(testCanvas().objects).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    await waitForCanvas();
    expect(testCanvas().objects).toHaveLength(0);
    fireEvent.click(screen.getByRole("button", { name: /^Add text/ }));
    fireEvent.click(screen.getByRole("button", { name: "Front" }));
    await waitForCanvas();
    expect(testCanvas().objects).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    await waitForCanvas();
    expect(testCanvas().objects).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    const saved = JSON.parse(localStorage.getItem(DESIGN_STORAGE_KEY)!);
    expect(saved.schemaVersion).toBe(2);
    expect(saved.panels["front-body"].artwork).toHaveLength(1);
    expect(saved.panels["back-body"].artwork).toHaveLength(1);
    expect(saved.panels["front-body"].artwork[0].xMm).toEqual(expect.any(Number));
    expect(saved.panels["front-body"].dimensionsStatus).toBe("provisional");
  });

  it("imports images, saves them in the design model and reopens the saved project", async () => {
    vi.stubGlobal(
      "Image",
      class {
        naturalWidth = 120;
        naturalHeight = 80;
        src = "";
        decode() {
          return Promise.resolve();
        }
      },
    );
    render(<CustomisedEditor onExit={() => undefined} />);
    await waitForCanvas();
    const file = new File(["image data"], "artwork.png", { type: "image/png" });
    fireEvent.change(screen.getByLabelText("Upload artwork"), { target: { files: [file] } });
    await waitFor(() => expect(testCanvas().objects).toHaveLength(1));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    const saved = JSON.parse(localStorage.getItem(DESIGN_STORAGE_KEY)!);
    expect(saved.panels["front-body"].artwork[0]).toMatchObject({ kind: "image", name: "artwork" });
    expect(saved.panels["front-body"].artwork[0].src).toMatch(/^data:image\/png;base64,/);
    fireEvent.click(screen.getByRole("button", { name: "Open draft" }));
    await waitForCanvas();
    expect(testCanvas().objects).toHaveLength(1);
    expect(testCanvas().objects[0]?.designSrc).toMatch(/^data:image\/png;base64,/);
  });

  it("supports undo, redo, layer duplication and removal", async () => {
    render(<CustomisedEditor onExit={() => undefined} />);
    await waitForCanvas();
    fireEvent.click(screen.getByRole("button", { name: /^Add text/ }));
    expect(testCanvas().objects).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "Undo (Ctrl+Z)" }));
    await waitForCanvas();
    expect(testCanvas().objects).toHaveLength(0);
    fireEvent.click(screen.getByRole("button", { name: "Redo (Ctrl+Y)" }));
    await waitForCanvas();
    expect(testCanvas().objects).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "Text" }));
    fireEvent.click(screen.getByRole("button", { name: /Duplicate/ }));
    await waitFor(() => expect(testCanvas().objects).toHaveLength(2));
    fireEvent.click(screen.getByRole("button", { name: "Delete selected" }));
    expect(testCanvas().objects).toHaveLength(1);
  });

  it("changes zoom without changing artwork measurements", async () => {
    render(<CustomisedEditor onExit={() => undefined} />);
    await waitForCanvas();
    fireEvent.click(screen.getByRole("button", { name: "2D Pattern" }));
    fireEvent.click(screen.getByRole("button", { name: /^Add text/ }));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    const before = JSON.parse(localStorage.getItem(DESIGN_STORAGE_KEY)!);
    fireEvent.click(screen.getByRole("button", { name: "Zoom in" }));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    const after = JSON.parse(localStorage.getItem(DESIGN_STORAGE_KEY)!);
    expect(after.designSettings.zoom).toBeGreaterThan(before.designSettings.zoom);
    expect(after.panels["front-body"].artwork[0].widthMm).toBe(
      before.panels["front-body"].artwork[0].widthMm,
    );
  });
});
