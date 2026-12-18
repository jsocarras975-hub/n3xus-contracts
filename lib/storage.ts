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
