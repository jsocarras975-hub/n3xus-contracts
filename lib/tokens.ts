import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

/** Generate a URL-safe signing token. The raw token only ever lives in the emailed link. */
export function generateToken(): string {
  return randomBytes(32).toString("base64url");
}

/** SHA-256 hex hash. Only this hash is stored in signing_tokens. */
export function hashToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

export function sha256Hex(data: Uint8Array | string): string {
  return createHash("sha256").update(data).digest("hex");
}

export function safeEqual(a: string, b: string): boolean {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  return ba.length === bb.length && timingSafeEqual(ba, bb);
}
