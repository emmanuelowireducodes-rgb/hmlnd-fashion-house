import { describe, expect, it } from "vitest";
import { createDraft, decodeDraft, DRAFT_KEY, emptyViews, loadDraft, saveDraft } from "./draft";

function memoryStorage(): Storage { const values = new Map<string, string>(); return { getItem: (k) => values.get(k) ?? null, setItem: (k, v) => { values.set(k, v); }, removeItem: (k) => { values.delete(k); }, clear: () => values.clear(), key: (i) => [...values.keys()][i] ?? null, get length() { return values.size; } }; }
describe("customised drafts", () => {
  it("retains independent view designs across save and reopen", () => { const storage = memoryStorage(); const views = emptyViews(); views.front = JSON.stringify({ objects: ["front art"] }); views["left-sleeve"] = JSON.stringify({ objects: ["sleeve art"] }); saveDraft(createDraft("Hoodie", "black", views), storage); const loaded = loadDraft(storage); expect(loaded?.garment).toBe("Hoodie"); expect(loaded?.views.front).toContain("front art"); expect(loaded?.views["left-sleeve"]).toContain("sleeve art"); expect(loaded?.views.back).toBe(""); expect(storage.getItem(DRAFT_KEY)).toContain('"version":1'); });
  it("rejects unsupported draft versions and malformed JSON", () => { expect(decodeDraft("not json")).toBeNull(); expect(decodeDraft('{"version":2}')).toBeNull(); });
  it("rejects malformed canvas data before passing it to the editor", () => {
    const value = createDraft(); value.views.front = "{not canvas json";
    expect(decodeDraft(JSON.stringify(value))).toBeNull();
  });
});
