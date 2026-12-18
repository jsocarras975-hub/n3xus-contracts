import { NextResponse } from "next/server";
import { getDb, SETUP_ERROR } from "@/lib/db";
import { isAdminRequestAuthed } from "@/lib/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Admin: envelope detail with audit timeline and document metadata.
 * Blob URLs are deliberately omitted (private store); pathname/kind/sha only.
 */
export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  if (!(await isAdminRequestAuthed(req))) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const sql = getDb();
  if (!sql) return NextResponse.json(SETUP_ERROR, { status: 503 });
  const { id } = await params;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
    return NextResponse.json({ error: "not_found" }, { status: 404 });
  }

  const envelopes = await sql`
    select e.id, e.title, e.client_name, e.project_name, e.fee_cents, e.currency,
           e.message, e.status, e.expires_at, e.completed_at, e.created_at, e.updated_at,
           s.name as signer_name, s.email as signer_email, s.status as signer_status,
           s.viewed_at as signer_viewed_at, s.signed_at as signer_signed_at,
           s.consent_at as signer_consent_at
    from envelopes e
    left join signers s on s.envelope_id = e.id
    where e.id = ${id}
    limit 1`;
  const e = envelopes[0];
  if (!e) return NextResponse.json({ error: "not_found" }, { status: 404 });

  const audit = await sql`
    select event, ip_address, user_agent, document_sha256, metadata, created_at
    from audit_events where envelope_id = ${id} order by created_at asc`;
  const documents = await sql`
    select kind, blob_pathname, sha256, size_bytes, created_at
    from documents where envelope_id = ${id} order by created_at asc`;

  return NextResponse.json({
    envelope: {
      id: e.id,
      title: e.title,
      clientName: e.client_name,
      projectName: e.project_name,
      feeCents: e.fee_cents,
      currency: e.currency,
      message: e.message,
      status: e.status,
      expiresAt: e.expires_at,
      completedAt: e.completed_at,
      createdAt: e.created_at,
      updatedAt: e.updated_at,
      signerName: e.signer_name,
      signerEmail: e.signer_email,
      signerStatus: e.signer_status,
      signerViewedAt: e.signer_viewed_at,
      signerSignedAt: e.signer_signed_at,
      signerConsentAt: e.signer_consent_at,
    },
    auditEvents: audit.map((a) => ({
      event: a.event,
      ipAddress: a.ip_address,
      userAgent: a.user_agent,
      documentSha256: a.document_sha256,
      metadata: a.metadata,
      createdAt: a.created_at,
    })),
    documents: documents.map((d) => ({
      kind: d.kind,
      blobPathname: d.blob_pathname,
      sha256: d.sha256,
      sizeBytes: d.size_bytes,
      createdAt: d.created_at,
    })),
  });
}
