import { NextResponse } from "next/server";
import { getDb, SETUP_ERROR } from "@/lib/db";
import { findByToken, getOriginalDocument, getSignerFields, tokenProblem } from "@/lib/envelopes";
import { clientIp, writeAuditEvent } from "@/lib/audit";
import { sendEmail } from "@/lib/email";
import { buildAgreementPdf, stampSignedPdf, stampUploadedPdf } from "@/lib/pdf";
import { fetchPdf, storePdf } from "@/lib/storage";
import { sha256Hex } from "@/lib/tokens";
import { CONSENT_TEXT_VERSION } from "@/lib/contract";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface CompleteBody {
  consent?: boolean;
  signerName?: string;
  signaturePngDataUrl?: string;
  initials?: string;
  date?: string;
}

export async function POST(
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

  let body: CompleteBody;
  try {
    body = (await req.json()) as CompleteBody;
  } catch {
    return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  }

  const signerName = body.signerName?.trim() || ctx.signerName;
  const initials = body.initials?.trim().toUpperCase();
  const date = body.date?.trim();
  const signature = body.signaturePngDataUrl ?? "";

  if (body.consent !== true) {
    return NextResponse.json(
      { error: "consent_required", message: "Electronic signing consent is required." },
      { status: 400 },
    );
  }
  if (!signature.startsWith("data:image/png;base64,") || signature.length < 200) {
    return NextResponse.json(
      { error: "signature_required", message: "Draw or type your signature first." },
      { status: 400 },
    );
  }
  if (signature.length > 2_000_000) {
    return NextResponse.json({ error: "signature_too_large" }, { status: 413 });
  }
  if (!initials || initials.length > 6 || !date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return NextResponse.json(
      { error: "validation", message: "Initials and a valid date are required." },
      { status: 400 },
    );
  }

  const signedAt = new Date();
  const originalDoc = await getOriginalDocument(ctx.envelopeId);
  const isUploaded = Boolean(originalDoc?.isUploaded);

  let originalSha256: string;
  let finalBytes: Uint8Array;
  const stampInput = (sha: string) => ({
    signaturePngDataUrl: signature,
    signerName,
    initials,
    date,
    audit: {
      envelopeId: ctx.envelopeId,
      signerEmail: ctx.signerEmail,
      signedAtIso: signedAt.toISOString(),
      ipAddress: clientIp(req),
      userAgent: req.headers.get("user-agent"),
      consentTextVersion: CONSENT_TEXT_VERSION,
      originalSha256: sha,
    },
  });

  if (isUploaded) {
    const originalBytes = originalDoc?.blobPathname
      ? await fetchPdf(originalDoc.blobPathname).catch((err) => {
          console.error("[storage] original fetch failed", err);
          return null;
        })
      : null;
    if (!originalBytes) {
      return NextResponse.json(
        {
          error: "document_unavailable",
          message: "The document could not be loaded for signing. Try again shortly.",
        },
        { status: 502 },
      );
    }
    originalSha256 = sha256Hex(originalBytes);
    const fields = await getSignerFields(ctx.envelopeId, ctx.signerId);
    finalBytes = await stampUploadedPdf(originalBytes, fields, stampInput(originalSha256));
  } else {
    const original = await buildAgreementPdf({
      clientName: ctx.clientName,
      projectName: ctx.projectName,
      feeCents: ctx.feeCents,
      currency: ctx.currency,
      envelopeId: ctx.envelopeId,
    });
    originalSha256 = sha256Hex(original.bytes);
    finalBytes = await stampSignedPdf(
      original.bytes,
      original.signatureLineY,
      stampInput(originalSha256),
    );
  }
  const finalSha256 = sha256Hex(finalBytes);
  const stored = await storePdf(`envelopes/${ctx.envelopeId}/signed.pdf`, finalBytes).catch(
    (err) => {
      console.error("[storage] signed upload failed", err);
      return null;
    },
  );

  await sql`
    insert into documents (envelope_id, kind, blob_url, blob_pathname, sha256, size_bytes)
    values (${ctx.envelopeId}, 'signed', ${stored?.url ?? null}, ${stored?.pathname ?? null},
            ${finalSha256}, ${finalBytes.length})`;
  await sql`
    update fields set completed_at = now(),
      value = case type
        when 'initials' then ${initials}
        when 'date' then ${date}
        when 'signature' then 'signed'
        else value end
    where envelope_id = ${ctx.envelopeId} and signer_id = ${ctx.signerId}`;
  await sql`
    update signers set status = 'signed', signed_at = ${signedAt.toISOString()},
      consent_at = ${signedAt.toISOString()}, consent_text_version = ${CONSENT_TEXT_VERSION}
    where id = ${ctx.signerId}`;
  await sql`
    update envelopes set status = 'signed', completed_at = ${signedAt.toISOString()},
      updated_at = now()
    where id = ${ctx.envelopeId}`;
  await sql`
    update signing_tokens set used_at = ${signedAt.toISOString()} where id = ${ctx.tokenId}`;

  await writeAuditEvent({
    envelopeId: ctx.envelopeId,
    signerId: ctx.signerId,
    event: "consented",
    req,
    documentSha256: originalSha256,
    metadata: { consentTextVersion: CONSENT_TEXT_VERSION },
  });
  await writeAuditEvent({
    envelopeId: ctx.envelopeId,
    signerId: ctx.signerId,
    event: "signed",
    req,
    documentSha256: finalSha256,
  });
  await writeAuditEvent({
    envelopeId: ctx.envelopeId,
    signerId: ctx.signerId,
    event: "completed",
    req,
    documentSha256: finalSha256,
    metadata: { originalSha256, storedInBlob: Boolean(stored) },
  });

  const filename = `N3xUs-Agreement-${ctx.projectName.replace(/[^a-z0-9]+/gi, "-")}-signed.pdf`;
  const attachment = {
    filename,
    contentBase64: Buffer.from(finalBytes).toString("base64"),
  };
  const summaryText = [
    `The ${isUploaded ? "document" : "N3xUs services agreement"} for ${ctx.projectName} has been signed by ${signerName} (${ctx.signerEmail}).`,
    `Signed at (UTC): ${signedAt.toISOString()}`,
    `Envelope ID: ${ctx.envelopeId}`,
    `Original SHA-256: ${originalSha256}`,
    `Final signed SHA-256: ${finalSha256}`,
    "The signed PDF with its audit certificate page is attached.",
  ].join("\n");

  const signerEmailResult = await sendEmail({
    to: ctx.signerEmail,
    subject: `Signed: ${ctx.title}`,
    text: summaryText,
    html: `<p>${summaryText.replace(/\n/g, "<br>")}</p>`,
    attachments: [attachment],
  });
  const adminEmail = process.env.ADMIN_EMAIL;
  const adminEmailResult = adminEmail
    ? await sendEmail({
        to: adminEmail,
        subject: `Completed: ${ctx.title}`,
        text: summaryText,
        html: `<p>${summaryText.replace(/\n/g, "<br>")}</p>`,
        attachments: [attachment],
      })
    : { sent: false, reason: "admin_email_not_configured" };

  return NextResponse.json({
    ok: true,
    envelopeId: ctx.envelopeId,
    signedAt: signedAt.toISOString(),
    originalSha256,
    finalSha256,
    storedInBlob: Boolean(stored),
    emailToSigner: signerEmailResult.sent,
    emailToAdmin: adminEmailResult.sent,
    // When Blob is not configured the client downloads the PDF from here.
    pdfBase64: stored ? null : attachment.contentBase64,
    filename,
  });
}
