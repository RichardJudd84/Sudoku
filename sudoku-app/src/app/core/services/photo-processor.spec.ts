import { PhotoProcessor } from './photo-processor';

/** jsdom has no `Blob.arrayBuffer()` (gotcha 7) and no canvas, so the file
 *  double supplies the read APIs the pass-through path uses, and the render
 *  fallback is spied on instead of run. */
function photoFile(bytes: Uint8Array<ArrayBuffer>, type = 'image/jpeg'): File {
  const file = new File([bytes], 'photo.jpg', { type });
  const bufferOf = (part: Uint8Array): Promise<ArrayBuffer> =>
    Promise.resolve(part.slice().buffer as ArrayBuffer);
  Object.assign(file, {
    arrayBuffer: () => bufferOf(bytes),
    slice: (start: number, end: number) => ({
      arrayBuffer: () => bufferOf(bytes.slice(start, end)),
    }),
  });
  return file;
}

describe('PhotoProcessor.capture', () => {
  const processor = new PhotoProcessor();
  const image = (width: number, height: number) =>
    ({ naturalWidth: width, naturalHeight: height }) as HTMLImageElement;
  /** A JPEG's first bytes: the SOI marker the sniff looks for. */
  const jpeg = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);

  afterEach(() => vi.restoreAllMocks());

  it('passes an unrotated JPEG through as the original bytes', async () => {
    const result = await processor.capture(photoFile(jpeg), image(3024, 4032), 0);
    expect(result).toEqual(jpeg);
  });

  it('renders instead when the photo is rotated', async () => {
    const render = vi.spyOn(processor, 'render').mockResolvedValue(Uint8Array.from([9]));
    await processor.capture(photoFile(jpeg), image(3024, 4032), 1);
    expect(render).toHaveBeenCalledTimes(1);
  });

  it('renders instead when the file is not a JPEG', async () => {
    const render = vi.spyOn(processor, 'render').mockResolvedValue(Uint8Array.from([9]));
    const png = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    await processor.capture(photoFile(png, 'image/png'), image(3024, 4032), 0);
    expect(render).toHaveBeenCalledTimes(1);
  });

  it('renders instead when the photo exceeds the direct-scan pixel ceiling', async () => {
    const render = vi.spyOn(processor, 'render').mockResolvedValue(Uint8Array.from([9]));
    await processor.capture(photoFile(jpeg), image(8000, 8000), 0);
    expect(render).toHaveBeenCalledTimes(1);
  });
});
