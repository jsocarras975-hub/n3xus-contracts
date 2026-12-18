"use client";

import { useState } from "react";

interface Result {
  envelopeId: string;
  signingLink: string;
  emailSent: boolean;
  emailReason: string | null;
  expiresAt: string;
}

const MAX_UPLOAD_BYTES = 4 * 1024 * 1024;

async function fileToBase64(file: File): Promise<string> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

export default function NewEnvelopeForm() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [pdfFile, setPdfFile] = useState<File | null>(null);
  const [pageMode, setPageMode] = useState<"last" | "specific">("last");

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setResult(null);
    const form = new FormData(e.currentTarget);
    if (pdfFile && pdfFile.size > MAX_UPLOAD_BYTES) {
      setError("PDF is too large. The limit is 4 MB.");
      setBusy(false);
      return;
    }
    const payload: Record<string, unknown> = {
      clientName: form.get("clientName"),
      clientEmail: form.get("clientEmail"),
      projectName: form.get("projectName"),
      feeDollars: Number(form.get("feeDollars")),
      expiryDays: Number(form.get("expiryDays")),
      message: form.get("message"),
    };
    if (pdfFile) {
      payload.pdfBase64 = await fileToBase64(pdfFile);
      payload.pdfFileName = pdfFile.name;
      payload.placementPreset = form.get("placementPreset");
      payload.placementPage =
        pageMode === "specific" ? Number(form.get("placementPage")) : null;
    }
    try {
      const res = await fetch("/api/envelopes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.message || data.error || `Request failed (${res.status})`);
        return;
      }
      setResult(data as Result);
    } catch {
      setError("Network error. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={onSubmit}>
      <div className="grid2">
        <div>
          <label htmlFor="clientName">Client name</label>
          <input id="clientName" name="clientName" required autoComplete="name" />
        </div>
        <div>
          <label htmlFor="clientEmail">Client email</label>
          <input id="clientEmail" name="clientEmail" type="email" required autoComplete="email" />
        </div>
      </div>
      <label htmlFor="projectName">Project</label>
      <input
        id="projectName"
        name="projectName"
        required
        placeholder="Website design and build for …"
      />
      <div className="grid2">
        <div>
          <label htmlFor="feeDollars">Total fee (USD)</label>
          <input id="feeDollars" name="feeDollars" type="number" min="0" step="0.01" required />
        </div>
        <div>
          <label htmlFor="expiryDays">Signing link expires in (days)</label>
          <input id="expiryDays" name="expiryDays" type="number" min="1" max="60" defaultValue={14} />
        </div>
      </div>
      <label htmlFor="message">Message to client (optional)</label>
      <textarea id="message" name="message" rows={3} />
      <label htmlFor="pdfFile">Upload a PDF to sign instead (optional, max 4 MB)</label>
      <input
        id="pdfFile"
        name="pdfFile"
        type="file"
        accept="application/pdf,.pdf"
        onChange={(e) => setPdfFile(e.target.files?.[0] ?? null)}
      />
      {pdfFile ? (
        <>
          <div className="grid2">
            <div>
              <label htmlFor="placementPreset">Signature position</label>
              <select id="placementPreset" name="placementPreset" defaultValue="bottom-left">
                <option value="bottom-left">Bottom left</option>
                <option value="bottom-right">Bottom right</option>
                <option value="top-right">Top right</option>
              </select>
            </div>
            <div>
              <label htmlFor="pageMode">Signature page</label>
              <select
                id="pageMode"
                value={pageMode}
                onChange={(e) => setPageMode(e.target.value as "last" | "specific")}
              >
                <option value="last">Last page</option>
                <option value="specific">Specific page…</option>
              </select>
            </div>
          </div>
          {pageMode === "specific" && (
            <>
              <label htmlFor="placementPage">Page number</label>
              <input id="placementPage" name="placementPage" type="number" min="1" required />
            </>
          )}
          <p className="muted">
            The client reviews your PDF and signs at the chosen position; initials and
            date are placed beside the signature. Make sure that corner of the page has
            room — placement is a fixed preset, not drag-and-drop.
          </p>
        </>
      ) : (
        <p className="muted">
          Without an upload, the built-in N3xUs services agreement is filled with the
          client, project, and fee. Either way, the client signs with signature,
          initials, and date fields.
        </p>
      )}
      <button type="submit" disabled={busy}>
        {busy ? "Creating…" : "Create and send for signing"}
      </button>
      {error && <p className="error">{error}</p>}
      {result && (
        <div className="success">
          <p>
            Envelope created.{" "}
            {result.emailSent
              ? "The signing email was sent."
              : `Email was not sent (${result.emailReason ?? "not configured"}). Send this link to the client yourself:`}
          </p>
          <p>
            Signing link: <a href={result.signingLink}>{result.signingLink}</a>
          </p>
          <p>Expires {new Date(result.expiresAt).toLocaleString()}.</p>
        </div>
      )}
    </form>
  );
}
