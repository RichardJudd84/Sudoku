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
import { faCamera, faRotateLeft, faRotateRight } from '@fortawesome/free-solid-svg-icons';
import { PhotoProcessor } from '../../../core/services/photo-processor';
import { ScanFailure } from '../../../core/services/sudoku-scanner';
import { QuarterTurn, cssTransform, viewTransform } from '../../../core/services/photo-transform';

/**
 * Full-screen review of a picked photo before it is scanned: the whole photo
 * fitted to a square stage, with a 3x3 guide and quarter-turn rotation to
 * correct an orientation the browser still gets wrong. There is no zoom or
 * pan: the scan always takes the whole photo (rotation excepted — see
 * `PhotoProcessor.capture`), so a framed crop would only misrepresent it.
 * "Scan photo" emits the bytes to scan and closes the overlay.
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

  @Input({ required: true }) file!: File;
  /** The bytes to scan: the whole photo — the original file bytes for an
   *  unrotated JPEG, else the photo re-rendered with the rotation applied
   *  (see `PhotoProcessor.capture`). */
  @Output() confirmed = new EventEmitter<Uint8Array>();
  @Output() cancelled = new EventEmitter<void>();

  protected image?: HTMLImageElement;
  protected imageUrl: string | null = null;
  /** The file could not be decoded: the whole overlay is replaced by the error. */
  protected loadError: string | null = null;
  /** The scan bytes could not be produced: the overlay stays open so the user
   *  can retry. */
  protected renderError: string | null = null;
  protected busy = false;
  /** The rotation the scan applies — the one view state it honours. */
  protected turn: QuarterTurn = 0;
  protected stageSize = 0;

  private readonly processor = inject(PhotoProcessor);
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly hostRef = inject(ElementRef<HTMLElement>);
  private resizeObserver?: ResizeObserver;
  /** The stage element is rendered only once the image loads, so the observer
   *  is attached when it appears (see `ngAfterViewChecked`). */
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
    this.measure();
  }

  ngOnDestroy(): void {
    this.resizeObserver?.disconnect();
    if (this.imageUrl) {
      URL.revokeObjectURL(this.imageUrl);
    }
  }

  protected transformStyle(): string {
    if (!this.image) {
      return '';
    }
    return cssTransform(viewTransform(this.image, this.turn, this.stageSize));
  }

  protected rotate(direction: 1 | -1): void {
    this.turn = ((((this.turn + direction) % 4) + 4) % 4) as QuarterTurn;
    this.cdr.markForCheck();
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
      this.confirmed.emit(await this.processor.capture(this.file, this.image, this.turn));
    } catch (error) {
      // the scan bytes could not be produced: keep the overlay open so the
      // user can retry
      this.renderError =
        error instanceof ScanFailure ? error.message : 'The photo could not be read.';
    } finally {
      this.busy = false;
      // the render path settles on a macrotask (canvas.toBlob), long after the
      // click's change detection pass, so push the settled state by hand
      this.cdr.markForCheck();
    }
  }

  private measure(): void {
    const viewport = this.stage?.parentElement;
    if (!viewport) {
      return;
    }
    const side = Math.floor(Math.min(viewport.clientWidth, viewport.clientHeight));
    if (side > 0 && side !== this.stageSize) {
      this.stageSize = side;
      // measure runs from ngAfterViewChecked and the ResizeObserver — contexts
      // where a plain markForCheck can be absorbed by the change detection pass
      // that is already finishing, leaving the stage rendered at its old (zero)
      // size until some later event happens to run a pass. Push the new size
      // to the DOM synchronously instead.
      this.cdr.detectChanges();
    }
  }
}