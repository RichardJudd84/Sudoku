import { ChangeDetectionStrategy, Component, HostListener, inject, signal } from '@angular/core';
import { FontAwesomeModule } from '@fortawesome/angular-fontawesome';
import { faCloudArrowDown } from '@fortawesome/free-solid-svg-icons';
import { AppUpdate, ReleaseEntry } from '../../services/app-update';

/**
 * The app-update surface: a pill banner shown while a new version waits to be
 * activated, and the modal it opens with the release notes (fetched from the
 * deployed `changelog.json` — see `AppUpdate`). "Update now" activates the
 * new version and reloads onto it; the auto-saved game survives the reload.
 * "Later" only closes the modal — the banner stays until the update is
 * applied or the page is next loaded on a current version.
 */
@Component({
  selector: 'app-update-prompt',
  imports: [FontAwesomeModule],
  templateUrl: './update-prompt-component.html',
  styleUrl: './update-prompt-component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UpdatePromptComponent {
  faCloudArrowDown = faCloudArrowDown;

  protected readonly appUpdate = inject(AppUpdate);

  protected readonly modalOpen = signal(false);
  /** The new version is being activated; the Update button waits for it. */
  protected readonly updating = signal(false);
  /** Activation failed (e.g. offline): shown in the modal, retryable. */
  protected readonly updateError = signal<string | null>(null);
  /** undefined = not loaded yet, null = could not be loaded, else the newest
   *  changelog entry. Loaded lazily on the first open, then cached. */
  protected readonly notes = signal<ReleaseEntry | null | undefined>(undefined);

  @HostListener('document:keydown.escape')
  protected escapePressed(): void {
    this.close();
  }

  protected open(): void {
    if (this.modalOpen()) {
      return;
    }
    this.modalOpen.set(true);
    if (this.notes() === undefined) {
      this.appUpdate.loadReleaseNotes().then((entry) => this.notes.set(entry));
    }
  }

  protected close(): void {
    if (this.modalOpen()) {
      this.modalOpen.set(false);
      this.updateError.set(null);
    }
  }

  protected apply(): void {
    if (this.updating()) {
      return;
    }
    this.updating.set(true);
    this.updateError.set(null);
    this.appUpdate.update().catch(() => {
      // activation needs the network: an offline (or failed) install keeps the
      // modal open with a retryable error instead of a dead button
      this.updateError.set(
        'The update could not be installed. Check your connection and try again.',
      );
      this.updating.set(false);
    });
  }
}
