/**
 * The geometry of the photo review stage, shared by the DOM preview (a CSS
 * transform on the `<img>`) and the JPEG handed to the recognizer (the same
 * chain applied to a canvas context). Keeping one definition means what the
 * user frames on screen is exactly what gets scanned.
 *
 * Coordinates: the stage is a `stage`-pixel square; the image is drawn with its
 * top-left at the origin and the chain below maps image pixels onto the stage.
 * Positive rotation is clockwise in both CSS and canvas2d (y grows downwards).
 */

/** Quarter turns of the preview rotation: 0, 1, 2 or 3 (90 degrees each). */
export type QuarterTurn = 0 | 1 | 2 | 3;

/** How the photo sits on the stage: a zoom multiplier over the fitted size, a
 *  pan offset in CSS pixels, and the rotation in quarter turns. */
export interface ImageView {
  zoom: number;
  offsetX: number;
  offsetY: number;
  turn: QuarterTurn;
}

/** Zoom bounds: 1 shows the whole (rotated) photo fitted to the stage. */
export const MIN_ZOOM = 1;
export const MAX_ZOOM = 8;

/** The image's bounding box once `turn` quarter turns are applied. */
export function rotatedSize(
  width: number,
  height: number,
  turn: QuarterTurn,
): { width: number; height: number } {
  return turn % 2 === 1 ? { width: height, height: width } : { width, height };
}

/** Scale at which the rotated image fits inside the `stage` square (zoom = 1). */
export function fitScale(
  width: number,
  height: number,
  turn: QuarterTurn,
  stage: number,
): number {
  const box = rotatedSize(width, height, turn);
  return stage / Math.max(box.width, box.height);
}

/** The composed view transform: stage-space centre of the image, rotation, and
 *  the scale applied on top of the fitted size. */
export interface ViewTransform {
  /** scale over the fitted size, times the user's zoom */
  k: number;
  radians: number;
  tx: number;
  ty: number;
  /** half the natural image size, so the chain can centre the image */
  hw: number;
  hh: number;
}

export function viewTransform(
  image: { width: number; height: number },
  view: ImageView,
  stage: number,
): ViewTransform {
  return {
    k: fitScale(image.width, image.height, view.turn, stage) * view.zoom,
    radians: (view.turn * Math.PI) / 2,
    tx: stage / 2 + view.offsetX,
    ty: stage / 2 + view.offsetY,
    hw: image.width / 2,
    hh: image.height / 2,
  };
}

/** The same chain as a CSS `transform` value for the `<img>` (transform-origin 0 0). */
export function cssTransform(t: ViewTransform): string {
  return [
    `translate(${t.tx}px, ${t.ty}px)`,
    `rotate(${(t.radians * 180) / Math.PI}deg)`,
    `scale(${t.k})`,
    `translate(${-t.hw}px, ${-t.hh}px)`,
  ].join(' ');
}

/** Applies the view chain to a canvas context, scaled so the stage square maps
 *  onto an `output`-square canvas. Call order matters: each call pre-multiplies,
 *  so the sequence reads image-space first on the way down. */
export function applyViewTransform(
  ctx: CanvasRenderingContext2D,
  t: ViewTransform,
  stage: number,
  output: number,
): void {
  const s = output / stage;
  ctx.translate(output / 2, output / 2);
  ctx.scale(s, s);
  ctx.translate(-stage / 2, -stage / 2);
  ctx.translate(t.tx, t.ty);
  ctx.rotate(t.radians);
  ctx.scale(t.k, t.k);
  ctx.translate(-t.hw, -t.hh);
}

/** Keeps the photo covering the stage wherever it is big enough to: a pan is
 *  clamped so no empty margin slides into view, and an axis the image cannot
 *  fill (fitted letterbox) stays centred. */
export function clampOffsets(
  view: ImageView,
  image: { width: number; height: number },
  stage: number,
): ImageView {
  const k = fitScale(image.width, image.height, view.turn, stage) * view.zoom;
  const box = rotatedSize(image.width, image.height, view.turn);
  const bw = box.width * k;
  const bh = box.height * k;
  const limitX = Math.max(0, (bw - stage) / 2);
  const limitY = Math.max(0, (bh - stage) / 2);
  return {
    ...view,
    offsetX: limitX === 0 ? 0 : Math.min(limitX, Math.max(-limitX, view.offsetX)),
    offsetY: limitY === 0 ? 0 : Math.min(limitY, Math.max(-limitY, view.offsetY)),
  };
}