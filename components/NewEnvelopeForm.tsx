"use client";

import { useState } from "react";

interface Result {
  envelopeId: string;
  signingLink: string;
  emailSent: boolean;
  emailReason: string | null;
  expiresAt: string;
}

export default function NewEnvelopeForm() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<Result | null>(null);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setResult(null);
    const form = new FormData(e.currentTarget);
    const payload = {
      clientName: form.get("clientName"),
      clientEmail: form.get("clientEmail"),
      projectName: form.get("projectName"),
      feeDollars: Number(form.get("feeDollars")),
      expiryDays: Number(form.get("expiryDays")),
      message: form.get("message"),
    };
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
      <p className="muted">
        The built-in N3xUs services agreement is filled with the client, project, and
        fee. The client signs with signature, initials, and date fields.
      </p>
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
