export const DRAFT_KEY = "hmlnd.customised.draft.v1";
export const VIEWS = ["front", "back", "left-sleeve", "right-sleeve"] as const;
export type GarmentView = (typeof VIEWS)[number];
export type GarmentKind = "T-shirt" | "Sweatshirt" | "Hoodie";
export type GarmentColor = "black" | "white" | "cream";
export type ViewDesigns = Record<GarmentView, string>;
export type CustomisedDraft = { version: 1; garment: GarmentKind; color: GarmentColor; views: ViewDesigns; updatedAt: string };
export function emptyViews(): ViewDesigns { return { front: "", back: "", "left-sleeve": "", "right-sleeve": "" }; }
export function createDraft(garment: GarmentKind = "T-shirt", color: GarmentColor = "cream", views = emptyViews()): CustomisedDraft {
  return { version: 1, garment, color, views, updatedAt: new Date().toISOString() };
}
export function encodeDraft(draft: CustomisedDraft): string { return JSON.stringify({ ...draft, version: 1, updatedAt: new Date().toISOString() }); }
export function decodeDraft(raw: string): CustomisedDraft | null {
  try {
    const value = JSON.parse(raw) as Partial<CustomisedDraft>;
    if (value.version !== 1 || !value.views || !VIEWS.every((view) => typeof value.views?.[view] === "string" && isCanvasDesign(value.views[view]))) return null;
    if (!["T-shirt", "Sweatshirt", "Hoodie"].includes(value.garment ?? "") || !["black", "white", "cream"].includes(value.color ?? "")) return null;
    return value as CustomisedDraft;
  } catch { return null; }
}
function isCanvasDesign(raw: string): boolean {
  if (!raw) return true;
  try {
    const value: unknown = JSON.parse(raw);
    return typeof value === "object" && value !== null && "objects" in value && Array.isArray(value.objects);
  } catch { return false; }
}
export function saveDraft(draft: CustomisedDraft, storage: Pick<Storage, "setItem"> = localStorage): void { storage.setItem(DRAFT_KEY, encodeDraft(draft)); }
export function loadDraft(storage: Pick<Storage, "getItem"> = localStorage): CustomisedDraft | null {
  try { const raw = storage.getItem(DRAFT_KEY); return raw ? decodeDraft(raw) : null; } catch { return null; }
}
