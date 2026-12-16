import {
  AfterViewChecked,
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  ElementRef,
  EventEmitter,
  Input,
  OnDestroy,
  Output,
  inject,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FontAwesomeModule } from '@fortawesome/angular-fontawesome';
import {
  faCamera,
  faMagnifyingGlassMinus,
  faMagnifyingGlassPlus,
  faRotateLeft,
  faRotateRight,
} from '@fortawesome/free-solid-svg-icons';
import { PhotoProcessor } from '../../../core/services/photo-processor';
import { ScanFailure } from '../../../core/services/sudoku-scanner';
import {
  ImageView,
  MAX_ZOOM,
  MIN_ZOOM,
  QuarterTurn,
  clampOffsets,
  cssTransform,
  viewTransform,
} from '../../../core/services/photo-transform';

/**
 * Full-screen review of a picked photo before it is scanned: the image fills a
 * square stage that the user can pan, pinch- or wheel-zoom and rotate, with a
 * 3x3 guide to help line the puzzle up with the frame. "Scan photo" scans the
 * original file bytes when the view is untouched (the recognizer decodes JPEG
 * and applies EXIF itself — see `PhotoProcessor.capture`), and otherwise
 * renders exactly what the stage shows (see `photo-transform`); either way it
 * emits the bytes to scan.
 */
@Component({
  selector: 'app-photo-review',
  imports: [CommonModule, FontAwesomeModule],
  templateUrl: './photo-review.html',
  styleUrl: './photo-review.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    role: 'dialog',
    'aria-modal': 'true',
    'aria-label': 'Review the photo before scanning',
  },
})
export class PhotoReviewComponent implements AfterViewChecked, OnDestroy {
  faCamera = faCamera;
  faRotateLeft = faRotateLeft;
  faRotateRight = faRotateRight;
  faMagnifyingGlassMinus = faMagnifyingGlassMinus;
  faMagnifyingGlassPlus = faMagnifyingGlassPlus;

  @Input({ required: true }) file!: File;
  /** The bytes to scan: the original file when the view is untouched, else
   *  the rendered crop (see `PhotoProcessor.capture`). */
  @Output() confirmed = new EventEmitter<Uint8Array>();
  @Output() cancelled = new EventEmitter<void>();

  protected image?: HTMLImageElement;
  protected imageUrl: string | null = null;
  /** The file could not be decoded: the whole overlay is replaced by the error. */
  protected loadError: string | null = null;
  /** The crop could not be rendered: the overlay stays open so the user can
   *  adjust the view and retry. */
  protected renderError: string | null = null;
  protected busy = false;
  protected view: ImageView = { zoom: 1, offsetX: 0, offsetY: 0, turn: 0 };
  protected stageSize = 0;

  private readonly processor = inject(PhotoProcessor);
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly hostRef = inject(ElementRef<HTMLElement>);
  private pointers = new Map<number, { x: number; y: number }>();
  private pinchDistance = 0;
  private resizeObserver?: ResizeObserver;
  /** The stage element is rendered only once the image loads, so the listeners
   *  and observer are attached when it appears (see `ngAfterViewChecked`). */
  private stage?: HTMLElement;

  ngOnInit(): void {
    this.processor
      .load(this.file)
      .then(({ image, url }) => {
        this.image = image;
        this.imageUrl = url;
      })
      .catch((error: unknown) => {
        this.loadError =
          error instanceof ScanFailure ? error.message : 'The photo could not be read.';
      })
      .finally(() => this.cdr.markForCheck());
  }

