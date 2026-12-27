import { Injectable } from '@angular/core';
import { ScanFailure } from './sudoku-scanner';
import { QuarterTurn, applyWholePhotoTransform } from './photo-transform';

/** A photo decoded for review: the `<img>` to show and the object URL behind it. */
export interface LoadedPhoto {
  image: HTMLImageElement;
  url: string;
}

/** The scan render outputs a square at the photo's own pixel density: the
 *  whole photo fitted across `max(naturalWidth, naturalHeight)` image pixels.
 *  A fixed 1200 px output broke the recogniser (samples 2/3 misread when
 *  downscaled to it), so the output tracks the photo instead of a fixed side. */
const SCAN_OUTPUT_MIN = 800;
/** Canvas-area guard: iOS Safari caps a canvas at 16,777,216 px². 4095² stays
 *  just under it, and — unlike the old 4000 cap — lets a 12 MP phone photo
 *  (4032 px long side) render 1:1: the 4032→4000 downscale the cap used to
 *  force destroyed the recogniser's lattice fit on the sample photos. */
const SCAN_OUTPUT_MAX = 4095;

/** 0.95, not 0.9: the q0.9 re-encode cost sample-5's r1c0 `4` (template
 *  score 0.456, near the 0.40 gate) its last points of margin; q0.95 keeps
 *  all five acceptance photos exact. The bytes never leave the tab, so the
 *  larger JPEG costs encode time only. */
const JPEG_QUALITY = 0.95;

/** Pixel ceiling for the scan-the-original-file path: covers phone JPEGs up
 *  to ~50 MP. Bigger photos would need a full-resolution JS decode on top of
 *  the browser's own, risking mobile OOM — there the rendered photo (capped at
 *  SCAN_OUTPUT_MAX²) is the safe source. */
const MAX_DIRECT_PIXELS = 50_000_000;

/**
 * Turns a picked file into pixels the recognizer understands.
 *
 * The file is decoded through an `<img>`, so the browser applies the EXIF
 * orientation tag for us: a phone photo taken in landscape arrives upright
 * instead of as the 90-degree-rotated sensor plane the recognizer misreads.
 * It also means any image the browser can decode (PNG, WebP, HEIC on Safari)
 * can be scanned, not just JPEG.
 */
@Injectable({ providedIn: 'root' })
export class PhotoProcessor {
  /** Decodes `file`; rejects with a `ScanFailure` when it is not a readable image. */
  load(file: File): Promise<LoadedPhoto> {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const image = new Image();
      image.decoding = 'async';
      image.onload = () => resolve({ image, url });
      image.onerror = () => {
        URL.revokeObjectURL(url);
        reject(new ScanFailure('The file is not a readable image.'));
      };
      image.src = url;
    });
  }

  /**
   * Produces the bytes to scan: always the **whole** photo. When the file is a
   * real JPEG and the view is not rotated, its original bytes are passed
   * through: the recognizer decodes JPEG itself and applies the EXIF
   * orientation tag, and the untouched bytes skip the canvas resample + JPEG
   * re-encode that cost sample-5's weakest digit its margin at q0.9 (and,
   * with Chrome's encoder, pushed a smudge on sample-4 past the gate as a
   * false `1`). A rotated view (the user correcting an orientation the browser
   * still gets wrong) or a non-JPEG file (the recognizer only decodes JPEG)
   * goes through `render()`, which draws the whole photo with the rotation
   * applied. The scan never crops to a framed region — zoom and pan were
   * removed from the review UI for exactly that reason.
   */
  async capture(file: File, image: HTMLImageElement, turn: QuarterTurn): Promise<Uint8Array> {
    const pixels = image.naturalWidth * image.naturalHeight;
    if (turn !== 0 || pixels > MAX_DIRECT_PIXELS) {
      return this.render(image, turn);
    }
    if (!(await isJpegFile(file))) {
      return this.render(image, turn);
    }
    try {
      return new Uint8Array(await file.arrayBuffer());
    } catch {
      throw new ScanFailure('The photo could not be read.');
    }
  }

  /**
   * Renders the whole photo — rotated by `turn` quarter turns, centred and
   * fitted to a square at the photo's own pixel density (see
   * SCAN_OUTPUT_MIN/MAX) — as a JPEG.
   */
  render(image: HTMLImageElement, turn: QuarterTurn): Promise<Uint8Array> {
    const maxDim = Math.max(image.naturalWidth, image.naturalHeight);
    const output = Math.min(SCAN_OUTPUT_MAX, Math.max(SCAN_OUTPUT_MIN, maxDim));
    const canvas = document.createElement('canvas');
    canvas.width = output;
    canvas.height = output;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return Promise.reject(new ScanFailure('The photo could not be read.'));
    }
    // The photo is drawn at 1:1 density (upscaled only below the
    // SCAN_OUTPUT_MIN floor); the default bilinear smoothing blurs thin grid
    // lines enough to break the recogniser on sample 1.
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, output, output);
    applyWholePhotoTransform(
      ctx,
      { width: image.naturalWidth, height: image.naturalHeight },
      turn,
      output,
    );
    ctx.drawImage(image, 0, 0);
    return new Promise((resolve, reject) => {
      canvas.toBlob(
        (blob) => {
          if (!blob) {
            reject(new ScanFailure('The photo could not be read.'));
            return;
          }
          blob
            .arrayBuffer()
            .then((buffer) => resolve(new Uint8Array(buffer)))
            .catch(() => reject(new ScanFailure('The photo could not be read.')));
        },
        'image/jpeg',
        JPEG_QUALITY,
      );
    });
  }
}

/** True when the file's own bytes start with the JPEG SOI marker — ground
 *  truth, because `file.type` is empty or wrong for some camera and gallery
 *  picks, and the recognizer only understands JPEG. */
async function isJpegFile(file: File): Promise<boolean> {
  try {
    const head = new Uint8Array(await file.slice(0, 3).arrayBuffer());
    return head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff;
  } catch {
    return false;
  }
}
