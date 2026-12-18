import { getDb } from "./db";

export type AuditEventName =
  | "created"
  | "sent"
  | "viewed"
  | "consented"
  | "signed"
  | "completed"
  | "declined"
  | "expired"
  | "voided"
  | "reminder_sent";

/** Server-captured client IP. On Vercel the first x-forwarded-for entry is the client. */
export function clientIp(req: Request): string | null {
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0]?.trim() || null;
  return req.headers.get("x-real-ip");
}

export async function writeAuditEvent(input: {
  envelopeId: string;
  signerId?: string | null;
  event: AuditEventName;
  req?: Request;
  documentSha256?: string | null;
  metadata?: Record<string, unknown>;
}): Promise<void> {
  const sql = getDb();
  if (!sql) return;
  await sql`
    insert into audit_events (envelope_id, signer_id, event, ip_address, user_agent, document_sha256, metadata)
    values (
      ${input.envelopeId},
      ${input.signerId ?? null},
      ${input.event},
      ${input.req ? clientIp(input.req) : null},
      ${input.req?.headers.get("user-agent") ?? null},
      ${input.documentSha256 ?? null},
      ${JSON.stringify(input.metadata ?? {})}::jsonb
    )`;
}
