import { Injectable } from '@angular/core';
import { ScanFailure } from './sudoku-scanner';
import { ImageView, applyViewTransform, viewTransform } from './photo-transform';

/** A photo decoded for review: the `<img>` to show and the object URL behind it. */
export interface LoadedPhoto {
  image: HTMLImageElement;
  url: string;
}

/** The crop is rendered at the photo's own pixel density: at zoom 1 the stage
 *  shows `max(naturalWidth, naturalHeight)` image pixels across, so the output
 *  square matches that count 1:1, and zooming in renders the smaller visible
 *  region at the same 1:1 density. A fixed 1200 px output broke the recogniser
 *  (samples 2/3 misread when downscaled to it), so the output tracks the zoom
 *  instead of a fixed side. */
const SCAN_OUTPUT_MIN = 800;
/** Canvas-area guard: 4000² stays under Safari's 16.7M-pixel canvas limit. */
const SCAN_OUTPUT_MAX = 4000;

const JPEG_QUALITY = 0.9;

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
   * Renders what the stage shows into a square JPEG: the crop the user framed,
   * with the view's zoom, pan and rotation applied, at the photo's own pixel
   * density (see SCAN_OUTPUT_MIN/MAX).
   */
  render(
    image: HTMLImageElement,
    view: ImageView,
    stage: number,
  ): Promise<Uint8Array> {
    const maxDim = Math.max(image.naturalWidth, image.naturalHeight);
    const output = Math.min(
      SCAN_OUTPUT_MAX,
      Math.max(SCAN_OUTPUT_MIN, Math.round(maxDim / view.zoom)),
    );
    const canvas = document.createElement('canvas');
    canvas.width = output;
    canvas.height = output;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return Promise.reject(new ScanFailure('The photo could not be read.'));
    }
    // The crop is resampled (upscaled for small photos, downscaled when the
    // stage is smaller than the output); the default bilinear smoothing blurs
    // thin grid lines enough to break the recogniser on sample 1.
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, output, output);
    applyViewTransform(ctx, viewTransform(image, view, stage), stage, output);
    ctx.drawImage(image, 0, 0);
    return new Promise((resolve, reject) => {
      canvas.toBlob((blob) => {
        if (!blob) {
          reject(new ScanFailure('The photo could not be read.'));
          return;
        }
        blob
          .arrayBuffer()
          .then((buffer) => resolve(new Uint8Array(buffer)))
          .catch(() => reject(new ScanFailure('The photo could not be read.')));
      }, 'image/jpeg', JPEG_QUALITY);
    });
  }
}