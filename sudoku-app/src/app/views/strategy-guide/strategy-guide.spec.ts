import { TestBed } from '@angular/core/testing';

import { StrategyGuideComponent } from './strategy-guide';
import { StrategiesOverlay } from '../../core/services/strategies-overlay';
import { StrategiesData } from '../../sudoku/models/strategy';
import strategiesJson from '../../sudoku/data/strategies.json';

describe('StrategyGuideComponent', () => {
  // The JSON module import widens literal types, so the data is cast once —
  // same as the component.
  const data = strategiesJson as unknown as StrategiesData;

  /** The techniques in DOM order: grouped by family, JSON order within. */
  const groupedTechniques = () =>
    data.families.flatMap((family) =>
      data.techniques.filter((technique) => technique.family === family.id),
    );

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [StrategyGuideComponent],
    }).compileComponents();
  });

  function rendered(): HTMLElement {
    const fixture = TestBed.createComponent(StrategyGuideComponent);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('renders every family, in order, with every technique beneath it', () => {
    const root = rendered();

    const labels = [...root.querySelectorAll('.family__label')].map((el) => el.textContent?.trim());
    expect(labels).toEqual(data.families.map((family) => family.label));

    const names = [...root.querySelectorAll('.technique__name')].map((el) =>
      el.textContent?.trim(),
    );
    expect(names).toEqual(groupedTechniques().map((technique) => technique.name));
  });

  it('shows the difficulty tier and rating on every technique', () => {
    const root = rendered();
    const chips = [...root.querySelectorAll('.technique__tier')];

    expect(chips).toHaveLength(data.techniques.length);
    chips.forEach((chip, index) => {
      const difficulty = groupedTechniques()[index].difficulty;
      expect(chip.getAttribute('data-tier')).toBe(difficulty.tier);
      expect(chip.textContent).toContain(difficulty.tier);
      expect(chip.textContent).toContain(difficulty.rating.toFixed(1));
    });
  });

  it('describes every technique and links its sources', () => {
    const root = rendered();
    const cards = [...root.querySelectorAll('.technique')];

    expect(cards).toHaveLength(data.techniques.length);
    cards.forEach((card, index) => {
      const technique = groupedTechniques()[index];

      const description = card.querySelector('.technique__description')?.textContent ?? '';
      expect(description.trim()).toBe(technique.description);

      const links = [...card.querySelectorAll('.technique__sources a')] as HTMLAnchorElement[];
      expect(links.map((link) => link.getAttribute('href'))).toEqual(
        technique.references.map((refId) => data.references[refId].url),
      );
      expect(links.map((link) => link.textContent?.trim())).toEqual(
        technique.references.map((refId) => data.references[refId].shortCitation),
      );
    });
  });

  it('explains the Beyond Expert rating in its own section', () => {
    // the marker for a valid puzzle the technique set cannot finish is
    // explained here — with the techniques it is measured against — not on
    // the board's difficulty row
    const root = rendered();

    const label = root.querySelector('.beyond__label');
    expect(label?.textContent?.trim()).toBe(data.beyondExpert.label);

    const blurb = root.querySelector('.beyond__blurb');
    expect(blurb?.textContent?.trim()).toBe(data.beyondExpert.blurb);

    // after every technique family, before the sources
    const beyond = root.querySelector('.beyond');
    const families = [...root.querySelectorAll('.family')];
    const lastFamily = families[families.length - 1];
    const sources = root.querySelector('.sources');
    // compareDocumentPosition(X) returns FOLLOWING when X comes after the
    // receiver: the last family precedes beyond, and beyond precedes sources
    expect(lastFamily.compareDocumentPosition(beyond!)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(beyond?.compareDocumentPosition(sources!)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });

  it('lists every cited work with its license note', () => {
    const root = rendered();
    const sources = Object.values(data.references);
    const entries = [...root.querySelectorAll('.sources__entry')];

    expect(entries).toHaveLength(sources.length);
    entries.forEach((entry, index) => {
      expect(entry.textContent).toContain(sources[index].title);
      expect(entry.textContent).toContain(sources[index].license);
      expect(entry.querySelector('a')?.getAttribute('href')).toBe(sources[index].url);
    });
  });

  it('closes the overlay from the close button and on Escape', () => {
    const overlay = TestBed.inject(StrategiesOverlay);
    const fixture = TestBed.createComponent(StrategyGuideComponent);
    fixture.detectChanges();

    overlay.open();
    (fixture.nativeElement as HTMLElement)
      .querySelector<HTMLButtonElement>('.guide__close')
      ?.click();
    expect(overlay.visible()).toBe(false);

    overlay.open();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(overlay.visible()).toBe(false);
  });

  it('pins the shape of the strategies data file', () => {
    // The component trusts this file's structure (a single `as unknown as`
    // cast): keep it honest — unique ids, resolvable family/reference ids,
    // citable references, and every rating sitting inside its stated tier.
    const techniqueIds = data.techniques.map((technique) => technique.id);
    expect(new Set(techniqueIds).size).toBe(techniqueIds.length);

    const familyIds = new Set(data.families.map((family) => family.id));
    expect(data.beyondExpert.label).toBeTruthy();
    expect(data.beyondExpert.blurb.length).toBeGreaterThan(0);
    for (const technique of data.techniques) {
      expect(familyIds.has(technique.family)).toBe(true);
      expect(technique.description.length).toBeGreaterThan(0);

      for (const refId of technique.references) {
        const reference = data.references[refId];
        expect(reference).toBeDefined();
        expect(reference.shortCitation).toBeTruthy();
        expect(reference.url).toMatch(/^https?:\/\//);
      }

      const band = data.difficultyScale.tiers.find(
        (tier) => tier.tier === technique.difficulty.tier,
      );
      expect(band).toBeDefined();
      const [low, high] = band?.range ?? [];
      expect(technique.difficulty.rating).toBeGreaterThanOrEqual(low);
      expect(technique.difficulty.rating).toBeLessThanOrEqual(high);
    }
  });
});
