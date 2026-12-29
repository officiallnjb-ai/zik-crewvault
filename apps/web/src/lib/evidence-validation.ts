export const MAX_EVIDENCE_FILE_SIZE = 10 * 1024 * 1024;

export function sanitizeEvidenceFilename(name: string): string {
  const base = name.normalize("NFKC").replace(/[^\w.\- ()]/g, "_").slice(0, 120);
  return base && base !== "." && base !== ".." ? base : "evidence-upload";
}

export function hasValidEvidenceSignature(type: string, bytes: Buffer): boolean {
  if (type === "application/pdf") return bytes.subarray(0, 5).toString() === "%PDF-";
  if (type === "image/png") return bytes.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10]));
  if (type === "image/jpeg") return bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  if (type === "image/webp") return bytes.subarray(0, 4).toString() === "RIFF" && bytes.subarray(8, 12).toString() === "WEBP";
  if (type === "text/plain") return !bytes.subarray(0, Math.min(bytes.length, 4096)).includes(0);
  return false;
}
