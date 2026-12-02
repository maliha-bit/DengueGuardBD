import { describe, expect, it, vi } from 'vitest';

const recognize = vi.fn(async () => ({ data: { text: 'PLATELET COUNT 95000 /cumm' } }));
const terminate = vi.fn(async () => undefined);

vi.mock('tesseract.js', () => ({
  createWorker: vi.fn(async () => ({ recognize, terminate })),
}));

const renderPromise = Promise.resolve();
let textContentItems: Array<{ str: string }> = [{ str: 'ALT 30 U/L' }];

vi.mock('pdfjs-dist/legacy/build/pdf.mjs', () => ({
  GlobalWorkerOptions: { workerSrc: '' },
  getDocument: vi.fn(() => ({
    promise: Promise.resolve({
      numPages: 1,
      getPage: vi.fn(async () => ({
        getTextContent: vi.fn(async () => ({ items: textContentItems })),
        getViewport: vi.fn(() => ({ width: 10, height: 10 })),
        render: vi.fn(() => ({ promise: renderPromise })),
      })),
    }),
  })),
}));

import { extractPdfText, recognizeImageText } from './ocr';

describe('recognizeImageText', () => {
  it('recognizes text from an image via tesseract.js', async () => {
    const text = await recognizeImageText(new Blob());
    expect(text).toContain('PLATELET COUNT');
  });
});

describe('extractPdfText', () => {
  it('uses the PDF text layer when present', async () => {
    textContentItems = [{ str: 'ALT 30 U/L' }];
    const text = await extractPdfText(new Blob());
    expect(text).toContain('ALT 30 U/L');
  });

  it('falls back to OCR when a page has no text layer', async () => {
    textContentItems = [];
    recognize.mockClear();
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(
      {} as unknown as CanvasRenderingContext2D,
    );
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((callback) => {
      callback(new Blob());
    });
    const text = await extractPdfText(new Blob());
    expect(recognize).toHaveBeenCalled();
    expect(text).toContain('PLATELET COUNT');
  });
});
