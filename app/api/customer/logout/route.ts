import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
import { customerCookieName, sha256 } from "@/lib/security";
import { supabaseAdmin } from "@/lib/supabase-admin";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => ({}));
  const slug = typeof body.slug === "string" ? body.slug : "";
  if (!slug) return Response.json({ error: "Missing business." }, { status: 400 });
  const cookieStore = await cookies();
  const cookieName = customerCookieName(slug);
  const raw = cookieStore.get(cookieName)?.value;
  if (raw) {
    const db = supabaseAdmin();
    await db.from("customer_sessions").update({ revoked_at: new Date().toISOString() }).eq("session_hash", sha256(raw));
  }
  const response = NextResponse.json({ ok: true });
  response.cookies.set(cookieName, "", { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: 0 });
  return response;
}
