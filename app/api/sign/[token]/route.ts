import { NextResponse } from "next/server";
import { getDb, SETUP_ERROR } from "@/lib/db";
import { findByToken, getOriginalDocument, tokenProblem } from "@/lib/envelopes";
import { writeAuditEvent } from "@/lib/audit";
import { agreementParagraphs, CONSENT_TEXT, CONSENT_TEXT_VERSION } from "@/lib/contract";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  req: Request,
  { params }: { params: Promise<{ token: string }> },
) {
  const sql = getDb();
  if (!sql) return NextResponse.json(SETUP_ERROR, { status: 503 });
  const { token } = await params;
  const ctx = await findByToken(token);
  const problem = tokenProblem(ctx);
  if (problem || !ctx) {
    const status = problem === "not_found" ? 404 : 410;
    return NextResponse.json({ error: problem ?? "not_found" }, { status });
  }

  // Record the view once per signer; repeat opens still return the document.
  if (ctx.signerStatus === "pending") {
    await sql`
      update signers set status = 'viewed', viewed_at = now() where id = ${ctx.signerId}`;
    await sql`
      update envelopes set status = 'viewed', updated_at = now()
      where id = ${ctx.envelopeId} and status = 'sent'`;
    await writeAuditEvent({
      envelopeId: ctx.envelopeId,
      signerId: ctx.signerId,
      event: "viewed",
      req,
    });
  }

  const original = await getOriginalDocument(ctx.envelopeId);
  const isUploaded = Boolean(original?.isUploaded);

  return NextResponse.json({
    envelopeId: ctx.envelopeId,
    documentType: isUploaded ? "uploaded" : "built-in",
    title: ctx.title,
    clientName: ctx.clientName,
    projectName: ctx.projectName,
    feeCents: ctx.feeCents,
    currency: ctx.currency,
    signerName: ctx.signerName,
    signerEmail: ctx.signerEmail,
    expiresAt: ctx.expiresAt,
    // Uploaded documents are viewed via GET /api/sign/<token>/document.
    paragraphs: isUploaded
      ? []
      : agreementParagraphs({
          clientName: ctx.clientName,
          projectName: ctx.projectName,
          feeCents: ctx.feeCents,
          currency: ctx.currency,
          envelopeId: ctx.envelopeId,
        }),
    consentText: CONSENT_TEXT,
    consentTextVersion: CONSENT_TEXT_VERSION,
  });
}
