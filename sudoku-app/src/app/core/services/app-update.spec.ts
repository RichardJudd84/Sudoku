import { TestBed } from '@angular/core/testing';
import { AppUpdate, ReleaseEntry, UPDATE_CHECK_INTERVAL_MS } from './app-update';
import { fakeSwUpdate, versionReady } from '../../testing/sw-update';

/** Creates the service against a fake `SwUpdate` — the real one needs a live
 *  service worker, which jsdom does not have. */
function createUpdate(isEnabled = true): {
  update: AppUpdate;
  fake: ReturnType<typeof fakeSwUpdate>;
} {
  const fake = fakeSwUpdate(isEnabled);
  TestBed.configureTestingModule({ providers: [fake.provider] });
  return { update: TestBed.inject(AppUpdate), fake };
}

/** Pins `document.visibilityState` for a visibilitychange dispatch — jsdom's
 *  own value is not something to rely on. */
function pinVisibility(state: DocumentVisibilityState): void {
  Object.defineProperty(document, 'visibilityState', {
    configurable: true,
    get: () => state,
  });
}

describe('AppUpdate', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
    delete (document as unknown as { visibilityState?: DocumentVisibilityState }).visibilityState;
  });

  it('flags an update when the worker reports a ready version', () => {
    const { update, fake } = createUpdate();
    expect(update.updateAvailable()).toBe(false);

    fake.versionUpdates.next(versionReady());

    expect(update.updateAvailable()).toBe(true);
  });

  it('ignores version events that are not VERSION_READY', () => {
    const { update, fake } = createUpdate();

    fake.versionUpdates.next({ type: 'VERSION_DETECTED', version: { hash: 'new' } });

    expect(update.updateAvailable()).toBe(false);
  });

  it('stays quiet when the service worker is disabled', () => {
    const { update, fake } = createUpdate(false);

    fake.versionUpdates.next(versionReady());

    expect(update.updateAvailable()).toBe(false);
  });

  it('activates the update and reloads onto it', async () => {
    const { update, fake } = createUpdate();
    // jsdom's location.reload is non-configurable and unimplemented, so the
    // reload is observed through the service's documented seam — with the
    // original stubbed out, or the spy would call through to the real reload
    const reload = vi
      .spyOn(update as unknown as { reloadPage(): void }, 'reloadPage')
      .mockImplementation(() => undefined);

    await update.update();

    expect(fake.activateCalls()).toBe(1);
    expect(reload).toHaveBeenCalledOnce();
  });

  describe('proactive checks', () => {
    it('checks when the page becomes visible again', () => {
      const { fake } = createUpdate();
      pinVisibility('visible');

      document.dispatchEvent(new Event('visibilitychange'));

      expect(fake.checkCalls()).toBe(1);
    });

    it('does not check when the page is hidden', () => {
      const { fake } = createUpdate();
      pinVisibility('hidden');

      document.dispatchEvent(new Event('visibilitychange'));

      expect(fake.checkCalls()).toBe(0);
    });

    it('checks when the connection comes back', () => {
      const { fake } = createUpdate();

      window.dispatchEvent(new Event('online'));

      expect(fake.checkCalls()).toBe(1);
    });

    it('checks periodically while the app runs', () => {
      vi.useFakeTimers();
      const { fake } = createUpdate();

      vi.advanceTimersByTime(UPDATE_CHECK_INTERVAL_MS);

      expect(fake.checkCalls()).toBe(1);
    });

    it('stops checking once an update is already waiting', () => {
      const { update, fake } = createUpdate();
      fake.versionUpdates.next(versionReady());
      pinVisibility('visible');

      document.dispatchEvent(new Event('visibilitychange'));
      window.dispatchEvent(new Event('online'));

      expect(update.updateAvailable()).toBe(true);
      expect(fake.checkCalls()).toBe(0);
    });

    it('survives a check the worker cannot complete (offline)', async () => {
      const { update, fake } = createUpdate();
      fake.failChecks();

      window.dispatchEvent(new Event('online'));
      await new Promise((resolve) => setTimeout(resolve, 0));

      expect(fake.checkCalls()).toBe(1);
      expect(update.updateAvailable()).toBe(false);
    });

    it('stays quiet when the service worker is disabled', () => {
      const { fake } = createUpdate(false);
      pinVisibility('visible');

      document.dispatchEvent(new Event('visibilitychange'));
      window.dispatchEvent(new Event('online'));

      expect(fake.checkCalls()).toBe(0);
    });
  });

  describe('loadReleaseNotes', () => {
    const entry: ReleaseEntry = {
      title: 'Update alerts',
      date: '2026-12-28',
      notes: ['a banner note', 'a second note'],
    };

    /** Stubs `fetch` to answer with the given JSON body. */
    function stubFetch(json: unknown, ok = true): ReturnType<typeof vi.fn> {
      const fetchMock = vi.fn().mockResolvedValue({ ok, json: () => Promise.resolve(json) });
      vi.stubGlobal('fetch', fetchMock);
      return fetchMock;
    }

    it('returns the newest changelog entry, fetched no-store', async () => {
      const fetchMock = stubFetch([entry, { title: 'older', notes: [] }]);
      const { update } = createUpdate();

      await expect(update.loadReleaseNotes()).resolves.toEqual(entry);

      expect(fetchMock).toHaveBeenCalledWith('changelog.json', { cache: 'no-store' });
    });

    it('drops non-string notes', async () => {
      stubFetch([{ title: 'T', notes: ['kept', 42, null] }]);
      const { update } = createUpdate();

      await expect(update.loadReleaseNotes()).resolves.toEqual({ title: 'T', notes: ['kept'] });
    });

    it('returns null for a failed response', async () => {
      stubFetch({}, false);
      const { update } = createUpdate();

      await expect(update.loadReleaseNotes()).resolves.toBeNull();
    });

    it('returns null when the fetch rejects (offline)', async () => {
      vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
      const { update } = createUpdate();

      await expect(update.loadReleaseNotes()).resolves.toBeNull();
    });

    it('returns null for an unexpected shape', async () => {
      stubFetch({ not: 'an array' });
      const { update } = createUpdate();

      await expect(update.loadReleaseNotes()).resolves.toBeNull();
    });
  });
});
