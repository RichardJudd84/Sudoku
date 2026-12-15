import {
  applyViewTransform,
  clampOffsets,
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

  it('describes the view as one CSS transform chain', () => {
    const t = viewTransform(
      { width: 100, height: 50 },
      { zoom: 2, offsetX: 10, offsetY: -5, turn: 1 },
      200,
    );
    // rotated box 50x100 fits a 200 stage at 2, times the zoom of 2 = 4
    expect(t).toEqual({ k: 4, radians: Math.PI / 2, tx: 110, ty: 95, hw: 50, hh: 25 });
    expect(cssTransform(t)).toBe(
      'translate(110px, 95px) rotate(90deg) scale(4) translate(-50px, -25px)',
    );
  });

  it('applies the same chain to a canvas, scaled to the output square', () => {
    const calls: string[] = [];
    const ctx = {
      translate: (x: number, y: number) => calls.push(`translate(${x},${y})`),
      scale: (x: number, y: number) => calls.push(`scale(${x},${y})`),
      rotate: (r: number) => calls.push(`rotate(${r})`),
    } as unknown as CanvasRenderingContext2D;

    applyViewTransform(
      ctx,
      viewTransform({ width: 100, height: 100 }, { zoom: 1, offsetX: 0, offsetY: 0, turn: 0 }, 200),
      200,
      400,
    );

    expect(calls).toEqual([
      'translate(200,200)',
      'scale(2,2)',
      'translate(-100,-100)',
      'translate(100,100)',
      'rotate(0)',
      'scale(2,2)',
      'translate(-50,-50)',
    ]);
  });

  it('keeps a letterboxed photo centred and clamps a zoomed one to the stage', () => {
    const image = { width: 100, height: 50 };
    const fitted = { zoom: 1, offsetX: 30, offsetY: 30, turn: 0 as const };
    expect(clampOffsets(fitted, image, 200)).toEqual({ ...fitted, offsetX: 0, offsetY: 0 });

    const zoomed = { zoom: 2, offsetX: 0, offsetY: 0, turn: 0 as const };
    const square = { width: 100, height: 100 };
    // fit 2 times zoom 2 = 4: the 100px photo covers 400px in a 200 stage
    expect(clampOffsets({ ...zoomed, offsetX: 999, offsetY: 999 }, square, 200)).toEqual({
      ...zoomed,
      offsetX: 100,
      offsetY: 100,
    });
    expect(clampOffsets({ ...zoomed, offsetX: 10, offsetY: -10 }, square, 200)).toEqual({
      ...zoomed,
      offsetX: 10,
      offsetY: -10,
    });
  });
});