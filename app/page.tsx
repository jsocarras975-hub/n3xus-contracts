import Link from "next/link";
import { redirect } from "next/navigation";
import { getDb, isDbConfigured } from "@/lib/db";
import { isAdminAuthed, isAdminConfigured } from "@/lib/admin";
import { formatFee } from "@/lib/contract";

export const dynamic = "force-dynamic";

interface EnvelopeRow {
  id: string;
  client_name: string;
  project_name: string;
  fee_cents: number;
  currency: string;
  status: string;
  expires_at: string;
  created_at: string;
  signer_email: string | null;
}

export default async function DashboardPage() {
  if (!(await isAdminAuthed())) redirect("/login");

  if (!isDbConfigured()) {
    return (
      <>
        <h1>Dashboard</h1>
        <div className="banner">
          <strong>Setup needed.</strong> No database is connected yet, so envelopes
          cannot be created or listed. Create a separate Neon project for contracts,
          run <code>db/schema.sql</code>, then set <code>DATABASE_URL</code> (plus{" "}
          <code>BLOB_READ_WRITE_TOKEN</code>, <code>RESEND_API_KEY</code>,{" "}
          <code>EMAIL_FROM</code>, <code>ADMIN_EMAIL</code>, <code>APP_URL</code>,{" "}
          <code>ADMIN_PASSWORD</code>, <code>SESSION_SECRET</code>). Exact steps are in{" "}
          <code>README.md</code>.
        </div>
        <div className="card">
          <h2>How it will work</h2>
          <p className="muted">
            Create an envelope with the client, project, and fee. The client gets a
            private signing link, consents, signs on their phone, and both of you
            receive the signed PDF with an audit certificate page.
          </p>
          <Link className="button" href="/envelopes/new">
            Preview the new-envelope form
          </Link>
        </div>
      </>
    );
  }

  const sql = getDb()!;
  let rows: EnvelopeRow[] = [];
  let dbError: string | null = null;
  try {
    rows = (await sql`
      select e.id, e.client_name, e.project_name, e.fee_cents, e.currency,
             e.status, e.expires_at, e.created_at, s.email as signer_email
      from envelopes e
      left join signers s on s.envelope_id = e.id
      order by e.created_at desc
      limit 100`) as EnvelopeRow[];
  } catch (err) {
    dbError = err instanceof Error ? err.message : "Database query failed";
  }

  return (
    <>
      <h1>Dashboard</h1>
      {!isAdminConfigured() && (
        <div className="banner">
          <strong>Dashboard is unprotected.</strong> Set <code>ADMIN_PASSWORD</code> and{" "}
          <code>SESSION_SECRET</code> before using this in production.
        </div>
      )}
      {dbError && (
        <div className="banner">
          <strong>Database error.</strong> {dbError}. If this is a fresh Neon project,
          run <code>db/schema.sql</code> first.
        </div>
      )}
      <div className="card">
        <h2>Envelopes</h2>
        {rows.length === 0 ? (
          <p className="muted">No envelopes yet. Send your first client agreement.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Client</th>
                <th>Project</th>
                <th>Fee</th>
                <th>Status</th>
                <th>Expires</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}>
                  <td>
                    {r.client_name}
                    <div className="muted">{r.signer_email}</div>
                  </td>
                  <td>{r.project_name}</td>
                  <td>{formatFee(r.fee_cents, r.currency)}</td>
                  <td>
                    <span className={`pill ${r.status}`}>{r.status}</span>
                  </td>
                  <td>{new Date(r.expires_at).toLocaleDateString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <Link className="button" href="/envelopes/new">
          New envelope
        </Link>
      </div>
    </>
  );
}
