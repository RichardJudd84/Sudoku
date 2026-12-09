import { ComponentFixture, TestBed } from '@angular/core/testing';

import { ScanControlComponent } from './scan-control';

describe('ScanControlComponent', () => {
  let component: ScanControlComponent;
  let fixture: ComponentFixture<ScanControlComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ScanControlComponent],
    }).compileComponents();

    fixture = TestBed.createComponent(ScanControlComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    await fixture.whenStable();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
    expect(fixture.nativeElement.querySelector('button')).toBeTruthy();
  });

  // the view binds (click) on this host, so what matters is that the button press
  // reaches the host exactly once (the picker must not open twice per press)
  it('bubbles one click to its host when the camera button is pressed', () => {
    const host = fixture.nativeElement as HTMLElement;
    const clicked = vi.fn();
    host.addEventListener('click', clicked);

    (host.querySelector('button') as HTMLButtonElement).click();

    expect(clicked).toHaveBeenCalledTimes(1);
  });
});
