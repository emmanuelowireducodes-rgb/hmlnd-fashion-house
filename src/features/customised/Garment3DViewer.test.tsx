import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { createDesignProject } from "./designModel";
import { Garment3DViewer } from "./Garment3DViewer";

describe("client-only 3D viewer loader", () => {
  it("renders a safe server-side loading state without creating WebGL", () => {
    const html = renderToString(<Garment3DViewer project={createDesignProject()} />);
    expect(html).toContain("Preparing 3D garment");
    expect(html).not.toContain("<canvas");
  });
});
