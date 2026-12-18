export interface StoredFile {
  url: string;
  pathname: string;
}

export function isStorageConfigured(): boolean {
  return Boolean(process.env.BLOB_READ_WRITE_TOKEN);
}

/**
 * Store a PDF in private Vercel Blob. Returns null when Blob is not
 * configured so callers can fall back to returning the PDF directly
 * instead of crashing.
 */
export async function storePdf(
  pathname: string,
  bytes: Uint8Array,
): Promise<StoredFile | null> {
  if (!isStorageConfigured()) return null;
  const { put } = await import("@vercel/blob");
  const result = await put(pathname, Buffer.from(bytes), {
    access: "private",
    contentType: "application/pdf",
    addRandomSuffix: false,
    allowOverwrite: true,
  });
  return { url: result.url, pathname: result.pathname };
}

/**
 * Fetch a private Blob PDF by pathname. Returns null when Blob is not
 * configured or the blob does not exist. Uploaded originals are capped at
 * 4 MB, so buffering the bytes is fine.
 */
export async function fetchPdf(pathname: string): Promise<Uint8Array | null> {
  if (!isStorageConfigured()) return null;
  const { get } = await import("@vercel/blob");
  const result = await get(pathname, { access: "private" });
  if (!result || result.statusCode !== 200 || !result.stream) return null;
  return new Uint8Array(await new Response(result.stream).arrayBuffer());
}
