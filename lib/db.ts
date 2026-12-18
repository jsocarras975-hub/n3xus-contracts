import { neon, type NeonQueryFunction } from "@neondatabase/serverless";

let client: NeonQueryFunction<false, false> | null = null;

export function isDbConfigured(): boolean {
  return Boolean(process.env.DATABASE_URL);
}

/**
 * Returns the Neon SQL client, or null when DATABASE_URL is unset.
 * Callers must handle null with a clear setup error instead of crashing,
 * so the app builds and runs in demo/setup mode with no database.
 */
export function getDb(): NeonQueryFunction<false, false> | null {
  const url = process.env.DATABASE_URL;
  if (!url) return null;
  if (!client) client = neon(url);
  return client;
}

export const SETUP_ERROR = {
  error: "setup_required",
  message:
    "DATABASE_URL is not configured. Create a Neon project, run db/schema.sql, and set DATABASE_URL. See README.md.",
} as const;
