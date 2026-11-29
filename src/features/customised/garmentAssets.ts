import type { GarmentColor, GarmentKind, GarmentView } from "./draft";

export type GarmentMockupAsset = {
  src: string;
  format: "png";
  width: 1200;
  height: 1200;
  transparent: true;
};

export type GarmentAssetRegistry = Partial<
  Record<GarmentKind, Partial<Record<GarmentColor, Partial<Record<GarmentView, GarmentMockupAsset>>>>>
>;

/** Approved technical mockups will be registered here when the asset set is ready. */
export const GARMENT_ASSETS: GarmentAssetRegistry = {};

export function getGarmentMockup(
  garment: GarmentKind,
  color: GarmentColor,
  view: GarmentView,
): GarmentMockupAsset | undefined {
  return GARMENT_ASSETS[garment]?.[color]?.[view];
}
