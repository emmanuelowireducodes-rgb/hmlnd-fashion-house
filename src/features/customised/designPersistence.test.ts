import { describe, expect, it } from "vitest";
import { createDraft, emptyViews, DRAFT_KEY, encodeDraft } from "./draft";
import { DESIGN_STORAGE_KEY } from "./designModel";
import { loadDesignProject, migrateLegacyDraft, saveDesignProject } from "./designPersistence";

function memoryStorage(initial: Record<string, string> = {}) {
  const values = new Map(Object.entries(initial));
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
    values,
  };
}

describe("design persistence", () => {
  it("round-trips a project using the versioned model storage key", () => {
    const storage = memoryStorage();
    const project = migrateLegacyDraft(createDraft("Hoodie", "black"), "2026-01-01T00:00:00.000Z");
    saveDesignProject(project, storage);
    const restored = loadDesignProject(storage);
    expect(storage.values.has(DESIGN_STORAGE_KEY)).toBe(true);
    expect(restored).toEqual(project);
  });

  it("migrates existing front artwork into physical panel coordinates and leaves the old draft intact", () => {
    const views = emptyViews();
    views.front = JSON.stringify({
      objects: [
        {
          type: "i-text",
          left: 300,
          top: 220,
          width: 100,
          height: 40,
          scaleX: 1,
          scaleY: 1,
          originX: "center",
          text: "HMLND",
          fontSize: 30,
          fill: "#171715",
        },
        {
          type: "image",
          left: 240,
          top: 190,
          width: 80,
          height: 40,
          scaleX: 1,
          scaleY: 1,
          src: "data:image/png;base64,AA==",
        },
      ],
    });
    const legacy = createDraft("T-shirt", "cream", views);
    const raw = encodeDraft(legacy);
    const storage = memoryStorage({ [DRAFT_KEY]: raw });
    const migrated = loadDesignProject(storage);
    expect(migrated?.panels["front-body"].artwork).toHaveLength(2);
    expect(migrated?.panels["front-body"].artwork[0]).toMatchObject({
      kind: "text",
      text: "HMLND",
    });
    expect(migrated?.panels["front-body"].artwork[1]).toMatchObject({
      kind: "image",
      src: "data:image/png;base64,AA==",
    });
    expect(migrated?.panels["front-body"].artwork[0]?.xMm).toBeGreaterThan(0);
    expect(storage.getItem(DRAFT_KEY)).toBe(raw);
  });

  it("skips a damaged old panel while restoring valid panels", () => {
    const views = emptyViews();
    views.front = "not json";
    views.back = JSON.stringify({
      objects: [{ type: "i-text", left: 300, top: 220, width: 100, height: 40, text: "Back" }],
    });
    const project = migrateLegacyDraft(createDraft("T-shirt", "cream", views));
    expect(project.panels["front-body"].artwork).toEqual([]);
    expect(project.panels["back-body"].artwork).toHaveLength(1);
  });
});
