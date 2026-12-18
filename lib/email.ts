export interface SendResult {
  sent: boolean;
  reason?: string;
  id?: string;
}

interface EmailInput {
  to: string;
  subject: string;
  html: string;
  text: string;
  attachments?: { filename: string; contentBase64: string }[];
}

/**
 * Send via the Resend REST API. Guarded: without RESEND_API_KEY (or EMAIL_FROM)
 * nothing is sent and the caller gets sent:false so it can surface the link
 * for manual delivery instead of pretending an email went out.
 */
export async function sendEmail(input: EmailInput): Promise<SendResult> {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.EMAIL_FROM;
  if (!apiKey || !from) {
    console.warn(
      `[email] RESEND_API_KEY/EMAIL_FROM not configured; not sending "${input.subject}" to ${input.to}`,
    );
    return { sent: false, reason: "email_not_configured" };
  }
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from,
      to: [input.to],
      subject: input.subject,
      html: input.html,
      text: input.text,
      attachments: input.attachments?.map((a) => ({
        filename: a.filename,
        content: a.contentBase64,
      })),
    }),
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    console.error(`[email] Resend ${res.status}: ${body.slice(0, 500)}`);
    return { sent: false, reason: `resend_${res.status}` };
  }
  const data = (await res.json().catch(() => ({}))) as { id?: string };
  return { sent: true, id: data.id };
}

export function appUrl(): string {
  return (process.env.APP_URL || "http://localhost:3000").replace(/\/$/, "");
}
