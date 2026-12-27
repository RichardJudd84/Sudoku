import {
  applyWholePhotoTransform,
  cssTransform,
  fitScale,
  rotatedSize,
  viewTransform,
} from './photo-transform';

describe('photo-transform', () => {
  it('swaps width and height for odd quarter turns', () => {
    expect(rotatedSize(4000, 3000, 0)).toEqual({ width: 4000, height: 3000 });
    expect(rotatedSize(4000, 3000, 1)).toEqual({ width: 3000, height: 4000 });
    expect(rotatedSize(4000, 3000, 3)).toEqual({ width: 3000, height: 4000 });
  });

  it('fits the rotated image inside the stage square', () => {
    expect(fitScale(4000, 3000, 0, 100)).toBeCloseTo(0.025); // 100 / 4000
    expect(fitScale(4000, 3000, 1, 100)).toBeCloseTo(0.025); // rotated box is 3000x4000
  });

  it('describes the preview as one CSS transform chain', () => {
    const t = viewTransform({ width: 100, height: 50 }, 1, 200);
    // the rotated box is 50x100, fitted to the 200 px stage at 2
    expect(t).toEqual({ k: 2, radians: Math.PI / 2, tx: 100, ty: 100, hw: 50, hh: 25 });
    expect(cssTransform(t)).toBe(
      'translate(100px, 100px) rotate(90deg) scale(2) translate(-50px, -25px)',
    );
  });

  it('draws the whole photo centred and fitted, rotated by the quarter turn', () => {
    const calls: string[] = [];
    const ctx = {
      translate: (x: number, y: number) => calls.push(`translate(${x},${y})`),
      scale: (x: number, y: number) => calls.push(`scale(${x},${y})`),
      rotate: (r: number) => calls.push(`rotate(${r})`),
    } as unknown as CanvasRenderingContext2D;

    applyWholePhotoTransform(ctx, { width: 100, height: 50 }, 1, 400);

    // the long side (100) fits the 400 px output square at 4, whatever the turn
    expect(calls).toEqual([
      'translate(200,200)',
      `rotate(${Math.PI / 2})`,
      'scale(4,4)',
      'translate(-50,-25)',
    ]);
  });
});
