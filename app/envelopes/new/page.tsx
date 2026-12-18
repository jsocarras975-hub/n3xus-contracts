import { redirect } from "next/navigation";
import NewEnvelopeForm from "@/components/NewEnvelopeForm";
import { isAdminAuthed } from "@/lib/admin";
import { isDbConfigured } from "@/lib/db";

export const dynamic = "force-dynamic";

export default async function NewEnvelopePage() {
  if (!(await isAdminAuthed())) redirect("/login");
  return (
    <>
      <h1>New envelope</h1>
      {!isDbConfigured() && (
        <div className="banner">
          <strong>Setup needed.</strong> <code>DATABASE_URL</code> is not set, so
          submitting will return a setup error until Neon is connected. See{" "}
          <code>README.md</code>.
        </div>
      )}
      <div className="card">
        <NewEnvelopeForm />
      </div>
    </>
  );
}
