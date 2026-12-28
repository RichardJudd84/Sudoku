import { ComponentFixture, TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { AppUpdate, ReleaseEntry } from '../../services/app-update';
import { UpdatePromptComponent } from './update-prompt-component';
import { settle } from '../../../testing/settle';

const ENTRY: ReleaseEntry = {
  title: 'Update alerts',
  date: '2026-12-28',
  notes: ['A banner note.', 'A second note.'],
};

/** The update service under test is the UI wiring only: the real one needs a
 *  live service worker and the network, so the spec drives its three seams —
 *  the `updateAvailable` signal, the notes loader, and the activation. */
class StubUpdate {
  readonly updateAvailable = signal(false);
  loadCalls = 0;
  updateCalls = 0;
  notesOutcome: () => Promise<ReleaseEntry | null> = () => Promise.resolve(ENTRY);
  updateOutcome: () => Promise<void> = () => Promise.resolve();

  loadReleaseNotes(): Promise<ReleaseEntry | null> {
    this.loadCalls += 1;
    return this.notesOutcome();
  }

  update(): Promise<void> {
    this.updateCalls += 1;
    return this.updateOutcome();
  }
}

describe('UpdatePromptComponent', () => {
  let stub: StubUpdate;
  let fixture: ComponentFixture<UpdatePromptComponent>;

  function createComponent(): void {
    stub = new StubUpdate();
    TestBed.configureTestingModule({
      imports: [UpdatePromptComponent],
      providers: [{ provide: AppUpdate, useValue: stub }],
    });
    fixture = TestBed.createComponent(UpdatePromptComponent);
    fixture.detectChanges();
  }

  const banner = (): HTMLElement | null =>
    fixture.nativeElement.querySelector('.update-banner');
  const modal = (): HTMLElement | null => fixture.nativeElement.querySelector('.update-modal');
  const applyButton = (): HTMLButtonElement =>
    modal()!.querySelector('.update-modal__apply') as HTMLButtonElement;

  /** Makes an update available and renders the banner. */
  function offerUpdate(): void {
    stub.updateAvailable.set(true);
    fixture.detectChanges();
  }

  it('hides the banner until an update is available', () => {
    createComponent();
    expect(banner()).toBeNull();

    offerUpdate();

    expect(banner()).toBeTruthy();
  });

  it('opens the modal with the release notes on banner tap', async () => {
    createComponent();
    offerUpdate();

    (banner() as HTMLButtonElement).click();
    fixture.detectChanges();

    expect(modal()).toBeTruthy();
    expect(stub.loadCalls).toBe(1);
    expect(modal()!.textContent).toContain('Loading release notes');

    await settle(fixture);

    expect(modal()!.querySelector('.update-modal__heading')?.textContent).toBe(ENTRY.title);
    expect(modal()!.querySelector('.update-modal__date')?.textContent).toBe(ENTRY.date);
    const items = [...modal()!.querySelectorAll('li')].map((li) => li.textContent);
    expect(items).toEqual(ENTRY.notes);
  });

  it('loads the notes once and caches them across reopens', async () => {
    createComponent();
    offerUpdate();

    (banner() as HTMLButtonElement).click();
    await settle(fixture);
    (modal()!.querySelectorAll('button')[0] as HTMLButtonElement).click(); // Later
    fixture.detectChanges();
    expect(modal()).toBeNull();

    (banner() as HTMLButtonElement).click();
    fixture.detectChanges();

    expect(stub.loadCalls).toBe(1);
    expect(modal()!.querySelectorAll('li').length).toBe(ENTRY.notes.length);
  });

  it('shows a fallback — but still offers the update — when the notes fail to load', async () => {
    createComponent();
    stub.notesOutcome = () => Promise.resolve(null);
    offerUpdate();

    (banner() as HTMLButtonElement).click();
    await settle(fixture);

    expect(modal()!.textContent).toContain('could not be loaded');
    expect(applyButton()).toBeTruthy();
  });

  it('closes with Later, on Escape, and on a backdrop tap', async () => {
    createComponent();
    offerUpdate();
    (banner() as HTMLButtonElement).click();
    await settle(fixture);

    (modal()!.querySelectorAll('button')[0] as HTMLButtonElement).click(); // Later
    fixture.detectChanges();
    expect(modal()).toBeNull();
    expect(banner()).toBeTruthy(); // the banner stays until the update is applied

    (banner() as HTMLButtonElement).click();
    fixture.detectChanges();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    fixture.detectChanges();
    expect(modal()).toBeNull();

    (banner() as HTMLButtonElement).click();
    fixture.detectChanges();
    modal()!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    fixture.detectChanges();
    expect(modal()).toBeNull();
  });

  it('activates the update and latches the button while it works', () => {
    createComponent();
    offerUpdate();
    (banner() as HTMLButtonElement).click();
    fixture.detectChanges();

    applyButton().click();
    fixture.detectChanges();

    expect(stub.updateCalls).toBe(1);
    expect(applyButton().disabled).toBe(true);
    expect(applyButton().textContent).toContain('Updating');

    applyButton().click(); // a second tap while in flight is ignored
    expect(stub.updateCalls).toBe(1);
  });

  it('shows a retryable error when the activation fails', async () => {
    createComponent();
    stub.updateOutcome = () => Promise.reject(new Error('offline'));
    offerUpdate();
    (banner() as HTMLButtonElement).click();
    fixture.detectChanges();

    applyButton().click();
    await settle(fixture);

    const error = modal()!.querySelector('.update-modal__error');
    expect(error?.textContent).toContain('could not be installed');
    expect(error?.getAttribute('role')).toBe('alert');
    expect(applyButton().disabled).toBe(false);

    applyButton().click();
    fixture.detectChanges();
    expect(stub.updateCalls).toBe(2);
    expect(modal()!.querySelector('.update-modal__error')).toBeNull();
  });
});