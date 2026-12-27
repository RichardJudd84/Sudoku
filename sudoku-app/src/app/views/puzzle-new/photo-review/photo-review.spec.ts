import { ComponentFixture, TestBed } from '@angular/core/testing';
import { PhotoReviewComponent } from './photo-review';
import { PhotoProcessor } from '../../../core/services/photo-processor';
import { ScanFailure } from '../../../core/services/sudoku-scanner';
import { QuarterTurn } from '../../../core/services/photo-transform';
import { settle } from '../../../testing/settle';

class StubProcessor {
  loaded: File[] = [];
  captured: QuarterTurn[] = [];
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

  capture(_file: File, _image: HTMLImageElement, turn: QuarterTurn): Promise<Uint8Array> {
    this.captured.push(turn);
    return this.captureOutcome();
  }
}

describe('PhotoReviewComponent', () => {
  let processor: StubProcessor;
  let fixture: ComponentFixture<PhotoReviewComponent>;
  let component: PhotoReviewComponent;

  const turn = () => (component as unknown as { turn: QuarterTurn }).turn;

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
    expect(turn()).toBe(1);
    button('[aria-label="Rotate right"]').click();
    button('[aria-label="Rotate right"]').click();
    button('[aria-label="Rotate right"]').click();
    expect(turn()).toBe(0);
    button('[aria-label="Rotate left"]').click();
    expect(turn()).toBe(3);
  });

  it('hands the scan-bytes promise to the view on confirm', async () => {
    const emitted: Promise<Uint8Array>[] = [];
    component.confirmed.subscribe((bytes) => emitted.push(bytes));

    button('.review__scan').click();
    await settle(fixture);

    expect(processor.captured).toHaveLength(1);
    expect(emitted).toHaveLength(1);
    expect(await emitted[0]).toEqual(Uint8Array.from([9, 8, 7]));
  });

  it('emits before the bytes are ready and keeps the photo URL alive until they are', async () => {
    const revoke = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    let ready: (bytes: Uint8Array) => void = () => {};
    processor.captureOutcome = () => new Promise((resolve) => (ready = resolve));
    const emitted: Promise<Uint8Array>[] = [];
    component.confirmed.subscribe((bytes) => emitted.push(bytes));

    button('.review__scan').click();

    // the click emitted synchronously: the overlay is on its way out while the
    // bytes are still being produced, and the URL must survive that long
    expect(emitted).toHaveLength(1);
    expect(revoke).not.toHaveBeenCalled();

    ready(Uint8Array.from([1]));
    await settle(fixture);
    expect(revoke).toHaveBeenCalledWith('blob:stub');
  });

  it('lets a failed capture surface to the view instead of the overlay', async () => {
    processor.captureOutcome = () =>
      Promise.reject(new ScanFailure('The photo could not be read.'));
    const emitted: Promise<Uint8Array>[] = [];
    component.confirmed.subscribe((bytes) => emitted.push(bytes));

    button('.review__scan').click();
    await settle(fixture);

    expect(emitted).toHaveLength(1);
    await expect(emitted[0]).rejects.toThrow('The photo could not be read.');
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
