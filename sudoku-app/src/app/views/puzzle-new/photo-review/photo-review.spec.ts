import { ComponentFixture, TestBed } from '@angular/core/testing';
import { PhotoReviewComponent } from './photo-review';
import { PhotoProcessor } from '../../../core/services/photo-processor';
import { ScanFailure } from '../../../core/services/sudoku-scanner';
import { MAX_ZOOM, MIN_ZOOM } from '../../../core/services/photo-transform';
import { settle } from '../../../testing/settle';

class StubProcessor {
  loaded: File[] = [];
  captured: number[] = [];
  loadOutcome: () => Promise<{ image: HTMLImageElement; url: string }> = () =>
    Promise.resolve({
      image: { width: 200, height: 100 } as unknown as HTMLImageElement,
      url: 'blob:stub',
    });
  captureOutcome: () => Promise<Uint8Array> = () => Promise.resolve(Uint8Array.from([9, 8, 7]));

  load(file: File) {
    this.loaded.push(file);
    return this.loadOutcome();
  }

  capture(
    _file: File,
    _image: HTMLImageElement,
    _view: unknown,
    stage: number,
  ): Promise<Uint8Array> {
    this.captured.push(stage);
    return this.captureOutcome();
  }
}

describe('PhotoReviewComponent', () => {
  let processor: StubProcessor;
  let fixture: ComponentFixture<PhotoReviewComponent>;
  let component: PhotoReviewComponent;

  const view = () => (component as unknown as { view: { zoom: number; turn: number } }).view;

  beforeEach(async () => {
    processor = new StubProcessor();
    await TestBed.configureTestingModule({
      imports: [PhotoReviewComponent],
      providers: [{ provide: PhotoProcessor, useValue: processor }],
    }).compileComponents();

    fixture = TestBed.createComponent(PhotoReviewComponent);
    component = fixture.componentInstance;
    component.file = { name: 'photo.jpg' } as File;
    fixture.detectChanges();
    await settle(fixture);
  });

  const button = (selector: string) =>
    fixture.nativeElement.querySelector(selector) as HTMLButtonElement;

  it('shows the decoded photo on the stage', () => {
    expect(processor.loaded).toHaveLength(1);
    const img = fixture.nativeElement.querySelector('img') as HTMLImageElement;
    expect(img.getAttribute('src')).toBe('blob:stub');
    expect(fixture.nativeElement.querySelector('.review__loading')).toBeNull();
  });

  it('shows why when the file cannot be decoded', async () => {
    processor.loadOutcome = () =>
      Promise.reject(new ScanFailure('The file is not a readable image.'));
    fixture = TestBed.createComponent(PhotoReviewComponent);
    component = fixture.componentInstance;
    component.file = { name: 'broken.png' } as File;
    fixture.detectChanges();
    await settle(fixture);

    expect(fixture.nativeElement.querySelector('.review__error')?.textContent).toContain(
      'The file is not a readable image.',
    );
    expect(fixture.nativeElement.querySelector('img')).toBeNull();
  });

  it('rotates a quarter turn per press and back again', () => {
    button('[aria-label="Rotate right"]').click();
    expect(view().turn).toBe(1);
    button('[aria-label="Rotate right"]').click();
    button('[aria-label="Rotate right"]').click();
    button('[aria-label="Rotate right"]').click();
    expect(view().turn).toBe(0);
    button('[aria-label="Rotate left"]').click();
    expect(view().turn).toBe(3);
  });

  it('clamps the zoom at both ends', () => {
    for (let i = 0; i < 30; i++) button('[aria-label="Zoom in"]').click();
    expect(view().zoom).toBe(MAX_ZOOM);
    for (let i = 0; i < 60; i++) button('[aria-label="Zoom out"]').click();
    expect(view().zoom).toBe(MIN_ZOOM);
  });

  it('reset puts the view back to fitted and upright', () => {
    button('[aria-label="Zoom in"]').click();
    button('[aria-label="Rotate right"]').click();
    button('.review__bar button:nth-child(6)').click(); // Reset
    expect(view()).toEqual({ zoom: 1, offsetX: 0, offsetY: 0, turn: 0 });
  });

  it('hands the scanned bytes to the view on confirm', async () => {
    const emitted: Uint8Array[] = [];
    component.confirmed.subscribe((bytes) => emitted.push(bytes));

    button('.review__scan').click();
    await settle(fixture);

    expect(processor.captured).toHaveLength(1);
    expect(emitted).toHaveLength(1);
    expect(emitted[0]).toEqual(Uint8Array.from([9, 8, 7]));
  });

  it('keeps the overlay open when the scan bytes cannot be produced', async () => {
    processor.captureOutcome = () => Promise.reject(new ScanFailure('The photo could not be read.'));

    button('.review__scan').click();
    await settle(fixture);

    expect(fixture.nativeElement.querySelector('.review__error')?.textContent).toContain(
      'The photo could not be read.',
    );
    expect(fixture.nativeElement.querySelector('.review__scan')).not.toBeNull();
  });

  it('cancel closes the review without emitting bytes', () => {
    const confirmed = vi.fn();
    const cancelled = vi.fn();
    component.confirmed.subscribe(confirmed);
    component.cancelled.subscribe(cancelled);

    button('.review__bar button').click(); // Cancel

    expect(cancelled).toHaveBeenCalledTimes(1);
    expect(confirmed).not.toHaveBeenCalled();
    expect(processor.captured).toHaveLength(0);
  });
});