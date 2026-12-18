import { NextResponse } from "next/server";
import { ADMIN_COOKIE, adminCookieValue, checkPassword, isAdminConfigured } from "@/lib/admin";

export const runtime = "nodejs";

export async function POST(req: Request) {
  if (!isAdminConfigured()) {
    return NextResponse.json(
      { error: "setup_required", message: "ADMIN_PASSWORD is not configured." },
      { status: 503 },
    );
  }
  const body = (await req.json().catch(() => ({}))) as { password?: string };
  if (!body.password || !checkPassword(body.password)) {
    return NextResponse.json({ error: "invalid_password" }, { status: 401 });
  }
  // Token is also returned for the mobile app (Bearer auth); cookie unchanged.
  const res = NextResponse.json({ ok: true, token: adminCookieValue() });
  res.cookies.set(ADMIN_COOKIE, adminCookieValue(), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 7,
  });
  return res;
}
