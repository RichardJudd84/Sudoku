import { ComponentFixture, TestBed } from '@angular/core/testing';

import { HintControlComponent } from './hint-control';

describe('HintControlComponent', () => {
  let component: HintControlComponent;
  let fixture: ComponentFixture<HintControlComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [HintControlComponent],
    }).compileComponents();

    fixture = TestBed.createComponent(HintControlComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    await fixture.whenStable();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
    expect(fixture.nativeElement.querySelector('button')).toBeTruthy();
  });

  // the view binds (click) on this host, so what matters is that the button press
  // reaches the host exactly once (the hint must not toggle twice per press)
  it('bubbles one click to its host when the lightbulb button is pressed', () => {
    const host = fixture.nativeElement as HTMLElement;
    const clicked = vi.fn();
    host.addEventListener('click', clicked);

    (host.querySelector('button') as HTMLButtonElement).click();

    expect(clicked).toHaveBeenCalledTimes(1);
  });
});