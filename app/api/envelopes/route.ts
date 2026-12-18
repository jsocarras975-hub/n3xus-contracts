import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { getDb, SETUP_ERROR } from "@/lib/db";
import { generateToken, hashToken, sha256Hex } from "@/lib/tokens";
import { writeAuditEvent } from "@/lib/audit";
import { appUrl, sendEmail } from "@/lib/email";
import { buildAgreementPdf, pdfPageCount, placementFields, type PlacementPreset } from "@/lib/pdf";
import { isStorageConfigured, storePdf } from "@/lib/storage";
import { UPLOADED_ORIGINAL_PATHNAME } from "@/lib/envelopes";
import { isAdminRequestAuthed } from "@/lib/admin";
import { formatFee } from "@/lib/contract";

export const runtime = "nodejs";

function esc(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** Upload cap: base64 in JSON must stay under Vercel's ~4.5 MB body limit. */
const MAX_UPLOAD_BYTES = 4 * 1024 * 1024;
const PLACEMENT_PRESETS: PlacementPreset[] = ["bottom-left", "bottom-right", "top-right"];

interface CreateBody {
  clientName?: string;
  clientEmail?: string;
  projectName?: string;
  feeDollars?: number;
  expiryDays?: number;
  message?: string;
  /** Optional uploaded PDF (base64, no data: prefix). Omit for built-in agreement. */
  pdfBase64?: string;
  pdfFileName?: string;
  placementPreset?: string;
  /** 1-based page for the signature fields; null/omitted means last page. */
  placementPage?: number | null;
}

/** Admin: list envelopes newest first (mobile dashboard; mirrors app/page.tsx). */
export async function GET(req: Request) {
  if (!(await isAdminRequestAuthed(req))) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const sql = getDb();
  if (!sql) return NextResponse.json(SETUP_ERROR, { status: 503 });
  const rows = await sql`
    select e.id, e.title, e.client_name, e.project_name, e.fee_cents, e.currency,
           e.status, e.expires_at, e.completed_at, e.created_at, e.updated_at,
           s.name as signer_name, s.email as signer_email, s.status as signer_status,
           s.signed_at as signer_signed_at
    from envelopes e
    left join signers s on s.envelope_id = e.id
    order by e.created_at desc
    limit 100`;
  return NextResponse.json({
    envelopes: rows.map((r) => ({
      id: r.id,
      title: r.title,
      clientName: r.client_name,
      projectName: r.project_name,
      feeCents: r.fee_cents,
      currency: r.currency,
      status: r.status,
      expiresAt: r.expires_at,
      completedAt: r.completed_at,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
      signerName: r.signer_name,
      signerEmail: r.signer_email,
      signerStatus: r.signer_status,
      signerSignedAt: r.signer_signed_at,
    })),
  });
}

export async function POST(req: Request) {
  if (!(await isAdminRequestAuthed(req))) {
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
  const isUploaded = Boolean(body.pdfBase64);
  const fileName = body.pdfFileName?.trim().slice(0, 120) || "document.pdf";
  const title = isUploaded
    ? `${projectName} - ${fileName.replace(/\.pdf$/i, "")}`
    : `N3xUs Services Agreement - ${projectName}`;

  let originalBytes: Uint8Array;
  let fields: { type: string; label: string; page: number; x: number; y: number; width: number; height: number }[];
  let placement: { preset: PlacementPreset; page: number; pageCount: number } | null = null;

  if (isUploaded) {
    // An uploaded original must be retained server-side; there is no
    // regenerate-from-data fallback like the built-in agreement.
    if (!isStorageConfigured()) {
      return NextResponse.json(
        {
          error: "storage_required",
          message: "Uploaded PDFs need private Blob storage. Set BLOB_READ_WRITE_TOKEN first.",
        },
        { status: 503 },
      );
    }
    const base64 = body.pdfBase64!.replace(/^data:application\/pdf;base64,/, "");
    if (base64.length > Math.ceil((MAX_UPLOAD_BYTES * 4) / 3) + 4) {
      return NextResponse.json(
        { error: "pdf_too_large", message: "PDF is too large. The limit is 4 MB." },
        { status: 413 },
      );
    }
    originalBytes = Buffer.from(base64, "base64");
    if (originalBytes.length > MAX_UPLOAD_BYTES) {
      return NextResponse.json(
        { error: "pdf_too_large", message: "PDF is too large. The limit is 4 MB." },
        { status: 413 },
      );
    }
    if (Buffer.from(originalBytes.subarray(0, 5)).toString("latin1") !== "%PDF-") {
      return NextResponse.json(
        { error: "not_a_pdf", message: "That file is not a PDF." },
        { status: 400 },
      );
    }
    let pageCount: number;
    try {
      pageCount = await pdfPageCount(originalBytes);
    } catch {
      return NextResponse.json(
        {
          error: "pdf_unreadable",
          message: "That PDF could not be read (it may be encrypted or corrupt).",
        },
        { status: 400 },
      );
    }
    const preset = PLACEMENT_PRESETS.includes(body.placementPreset as PlacementPreset)
      ? (body.placementPreset as PlacementPreset)
      : "bottom-left";
    const requestedPage = Number(body.placementPage);
    const page =
      body.placementPage == null || !Number.isFinite(requestedPage)
        ? pageCount
        : Math.trunc(requestedPage);
    if (page < 1 || page > pageCount) {
      return NextResponse.json(
        {
          error: "validation",
          message: `Signature page must be between 1 and ${pageCount} for this PDF.`,
        },
        { status: 400 },
      );
    }
    placement = { preset, page, pageCount };
    fields = placementFields(preset, page);
  } else {
    const original = await buildAgreementPdf({
      clientName,
      projectName,
      feeCents,
      currency: "USD",
      envelopeId,
    });
    originalBytes = original.bytes;
    fields = [
      { type: "signature", label: "Client signature", page: 1, x: 0.08, y: 0.78, width: 0.44, height: 0.07 },
      { type: "initials", label: "Initials", page: 1, x: 0.59, y: 0.78, width: 0.11, height: 0.07 },
      { type: "date", label: "Date", page: 1, x: 0.75, y: 0.78, width: 0.17, height: 0.07 },
    ];
  }

  const originalSha256 = sha256Hex(originalBytes);
  const stored = await storePdf(
    isUploaded ? UPLOADED_ORIGINAL_PATHNAME(envelopeId) : `envelopes/${envelopeId}/original.pdf`,
    originalBytes,
  ).catch((err) => {
    console.error("[storage] original upload failed", err);
    return null;
  });
  if (isUploaded && !stored) {
    return NextResponse.json(
      {
        error: "storage_failed",
        message: "The PDF could not be stored. Check Blob storage and try again.",
      },
      { status: 502 },
    );
  }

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
  for (const field of fields) {
    await sql`
      insert into fields (envelope_id, signer_id, type, label, page, x, y, width, height)
      values (${envelopeId}, ${signerId}, ${field.type}, ${field.label}, ${field.page},
              ${field.x}, ${field.y}, ${field.width}, ${field.height})`;
  }
  await sql`
    insert into documents (envelope_id, kind, blob_url, blob_pathname, sha256, size_bytes)
    values (${envelopeId}, 'original', ${stored?.url ?? null}, ${stored?.pathname ?? null},
            ${originalSha256}, ${originalBytes.length})`;
  await sql`
    insert into signing_tokens (envelope_id, signer_id, token_hash, expires_at)
    values (${envelopeId}, ${signerId}, ${hashToken(token)}, ${expiresAt.toISOString()})`;

  await writeAuditEvent({
    envelopeId,
    signerId,
    event: "created",
    req,
    documentSha256: originalSha256,
    metadata: isUploaded
      ? { documentType: "uploaded", fileName, placement }
      : { documentType: "built-in" },
  });

  const signingLink = `${appUrl()}/sign/${token}`;
  const email = await sendEmail({
    to: clientEmail,
    subject: `Please sign: ${title}`,
    text: [
      `Hi ${clientName},`,
      "",
      isUploaded
        ? `N3xUs Konc3pt'z sent you a document to sign for ${projectName} (${formatFee(feeCents)}).`
        : `N3xUs Konc3pt'z sent you a services agreement for ${projectName} (${formatFee(feeCents)}).`,
      body.message?.trim() ? `\n${body.message.trim()}\n` : "",
      `Review and sign here: ${signingLink}`,
      `This link expires on ${expiresAt.toUTCString()}.`,
      "",
      "If you did not expect this, you can ignore this email.",
    ].join("\n"),
    html: `<p>Hi ${esc(clientName)},</p>
<p>N3xUs Konc3pt'z sent you ${isUploaded ? "a document to sign" : "a services agreement"} for <strong>${esc(projectName)}</strong> (${formatFee(feeCents)}).</p>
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
      documentType: isUploaded ? "uploaded" : "built-in",
      storedInBlob: Boolean(stored),
    },
    { status: 201 },
  );
}
