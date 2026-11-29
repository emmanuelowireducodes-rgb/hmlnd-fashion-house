import { fireEvent, render, screen } from "@testing-library/react";
import { createDesignProject } from "./designModel";
import { Garment3DScene } from "./Garment3DScene";
import type { CameraControlsHandle } from "./Garment3DScene";
import { beforeEach, describe, expect, it, vi } from "vitest";

const sceneHarness = vi.hoisted(() => ({
  cameraControlsType: null as unknown,
  canvasProps: null as Record<string, unknown> | null,
  setLookAt: vi.fn(async () => true),
  setClearColor: vi.fn(),
}));

vi.mock("@react-three/fiber", async () => {
  const React = await import("react");
  return {
    Canvas: (props: Record<string, unknown>) => {
      sceneHarness.canvasProps = props;
      const onCreated = props["onCreated"] as
        ((state: { gl: { setClearColor: typeof sceneHarness.setClearColor } }) => void) | undefined;
      onCreated?.({ gl: { setClearColor: sceneHarness.setClearColor } });
      const children = React.Children.toArray(props["children"] as React.ReactNode);
      const controls = children.find(
        (child) => React.isValidElement(child) && child.type === sceneHarness.cameraControlsType,
      );
      return React.createElement("div", { "data-testid": "mock-three-canvas" }, controls ?? null);
    },
  };
});

vi.mock("@react-three/drei", async () => {
  const React = await import("react");
  const CameraControls = React.forwardRef((_props, ref) => {
    React.useImperativeHandle(ref, () => ({ setLookAt: sceneHarness.setLookAt }));
    return null;
  });
  sceneHarness.cameraControlsType = CameraControls;
  return {
    CameraControls,
    ContactShadows: () => null,
    Html: ({ children }: { children: React.ReactNode }) => React.createElement("div", {}, children),
  };
});

describe("R3F garment scene integration", () => {
  beforeEach(() => {
    sceneHarness.canvasProps = null;
    sceneHarness.setLookAt.mockClear();
    sceneHarness.setClearColor.mockClear();
  });

  it("initializes the scene canvas and requests a lit shadowed render", () => {
    render(<Garment3DScene project={createDesignProject()} controlsRef={{ current: null }} />);
    expect(screen.getByTestId("mock-three-canvas")).toBeInTheDocument();
    expect(sceneHarness.canvasProps).toMatchObject({
      shadows: true,
      frameloop: "demand",
      dpr: [1, 1.25],
      camera: { position: [0, 0.12, 3.9], fov: 36 },
    });
    expect(sceneHarness.setClearColor).toHaveBeenCalledWith("#efeee9", 1);
  });

  it("moves smoothly to the requested front, back and side camera views", () => {
    const controlsRef = {
      current: null,
    } as unknown as React.RefObject<CameraControlsHandle | null>;
    render(<Garment3DScene project={createDesignProject()} controlsRef={controlsRef} />);
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(sceneHarness.setLookAt).toHaveBeenLastCalledWith(0, 0.12, -3.9, 0, 0.06, 0, true);
    fireEvent.click(screen.getByRole("button", { name: "Left" }));
    expect(sceneHarness.setLookAt).toHaveBeenLastCalledWith(-3.9, 0.12, 0, 0, 0.06, 0, true);
    fireEvent.click(screen.getByRole("button", { name: "Reset camera" }));
    expect(sceneHarness.setLookAt).toHaveBeenLastCalledWith(0, 0.12, 3.9, 0, 0.06, 0, true);
  });

  it("reports the non-T-shirt model limitation without substituting a false garment mesh", () => {
    const project = createDesignProject({ kind: "Hoodie" });
    render(<Garment3DScene project={project} controlsRef={{ current: null }} />);
    expect(screen.getByText("3D model in progress")).toBeInTheDocument();
    expect(screen.queryByTestId("mock-three-canvas")).not.toBeInTheDocument();
  });
});
