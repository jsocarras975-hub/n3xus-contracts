"use client";

import { useEffect, useRef, useState } from "react";

interface SigningData {
  documentType?: "built-in" | "uploaded";
  title: string;
  clientName: string;
  projectName: string;
  signerName: string;
  expiresAt: string;
  paragraphs: string[];
  consentText: string;
}

const PROBLEM_MESSAGES: Record<string, string> = {
  not_found: "This signing link is not valid. Check the link in your email, or ask N3xUs to resend it.",
  expired: "This signing link has expired. Ask N3xUs to send a fresh link.",
  already_signed: "This agreement has already been signed. Check your email for the signed copy.",
  revoked: "This signing link was revoked. Ask N3xUs to send a fresh link.",
  voided: "This envelope was voided by the sender.",
  declined: "This envelope was declined.",
  setup_required: "The signing service is not fully set up yet. Please contact N3xUs.",
};

export default function SigningView({ token }: { token: string }) {
  const [data, setData] = useState<SigningData | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [mode, setMode] = useState<"draw" | "type">("draw");
  const [typedName, setTypedName] = useState("");
  const [hasDrawn, setHasDrawn] = useState(false);
  const [consent, setConsent] = useState(false);
  const [initials, setInitials] = useState("");
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ finalSha256: string; filename: string; pdfBase64: string | null } | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawing = useRef(false);

  useEffect(() => {
    fetch(`/api/sign/${token}`)
      .then(async (res) => {
        const json = await res.json().catch(() => ({}));
        if (!res.ok) {
          setLoadError(PROBLEM_MESSAGES[json.error] ?? "This signing link cannot be opened.");
          return;
        }
        setData(json as SigningData);
        setTypedName((json as SigningData).signerName);
      })
      .catch(() => setLoadError("Network error. Check your connection and reload."));
  }, [token]);

  function canvasPos(e: React.PointerEvent<HTMLCanvasElement>) {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * canvas.width,
      y: ((e.clientY - rect.top) / rect.height) * canvas.height,
    };
  }

  function startDraw(e: React.PointerEvent<HTMLCanvasElement>) {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.setPointerCapture(e.pointerId);
    drawing.current = true;
    const ctx = canvas.getContext("2d")!;
    const { x, y } = canvasPos(e);
    ctx.beginPath();
    ctx.moveTo(x, y);
  }

  function moveDraw(e: React.PointerEvent<HTMLCanvasElement>) {
    if (!drawing.current) return;
    const canvas = canvasRef.current!;
    const ctx = canvas.getContext("2d")!;
    const { x, y } = canvasPos(e);
    ctx.lineWidth = 2.4;
    ctx.lineCap = "round";
    ctx.strokeStyle = "#14213d";
    ctx.lineTo(x, y);
    ctx.stroke();
    setHasDrawn(true);
  }

  function clearPad() {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.getContext("2d")!.clearRect(0, 0, canvas.width, canvas.height);
    setHasDrawn(false);
  }

  function signatureDataUrl(): string | null {
    if (mode === "draw") {
      if (!hasDrawn || !canvasRef.current) return null;
      return canvasRef.current.toDataURL("image/png");
    }
    const name = typedName.trim();
    if (!name) return null;
    const canvas = document.createElement("canvas");
    canvas.width = 640;
    canvas.height = 160;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#14213d";
    ctx.font = "italic 56px Georgia, 'Times New Roman', serif";
    ctx.textBaseline = "middle";
    ctx.fillText(name, 16, 84, 608);
    return canvas.toDataURL("image/png");
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const signature = signatureDataUrl();
    if (!consent) return setError("Please check the electronic-signing consent box.");
    if (!signature) return setError("Please draw or type your signature.");
    if (!initials.trim()) return setError("Please enter your initials.");
    setBusy(true);
    try {
      const res = await fetch(`/api/sign/${token}/complete`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          consent,
          signerName: data?.signerName,
          signaturePngDataUrl: signature,
          initials,
          date,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(json.message || PROBLEM_MESSAGES[json.error] || `Signing failed (${res.status}).`);
        return;
      }
      setDone(json);
    } catch {
      setError("Network error. Your signature was not submitted; try again.");
    } finally {
      setBusy(false);
    }
  }

  if (loadError) {
    return (
      <div className="card">
        <h1>Signing link</h1>
        <p className="error">{loadError}</p>
      </div>
    );
  }
  if (!data) return <div className="card"><p className="muted">Loading your agreement…</p></div>;

  if (done) {
    return (
      <div className="card">
        <h1>Signed. Thank you.</h1>
        <p>
          Your signed agreement for <strong>{data.projectName}</strong> is complete. A copy
          with the audit certificate has been emailed to you.
        </p>
        <p className="muted">Final document SHA-256: {done.finalSha256}</p>
        {done.pdfBase64 && (
          <a
            className="button"
            href={`data:application/pdf;base64,${done.pdfBase64}`}
            download={done.filename}
          >
            Download signed PDF
          </a>
        )}
      </div>
    );
  }

  return (
    <>
      <h1>{data.title}</h1>
      <p className="muted">
        Prepared for {data.clientName}. Please review the agreement, then sign below.
        This link expires {new Date(data.expiresAt).toLocaleString()}.
      </p>
      {data.documentType === "uploaded" ? (
        <div className="card">
          <iframe
            className="pdf-frame"
            src={`/api/sign/${token}/document`}
            title="Document to sign"
          />
          <p className="muted">
            Trouble viewing it here?{" "}
            <a href={`/api/sign/${token}/document`} target="_blank" rel="noreferrer">
              Open the document in a new tab
            </a>
            .
          </p>
        </div>
      ) : (
        <div className="card contract">
          {data.paragraphs.map((p, i) => (
            <p key={i}>{p}</p>
          ))}
        </div>
      )}
      <form className="card" onSubmit={onSubmit}>
        <h2>Sign</h2>
        <label className="checkbox">
          <input
            type="checkbox"
            checked={consent}
            onChange={(e) => setConsent(e.target.checked)}
          />
          <span>{data.consentText}</span>
        </label>

        <div className="tabs" role="group" aria-label="Signature method">
          <button type="button" aria-pressed={mode === "draw"} onClick={() => setMode("draw")}>
            Draw
          </button>
          <button type="button" aria-pressed={mode === "type"} onClick={() => setMode("type")}>
            Type
          </button>
        </div>

        {mode === "draw" ? (
          <>
            <canvas
              ref={canvasRef}
              className="pad"
              width={720}
              height={220}
              onPointerDown={startDraw}
              onPointerMove={moveDraw}
              onPointerUp={() => (drawing.current = false)}
              onPointerLeave={() => (drawing.current = false)}
              aria-label="Signature pad"
            />
            <button type="button" className="secondary" onClick={clearPad}>
              Clear
            </button>
          </>
        ) : (
          <>
            <label htmlFor="typedName">Type your full name as your signature</label>
            <input
              id="typedName"
              value={typedName}
              onChange={(e) => setTypedName(e.target.value)}
              style={{ fontFamily: "Georgia, serif", fontStyle: "italic", fontSize: 24 }}
            />
          </>
        )}

        <div className="grid2">
          <div>
            <label htmlFor="initials">Initials</label>
            <input
              id="initials"
              value={initials}
              maxLength={6}
              onChange={(e) => setInitials(e.target.value.toUpperCase())}
              required
            />
          </div>
          <div>
            <label htmlFor="date">Date</label>
            <input id="date" type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
          </div>
        </div>

        <button type="submit" disabled={busy}>
          {busy ? "Signing…" : "Sign agreement"}
        </button>
        {error && <p className="error">{error}</p>}
      </form>
    </>
  );
}
