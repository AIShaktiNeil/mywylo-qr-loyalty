import { NextRequest } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { sha256 } from "@/lib/security";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  const token = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (!token) return Response.json({ error: "Please sign in as café staff." }, { status: 401 });
  const body = await request.json().catch(() => ({}));
  const rawQr = typeof body.token === "string" ? body.token.trim() : "";
  if (!rawQr || rawQr.length > 200) return Response.json({ error: "This QR code is not valid." }, { status: 400 });

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anon) return Response.json({ error: "Server configuration is incomplete." }, { status: 500 });
  const client = createClient(url, anon, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: authData, error: authError } = await client.auth.getUser(token);
  if (authError || !authData.user) return Response.json({ error: "Your staff session has expired. Sign in again." }, { status: 401 });

  const { data, error } = await client.rpc("redeem_stamp_token", { p_token_hash: sha256(rawQr) });
  if (error) {
    const message = error.message.toLowerCase();
    if (message.includes("already used")) return Response.json({ error: "This QR has already been used. Ask the customer to refresh their card." }, { status: 409 });
    if (message.includes("expired") || message.includes("invalid") || message.includes("not found")) return Response.json({ error: "This QR is invalid or expired. Ask the customer to refresh their card." }, { status: 400 });
    if (message.includes("not authorised") || message.includes("not authorized")) return Response.json({ error: "You are not authorised to scan for this business." }, { status: 403 });
    console.error("Stamp redemption failed:", error.message);
    return Response.json({ error: "Stamp could not be added. Please try again." }, { status: 500 });
  }
  return Response.json({ ok: true, result: data }, { headers: { "Cache-Control": "no-store" } });
}
