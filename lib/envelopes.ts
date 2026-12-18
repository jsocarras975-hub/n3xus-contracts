import { getDb } from "./db";
import { hashToken } from "./tokens";

export interface SigningContext {
  envelopeId: string;
  title: string;
  clientName: string;
  projectName: string;
  feeCents: number;
  currency: string;
  status: string;
  expiresAt: string;
  signerId: string;
  signerName: string;
  signerEmail: string;
  signerStatus: string;
  tokenId: string;
  tokenUsedAt: string | null;
  tokenRevokedAt: string | null;
}

/** Look up an envelope+signer by raw signing token (hashed before query). */
export async function findByToken(token: string): Promise<SigningContext | null> {
  const sql = getDb();
  if (!sql) return null;
  const rows = await sql`
    select
      e.id as envelope_id, e.title, e.client_name, e.project_name,
      e.fee_cents, e.currency, e.status, e.expires_at,
      s.id as signer_id, s.name as signer_name, s.email as signer_email,
      s.status as signer_status,
      t.id as token_id, t.used_at as token_used_at, t.revoked_at as token_revoked_at
    from signing_tokens t
    join envelopes e on e.id = t.envelope_id
    join signers s on s.id = t.signer_id
    where t.token_hash = ${hashToken(token)}
    limit 1`;
  const r = rows[0];
  if (!r) return null;
  return {
    envelopeId: r.envelope_id,
    title: r.title,
    clientName: r.client_name,
    projectName: r.project_name,
    feeCents: r.fee_cents,
    currency: r.currency,
    status: r.status,
    expiresAt: new Date(r.expires_at).toISOString(),
    signerId: r.signer_id,
    signerName: r.signer_name,
    signerEmail: r.signer_email,
    signerStatus: r.signer_status,
    tokenId: r.token_id,
    tokenUsedAt: r.token_used_at ? new Date(r.token_used_at).toISOString() : null,
    tokenRevokedAt: r.token_revoked_at ? new Date(r.token_revoked_at).toISOString() : null,
  };
}

export type TokenProblem =
  | "not_found"
  | "revoked"
  | "already_signed"
  | "expired"
  | "voided"
  | "declined";

export function tokenProblem(ctx: SigningContext | null): TokenProblem | null {
  if (!ctx) return "not_found";
  if (ctx.tokenRevokedAt) return "revoked";
  if (ctx.status === "voided") return "voided";
  if (ctx.status === "declined") return "declined";
  if (ctx.status === "signed" || ctx.tokenUsedAt) return "already_signed";
  if (new Date(ctx.expiresAt).getTime() < Date.now() || ctx.status === "expired") {
    return "expired";
  }
  return null;
}
