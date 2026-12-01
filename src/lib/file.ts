/** Shared file helpers: reading a Blob as a data URL, and sniffing a file's real content
 * type from its first bytes (never trusting the declared Content-Type or extension alone),
 * mirroring backend/app/services/file_sniff.py's three signatures. */

export function readAsDataUrl(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error ?? new Error('read failed'));
    reader.readAsDataURL(file);
  });
}

/** `Blob.prototype.arrayBuffer()` isn't available in every test environment this project
 * runs in, so this goes through the older, universally-supported FileReader API instead. */
export function readAsArrayBuffer(file: Blob): Promise<ArrayBuffer> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as ArrayBuffer);
    reader.onerror = () => reject(reader.error ?? new Error('read failed'));
    reader.readAsArrayBuffer(file);
  });
}

export function sniffContentType(data: ArrayBuffer): string | null {
  const bytes = new Uint8Array(data);
  const startsWith = (signature: number[]) => signature.every((b, i) => bytes[i] === b);
  if (startsWith([0xff, 0xd8, 0xff])) return 'image/jpeg';
  if (startsWith([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'image/png';
  if (startsWith([0x25, 0x50, 0x44, 0x46])) return 'application/pdf';
  return null;
}
