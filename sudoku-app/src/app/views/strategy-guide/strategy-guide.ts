import { ChangeDetectionStrategy, Component, HostListener, inject } from '@angular/core';
import { FontAwesomeModule } from '@fortawesome/angular-fontawesome';
import { faXmark } from '@fortawesome/free-solid-svg-icons';
import { StrategiesOverlay } from '../../core/services/strategies-overlay';
import { Strategy, StrategiesData } from '../../sudoku/models/strategy';
import strategiesJson from '../../sudoku/data/strategies.json';

/** A family with the techniques that belong to it, in display order. */
interface FamilySection {
  familyId: string;
  label: string;
  blurb: string;
  techniques: Strategy[];
}

/**
 * The strategies guide: every solving technique grouped by family, each with a
 * difficulty chip (tier + rating on the 1.0–8.0 scale), an original
 * description, and the cited references. Content comes from
 * `sudoku/data/strategies.json`; the sources section at the bottom carries the
 * full citations and license notes.
 *
 * Not a route: the app shell renders it as a full-screen overlay while
 * `StrategiesOverlay.visible` (same pattern as the photo-review overlay), so
 * opening it never navigates away from — and never destroys — the view
 * underneath. The overlay host scrolls; the guide itself lays out in a
 * comfortable reading column.
 */
@Component({
  selector: 'app-strategy-guide',
  imports: [FontAwesomeModule],
  templateUrl: './strategy-guide.html',
  styleUrl: './strategy-guide.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class StrategyGuideComponent {
  // The JSON module import widens literal types (`tier` becomes `string`,
  // rating ranges become `number[]`), so the data is cast to its declared
  // shape once; the shape itself is pinned by strategy-guide.spec.ts.
  private readonly data = strategiesJson as unknown as StrategiesData;

  /** Techniques grouped by family, in the order the families are declared. */
  readonly sections: FamilySection[] = this.data.families.map((family) => ({
    familyId: family.id,
    label: family.label,
    blurb: family.blurb,
    techniques: this.data.techniques.filter((technique) => technique.family === family.id),
  }));

  /** Cited works in declaration order, for the sources section. */
  readonly sources = Object.values(this.data.references);

  /** Reference lookup by id, for each technique's source line. */
  readonly referenceById = this.data.references;

  /** Explains what the difficulty chips mean (the scale's own description). */
  readonly scaleDescription = this.data.difficultyScale.description;

  /** The 'Beyond Expert' section: what the rating marker above the guide's
   *  own tiers means (the data file's note on the technique set's limits). */
  readonly beyondExpert = this.data.beyondExpert;

  /** About-this-guide blurb (the data file's own note on sourcing). */
  readonly about = this.data.about;

  faXmark = faXmark;

  private readonly strategies = inject(StrategiesOverlay);

  @HostListener('document:keydown.escape')
  protected escapePressed(): void {
    this.close();
  }

  /** Closes the overlay (Escape does the same). */
  close(): void {
    this.strategies.close();
  }
}
