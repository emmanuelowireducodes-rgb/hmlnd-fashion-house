import type { ArtworkElement, GarmentPanel } from "./designModel";

function paintArtwork(
  context: CanvasRenderingContext2D,
  element: ArtworkElement,
  panel: GarmentPanel,
  images: Map<string, HTMLImageElement>,
  textureSize: number,
) {
  if (!element.visible) return;
  if (element.kind === "image" && element.surfaceAnchor) return;
  const sx = textureSize / panel.dimensions.widthMm;
  const sy = textureSize / panel.dimensions.heightMm;
  const width = element.widthMm * sx;
  const height = element.heightMm * sy;
  const centerX = (element.xMm + element.widthMm / 2) * sx;
  const centerY = (element.yMm + element.heightMm / 2) * sy;

  context.save();
  context.globalAlpha = element.opacity;
  context.translate(centerX, centerY);
  context.rotate((element.rotationDeg * Math.PI) / 180);

  if (element.kind === "image") {
    const image = images.get(element.id);
    if (image?.complete && image.naturalWidth > 0) {
      if (element.crop) {
        context.drawImage(
          image,
          element.crop.xPx,
          element.crop.yPx,
          element.crop.widthPx,
          element.crop.heightPx,
          -width / 2,
          -height / 2,
          width,
          height,
        );
      } else context.drawImage(image, -width / 2, -height / 2, width, height);
    }
  } else if (element.kind === "text") {
    context.fillStyle = element.color;
    context.font = `${element.fontWeight} ${Math.max(1, element.fontSizeMm * sy)}px "${element.fontFamily}"`;
    context.textAlign = element.alignment;
    context.textBaseline = "middle";
    context.letterSpacing = `${element.letterSpacingMm * sx}px`;
    const x =
      element.alignment === "left" ? -width / 2 : element.alignment === "right" ? width / 2 : 0;
    context.fillText(element.text, x, 0, width);
  } else {
    context.beginPath();
    context.fillStyle = element.fill;
    context.strokeStyle = element.stroke;
    context.lineWidth = Math.max(0, element.strokeWidthMm * sx);
    if (element.shape === "rectangle") context.rect(-width / 2, -height / 2, width, height);
    else if (element.shape === "circle")
      context.ellipse(0, 0, width / 2, height / 2, 0, 0, Math.PI * 2);
    else if (element.shape === "triangle") {
      context.moveTo(0, -height / 2);
      context.lineTo(width / 2, height / 2);
      context.lineTo(-width / 2, height / 2);
      context.closePath();
    } else {
      context.moveTo(-width / 2, -height / 2);
      context.lineTo(width / 2, height / 2);
    }
    if (element.shape !== "line" && element.fill !== "transparent") context.fill();
    if (element.stroke !== "transparent" && context.lineWidth > 0) context.stroke();
  }
  context.restore();
}

/** Paints the saved model into a panel-sized texture. It is independent of Fabric and the R3F scene. */
export function paintPanelTexture(
  context: CanvasRenderingContext2D,
  panel: GarmentPanel,
  images: Map<string, HTMLImageElement>,
  textureSize = 768,
  includeFabric = true,
) {
  context.clearRect(0, 0, textureSize, textureSize);
  if (includeFabric) {
    context.fillStyle = panel.fabric.color || panel.backgroundColor;
    context.fillRect(0, 0, textureSize, textureSize);
  }
  [...panel.artwork]
    .sort((a, b) => a.zIndex - b.zIndex)
    .forEach((element) => paintArtwork(context, element, panel, images, textureSize));
}
