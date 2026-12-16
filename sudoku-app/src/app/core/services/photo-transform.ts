/**
 * The geometry of the photo review stage: the DOM preview (a CSS transform on
 * the `<img>`) and the scan render, which draws the **whole** photo — rotated
 * by the quarter turn, never cropped — because the recognizer needs the full
 * grid (see `PhotoProcessor`). There is no zoom or pan: the scan always takes
 * the whole photo, so a framed crop would only misrepresent it.
 *
 * Coordinates: the stage is a `stage`-pixel square; the image is drawn with its
 * top-left at the origin and the chain below maps image pixels onto the stage.
 * Positive rotation is clockwise in both CSS and canvas2d (y grows downwards).
 */

/** Quarter turns of the photo rotation: 0, 1, 2 or 3 (90 degrees each). */
export type QuarterTurn = 0 | 1 | 2 | 3;

/** The image's bounding box once `turn` quarter turns are applied. */
export function rotatedSize(
  width: number,
  height: number,
  turn: QuarterTurn,
): { width: number; height: number } {
  return turn % 2 === 1 ? { width: height, height: width } : { width, height };
}

/** Scale at which the rotated image fits inside the `stage` square. */
export function fitScale(
  width: number,
  height: number,
  turn: QuarterTurn,
  stage: number,
): number {
  const box = rotatedSize(width, height, turn);
  return stage / Math.max(box.width, box.height);
}

/** The composed preview transform: the stage-space centre, rotation, and the
 *  fitted scale. */
export interface ViewTransform {
  /** the fitted scale */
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
  turn: QuarterTurn,
  stage: number,
): ViewTransform {
  return {
    k: fitScale(image.width, image.height, turn, stage),
    radians: (turn * Math.PI) / 2,
    tx: stage / 2,
    ty: stage / 2,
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

/** Applies the scan render's chain to a canvas context: the **whole** photo,
 *  rotated by `turn` quarter turns, centred and fitted to the `output` square
 *  at its own pixel density. Rotation is the one view state the scan applies:
 *  it corrects an orientation the browser still gets wrong (a mis-tagged or
 *  over-rotated EXIF tag). A scan never crops to a framed region — a zoomed
 *  crop cut the grid off the photo (the recognizer then found "no sudoku
 *  grid"), and the browser's re-encoder pushed a smudge past the gate as a
 *  false clue. */
export function applyWholePhotoTransform(
  ctx: CanvasRenderingContext2D,
  image: { width: number; height: number },
  turn: QuarterTurn,
  output: number,
): void {
  const scale = output / Math.max(image.width, image.height);
  ctx.translate(output / 2, output / 2);
  ctx.rotate((turn * Math.PI) / 2);
  ctx.scale(scale, scale);
  ctx.translate(-image.width / 2, -image.height / 2);
}