import { createHmac } from "node:crypto";
import { cookies } from "next/headers";
import { safeEqual } from "./tokens";

export const ADMIN_COOKIE = "n3xus_admin";

/**
 * Minimal single-operator protection for the dashboard.
 * When ADMIN_PASSWORD is unset the app runs open in setup/demo mode
 * (the UI shows a warning). Set ADMIN_PASSWORD + SESSION_SECRET in
 * production. This is intentionally not a full user-account system.
 */
export function isAdminConfigured(): boolean {
  return Boolean(process.env.ADMIN_PASSWORD);
}

function sessionValue(): string {
  const secret = process.env.SESSION_SECRET || process.env.ADMIN_PASSWORD || "";
  return createHmac("sha256", secret).update("n3xus-contracts-admin").digest("hex");
}

export function checkPassword(candidate: string): boolean {
  const expected = process.env.ADMIN_PASSWORD;
  if (!expected) return false;
  return safeEqual(candidate, expected);
}

export function adminCookieValue(): string {
  return sessionValue();
}

export async function isAdminAuthed(): Promise<boolean> {
  if (!isAdminConfigured()) return true; // setup/demo mode
  const store = await cookies();
  const value = store.get(ADMIN_COOKIE)?.value;
  return Boolean(value && safeEqual(value, sessionValue()));
}

/**
 * Admin check for API routes: accepts the web cookie OR
 * `Authorization: Bearer <sessionValue>` (the token POST /api/login returns
 * for the mobile app, which cannot rely on cookies).
 */
export async function isAdminRequestAuthed(req: Request): Promise<boolean> {
  if (!isAdminConfigured()) return true; // setup/demo mode
  const auth = req.headers.get("authorization") ?? "";
  const bearer = auth.startsWith("Bearer ") ? auth.slice("Bearer ".length).trim() : "";
  if (bearer && safeEqual(bearer, sessionValue())) return true;
  return isAdminAuthed();
}
