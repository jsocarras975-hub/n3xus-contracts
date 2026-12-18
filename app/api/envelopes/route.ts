import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { getDb, SETUP_ERROR } from "@/lib/db";
import { generateToken, hashToken, sha256Hex } from "@/lib/tokens";
import { writeAuditEvent } from "@/lib/audit";
import { appUrl, sendEmail } from "@/lib/email";
import { buildAgreementPdf } from "@/lib/pdf";
import { storePdf } from "@/lib/storage";
import { isAdminAuthed } from "@/lib/admin";
import { formatFee } from "@/lib/contract";

export const runtime = "nodejs";

function esc(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

interface CreateBody {
  clientName?: string;
  clientEmail?: string;
  projectName?: string;
  feeDollars?: number;
  expiryDays?: number;
  message?: string;
}

export async function POST(req: Request) {
  if (!(await isAdminAuthed())) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const sql = getDb();
  if (!sql) return NextResponse.json(SETUP_ERROR, { status: 503 });

  let body: CreateBody;
  try {
    body = (await req.json()) as CreateBody;
  } catch {
    return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  }

  const clientName = body.clientName?.trim();
  const clientEmail = body.clientEmail?.trim().toLowerCase();
  const projectName = body.projectName?.trim();
  const feeDollars = Number(body.feeDollars);
  const expiryDays = Math.min(60, Math.max(1, Number(body.expiryDays) || 14));

  if (!clientName || !projectName || !clientEmail || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(clientEmail)) {
    return NextResponse.json(
      { error: "validation", message: "Client name, a valid client email, and project name are required." },
      { status: 400 },
    );
  }
  if (!Number.isFinite(feeDollars) || feeDollars < 0) {
    return NextResponse.json(
      { error: "validation", message: "Fee must be a number of dollars, zero or more." },
      { status: 400 },
    );
  }

  const envelopeId = randomUUID();
  const signerId = randomUUID();
  const feeCents = Math.round(feeDollars * 100);
  const expiresAt = new Date(Date.now() + expiryDays * 24 * 60 * 60 * 1000);
  const title = `N3xUs Services Agreement - ${projectName}`;

  const original = await buildAgreementPdf({
    clientName,
    projectName,
    feeCents,
    currency: "USD",
    envelopeId,
  });
  const originalSha256 = sha256Hex(original.bytes);
  const stored = await storePdf(`envelopes/${envelopeId}/original.pdf`, original.bytes).catch(
    (err) => {
      console.error("[storage] original upload failed", err);
      return null;
    },
  );

  const token = generateToken();

  // Sequential inserts with app-generated IDs. TODO: wrap in a transaction
  // (Neon HTTP driver transaction) before multi-signer support.
  await sql`
    insert into envelopes (id, title, client_name, project_name, fee_cents, message, status, expires_at)
    values (${envelopeId}, ${title}, ${clientName}, ${projectName}, ${feeCents},
            ${body.message?.trim() || null}, 'sent', ${expiresAt.toISOString()})`;
  await sql`
    insert into signers (id, envelope_id, name, email)
    values (${signerId}, ${envelopeId}, ${clientName}, ${clientEmail})`;
  await sql`
    insert into fields (envelope_id, signer_id, type, label, page, x, y, width, height)
    values
      (${envelopeId}, ${signerId}, 'signature', 'Client signature', 1, 0.08, 0.78, 0.44, 0.07),
      (${envelopeId}, ${signerId}, 'initials', 'Initials', 1, 0.59, 0.78, 0.11, 0.07),
      (${envelopeId}, ${signerId}, 'date', 'Date', 1, 0.75, 0.78, 0.17, 0.07)`;
  await sql`
    insert into documents (envelope_id, kind, blob_url, blob_pathname, sha256, size_bytes)
    values (${envelopeId}, 'original', ${stored?.url ?? null}, ${stored?.pathname ?? null},
            ${originalSha256}, ${original.bytes.length})`;
  await sql`
    insert into signing_tokens (envelope_id, signer_id, token_hash, expires_at)
    values (${envelopeId}, ${signerId}, ${hashToken(token)}, ${expiresAt.toISOString()})`;

  await writeAuditEvent({
    envelopeId,
    signerId,
    event: "created",
    req,
    documentSha256: originalSha256,
  });

  const signingLink = `${appUrl()}/sign/${token}`;
  const email = await sendEmail({
    to: clientEmail,
    subject: `Please sign: ${title}`,
    text: [
      `Hi ${clientName},`,
      "",
      `N3xUs Konc3pt'z sent you a services agreement for ${projectName} (${formatFee(feeCents)}).`,
      body.message?.trim() ? `\n${body.message.trim()}\n` : "",
      `Review and sign here: ${signingLink}`,
      `This link expires on ${expiresAt.toUTCString()}.`,
      "",
      "If you did not expect this, you can ignore this email.",
    ].join("\n"),
    html: `<p>Hi ${esc(clientName)},</p>
<p>N3xUs Konc3pt'z sent you a services agreement for <strong>${esc(projectName)}</strong> (${formatFee(feeCents)}).</p>
${body.message?.trim() ? `<p>${esc(body.message.trim())}</p>` : ""}
<p><a href="${signingLink}">Review and sign the agreement</a></p>
<p>This link expires on ${expiresAt.toUTCString()}. If you did not expect this, you can ignore this email.</p>`,
  });

  await writeAuditEvent({
    envelopeId,
    signerId,
    event: "sent",
    req,
    documentSha256: originalSha256,
    metadata: { emailSent: email.sent, emailReason: email.reason ?? null },
  });

  return NextResponse.json(
    {
      envelopeId,
      status: "sent",
      expiresAt: expiresAt.toISOString(),
      signingLink,
      emailSent: email.sent,
      emailReason: email.reason ?? null,
      originalSha256,
      storedInBlob: Boolean(stored),
    },
    { status: 201 },
  );
}
