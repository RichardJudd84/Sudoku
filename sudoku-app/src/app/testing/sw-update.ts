import { Provider } from '@angular/core';
import { Subject } from 'rxjs';
import { SwUpdate, VersionEvent } from '@angular/service-worker';

/**
 * A `SwUpdate` double for specs: the real service worker never runs under
 * jsdom, so specs push version events by hand through `versionUpdates` and
 * count activations through `activateCalls()`. `isEnabled` defaults to true —
 * pass false to exercise the "service worker off" path (dev mode, or a
 * browser without service-worker support).
 */
export function fakeSwUpdate(isEnabled = true): {
  provider: Provider;
  versionUpdates: Subject<VersionEvent>;
  activateCalls: () => number;
} {
  const versionUpdates = new Subject<VersionEvent>();
  let activations = 0;
  const provider: Provider = {
    provide: SwUpdate,
    useValue: {
      isEnabled,
      versionUpdates,
      activateUpdate: () => {
        activations += 1;
        return Promise.resolve(true);
      },
    },
  };
  return { provider, versionUpdates, activateCalls: () => activations };
}

/** A `VERSION_READY` event — the one `AppUpdate` reacts to. */
export function versionReady(): VersionEvent {
  return {
    type: 'VERSION_READY',
    currentVersion: { hash: 'old-hash' },
    latestVersion: { hash: 'new-hash' },
  };
}
