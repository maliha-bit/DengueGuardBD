import { describe, expect, it } from 'vitest';
import { validateReportFile } from './reportValueUtils';

const PNG_BYTES = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);

describe('validateReportFile', () => {
  it('accepts a real PNG', async () => {
    const file = new File([PNG_BYTES], 'ok.png', { type: 'image/png' });
    expect(await validateReportFile(file)).toBeNull();
  });

  it('rejects a fake .jpg (wrong content, right extension and declared type)', async () => {
    const file = new File(['just plain text'], 'fake.jpg', { type: 'image/jpeg' });
    expect(await validateReportFile(file)).toBe('type');
  });

  it('rejects a file over 10 MB', async () => {
    const big = new File([new Uint8Array(11 * 1024 * 1024)], 'big.png', { type: 'image/png' });
    expect(await validateReportFile(big)).toBe('size');
  });
});