  ngAfterViewChecked(): void {
    // the stage exists only after the photo decoded and change detection ran
    if (this.stage) {
      return;
    }
    const stage = this.hostRef.nativeElement.querySelector(
      '.review__stage',
    ) as HTMLElement | null;
    if (!stage) {
      return;
    }
    this.stage = stage;
    // jsdom has no ResizeObserver; the stage stays 0 there and the specs stub
    // the processor, so nothing is measured in tests.
    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => this.measure());
      this.resizeObserver.observe(stage.parentElement ?? stage);
    }
    stage.addEventListener('wheel', this.onWheel, { passive: false });
    this.measure();
  }

  ngOnDestroy(): void {
    this.resizeObserver?.disconnect();
    this.stage?.removeEventListener('wheel', this.onWheel);
    if (this.imageUrl) {
      URL.revokeObjectURL(this.imageUrl);
    }
  }

  protected transformStyle(): string {
    if (!this.image) {
      return '';
    }
    return cssTransform(viewTransform(this.image, this.view, this.stageSize));
  }

  protected rotate(direction: 1 | -1): void {
    const turn = ((((this.view.turn + direction) % 4) + 4) % 4) as QuarterTurn;
    this.setView({ ...this.view, turn });
  }

  protected zoomBy(factor: number): void {
    this.zoomAt(factor, { x: this.stageSize / 2, y: this.stageSize / 2 });
  }

  protected resetView(): void {
    this.setView({ zoom: 1, offsetX: 0, offsetY: 0, turn: 0 });
  }

  protected cancel(): void {
    this.cancelled.emit();
  }

  protected async confirm(): Promise<void> {
    if (!this.image || this.busy) {
      return;
    }
    this.busy = true;
    this.renderError = null;
    try {
      this.confirmed.emit(
        await this.processor.capture(this.file, this.image, this.view, this.stageSize),
      );
    } catch (error) {
      // the scan bytes could not be produced: keep the overlay open so the
      // user can adjust the view and try again
      this.renderError =
        error instanceof ScanFailure ? error.message : 'The photo could not be read.';
    } finally {
      this.busy = false;
      // the render path settles on a macrotask (canvas.toBlob), long after the
      // click's change detection pass, so push the settled state by hand
      this.cdr.markForCheck();
    }
  }

  // -- gestures -------------------------------------------------------------

  protected pointerDown(event: PointerEvent): void {
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    this.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (this.pointers.size === 2) {
      this.pinchDistance = this.pinchSpan();
    }
  }

  protected pointerMove(event: PointerEvent): void {
    const previous = this.pointers.get(event.pointerId);
    if (!previous) {
      return;
    }
    this.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (this.pointers.size === 1) {
      this.setView({
        ...this.view,
        offsetX: this.view.offsetX + event.clientX - previous.x,
        offsetY: this.view.offsetY + event.clientY - previous.y,
      });
    } else if (this.pointers.size === 2 && this.pinchDistance > 0) {
      const span = this.pinchSpan();
      if (span > 0) {
        const [a, b] = [...this.pointers.values()];
        this.zoomAt(span / this.pinchDistance, { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
        this.pinchDistance = span;
      }
    }
  }

  protected pointerUp(event: PointerEvent): void {
    this.pointers.delete(event.pointerId);
    this.pinchDistance = 0;
  }

  private readonly onWheel = (event: WheelEvent): void => {
    event.preventDefault();
    const rect = this.stage?.getBoundingClientRect();
    if (!rect) {
      return;
    }
    this.zoomAt(Math.exp(-event.deltaY * 0.0015), {
      x: event.clientX - rect.left,
      y: event.clientY - rect.top,
    });
  };

  // -- helpers --------------------------------------------------------------

  private pinchSpan(): number {
    const [a, b] = [...this.pointers.values()];
    return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
  }

  /** Zooms about a stage-space point, keeping whatever is under it in place. */
  private zoomAt(factor: number, point: { x: number; y: number }): void {
    const next = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, this.view.zoom * factor));
    const ratio = next / this.view.zoom;
    if (ratio === 1) {
      return;
    }
    this.setView({
      ...this.view,
      zoom: next,
      offsetX: ratio * this.view.offsetX + (1 - ratio) * (point.x - this.stageSize / 2),
      offsetY: ratio * this.view.offsetY + (1 - ratio) * (point.y - this.stageSize / 2),
    });
  }

  private setView(view: ImageView): void {
    this.view = this.image ? clampOffsets(view, this.image, this.stageSize) : view;
    // wheel and ResizeObserver run outside Angular's event bindings, and this
    // app is zoneless, so nothing else would schedule change detection.
    this.cdr.markForCheck();
  }

  private measure(): void {
    const viewport = this.stage?.parentElement;
    if (!viewport) {
      return;
    }
    const side = Math.floor(Math.min(viewport.clientWidth, viewport.clientHeight));
    if (side > 0 && side !== this.stageSize) {
      this.stageSize = side;
      this.view = this.image ? clampOffsets(this.view, this.image, side) : this.view;
      // measure runs from ngAfterViewChecked and the ResizeObserver — contexts
      // where a plain markForCheck can be absorbed by the change detection pass
      // that is already finishing, leaving the stage rendered at its old (zero)
      // size until some later event happens to run a pass. Push the new size
      // to the DOM synchronously instead.
      this.cdr.detectChanges();
    }
  }
}