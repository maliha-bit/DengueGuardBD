/** In-browser report reading (FR43): OCR for JPG/PNG photos via tesseract.js, and PDF text
 * extraction via pdf.js, falling back to render-then-OCR for a PDF page with no text layer
 * (a scanned PDF). Everything here only ever produces text for `reportParsing.ts` to parse
 * into form fields the user must still review before saving — nothing is read directly into
 * a saved value. */
// Type-only: erased at build time, so it never pulls pdfjs-dist into the static bundle.
import type * as PdfjsLib from 'pdfjs-dist/legacy/build/pdf.mjs';
import { readAsArrayBuffer, sniffContentType } from './file';

// Loaded dynamically (like tesseract.js below) so pdf.js's ~1 MB only ships to someone who
// actually scans a PDF, not to every visitor of the page that can scan a JPG/PNG.
// The legacy build (not the default browser-only entry) also runs cleanly under Node-based
// test runners (Vitest), avoiding a console warning with no production behaviour difference.
let pdfjsPromise: Promise<typeof PdfjsLib> | null = null;
function loadPdfjs(): Promise<typeof PdfjsLib> {
  pdfjsPromise ??= Promise.all([
    import('pdfjs-dist/legacy/build/pdf.mjs'),
    import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'),
  ]).then(([pdfjsLib, { default: workerUrl }]) => {
    pdfjsLib.GlobalWorkerOptions.workerSrc = workerUrl;
    return pdfjsLib;
  });
  return pdfjsPromise;
}

export async function recognizeImageText(file: Blob): Promise<string> {
  const { createWorker } = await import('tesseract.js');
  const worker = await createWorker('eng');
  try {
    const { data } = await worker.recognize(file);
    return data.text;
  } finally {
    await worker.terminate();
  }
}

async function renderPageToBlob(page: PdfjsLib.PDFPageProxy): Promise<Blob> {
  const viewport = page.getViewport({ scale: 2 });
  const canvas = document.createElement('canvas');
  canvas.width = viewport.width;
  canvas.height = viewport.height;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('canvas 2d context unavailable');
  await page.render({ canvas, canvasContext: context, viewport }).promise;
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('toBlob failed'))), 'image/png');
  });
}

export async function extractPdfText(file: Blob): Promise<string> {
  const pdfjsLib = await loadPdfjs();
  const data = await readAsArrayBuffer(file);
  const pdf = await pdfjsLib.getDocument({ data }).promise;
  const pages: string[] = [];
  for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber++) {
    const page = await pdf.getPage(pageNumber);
    const content = await page.getTextContent();
    const text = content.items.map((item) => ('str' in item ? item.str : '')).join(' ').trim();
    if (text.length > 0) {
      pages.push(text);
    } else {
      const imageBlob = await renderPageToBlob(page);
      pages.push(await recognizeImageText(imageBlob));
    }
  }
  return pages.join('\n');
}

/** Dispatches by the file's sniffed content type (never the declared type or extension). */
export async function extractReportText(file: File): Promise<string> {
  const contentType = sniffContentType(await readAsArrayBuffer(file.slice(0, 8)));
  if (contentType === 'application/pdf') return extractPdfText(file);
  return recognizeImageText(file);
}
