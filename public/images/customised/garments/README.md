# Customised Studio editor garment assets

This directory is reserved for approved technical editor mockups. It intentionally contains no garment artwork yet. Existing editor illustrations remain active until the complete approved set is integrated.

## Required 36-file set

Use one transparent PNG for every garment, colour and view combination:

```text
garments/
  oversized-tee/{black,white,cream}/{front,back,left-sleeve,right-sleeve}.png
  crewneck-sweatshirt/{black,white,cream}/{front,back,left-sleeve,right-sleeve}.png
  pullover-hoodie/{black,white,cream}/{front,back,left-sleeve,right-sleeve}.png
```

The paths above resolve to 3 garment families × 3 colourways × 4 views = 36 individual files. Do not use contact sheets or composite multi-view images as editor assets.

## Image requirements

- PNG, 1200 × 1200 pixels, 8-bit RGBA (colour type 6).
- Include real transparent pixels around the garment silhouette; do not bake in a background, print-zone guide, artwork, or view label.
- Keep the garment centered and consistently framed across all 36 files. Maintain consistent garment scale, shoulder/hem alignment, proportions, lighting and view orientation.
- Colourways are `black`, `white` and `cream`. Use approved colour references when producing the files; do not infer colour from CSS swatches.
- Each sleeve view must show only the intended sleeve, consistently oriented and positioned within the same 1200 × 1200 canvas.

`node scripts/validate-customised-garments.mjs` checks the expected paths, dimensions, RGBA channel and presence of transparent pixels. It will report missing files until approved assets are supplied.
