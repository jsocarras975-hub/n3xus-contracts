import { NextResponse } from "next/server";
import { getDb, SETUP_ERROR } from "@/lib/db";
import { findByToken, getOriginalDocument, tokenProblem } from "@/lib/envelopes";
import { fetchPdf } from "@/lib/storage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Stream the uploaded original PDF to the signer. The signing token is the
 * authorization, validated exactly like the other sign routes; the private
 * Blob URL itself is never exposed.
 */
export async function GET(
  _req: Request,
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

  const original = await getOriginalDocument(ctx.envelopeId);
  if (!original?.isUploaded || !original.blobPathname) {
    return NextResponse.json({ error: "no_uploaded_document" }, { status: 404 });
  }
  const bytes = await fetchPdf(original.blobPathname).catch((err) => {
    console.error("[storage] original fetch failed", err);
    return null;
  });
  if (!bytes) {
    return NextResponse.json(
      { error: "document_unavailable", message: "The document could not be loaded. Try again shortly." },
      { status: 502 },
    );
  }

  return new NextResponse(Buffer.from(bytes), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Length": String(bytes.length),
      "Content-Disposition": "inline; filename=\"document-to-sign.pdf\"",
      "Cache-Control": "private, no-store",
    },
  });
}
