import { Provider } from '@angular/core';
import { Subject } from 'rxjs';
import { SwUpdate, VersionEvent } from '@angular/service-worker';

/**
 * A `SwUpdate` double for specs: the real service worker never runs under
 * jsdom, so specs push version events by hand through `versionUpdates`, and
 * count activations through `activateCalls()` and checks through
 * `checkCalls()`. `isEnabled` defaults to true — pass false to exercise the
 * "service worker off" path (dev mode, or a browser without service-worker
 * support). `failChecks()` makes later checks reject, like a worker that
 * cannot reach the server.
 */
export function fakeSwUpdate(isEnabled = true): {
  provider: Provider;
  versionUpdates: Subject<VersionEvent>;
  activateCalls: () => number;
  checkCalls: () => number;
  failChecks: () => void;
} {
  const versionUpdates = new Subject<VersionEvent>();
  let activations = 0;
  let checks = 0;
  let checkResult: () => Promise<boolean> = () => Promise.resolve(false);
  const provider: Provider = {
    provide: SwUpdate,
    useValue: {
      isEnabled,
      versionUpdates,
      checkForUpdate: () => {
        checks += 1;
        return checkResult();
      },
      activateUpdate: () => {
        activations += 1;
        return Promise.resolve(true);
      },
    },
  };
  return {
    provider,
    versionUpdates,
    activateCalls: () => activations,
    checkCalls: () => checks,
    failChecks: () => {
      checkResult = () => Promise.reject(new Error('offline'));
    },
  };
}

/** A `VERSION_READY` event — the one `AppUpdate` reacts to. */
export function versionReady(): VersionEvent {
  return {
    type: 'VERSION_READY',
    currentVersion: { hash: 'old-hash' },
    latestVersion: { hash: 'new-hash' },
  };
}
