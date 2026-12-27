import { NextRequest } from "next/server";
import { getCustomerSession } from "@/lib/customer-session";
import { jsonError, randomSecret, sha256 } from "@/lib/security";
import { supabaseAdmin } from "@/lib/supabase-admin";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => ({}));
  const slug = typeof body.slug === "string" ? body.slug : "";
  if (!slug) return jsonError("Missing business.");
  const session = await getCustomerSession(slug);
  if (!session) return jsonError("Your session has expired. Please ask the café team for help.", 401);

  const rawToken = randomSecret(32);
  const tokenHash = sha256(rawToken);
  const expiresAt = new Date(Date.now() + 60 * 1000).toISOString();
  const db = supabaseAdmin();
  const { error } = await db.rpc("issue_stamp_token", {
    p_business_customer_id: session.membership.id,
    p_business_id: session.business.id,
    p_token_hash: tokenHash,
    p_expires_at: expiresAt,
  });
  if (error) {
    console.error("Stamp token issue failed:", error.message);
    return jsonError("Couldn't prepare your stamp QR. Please refresh and try again.", 500);
  }
  return Response.json({ token: rawToken, expiresAt, baseStampTotal: session.membership.total_stamps }, { headers: { "Cache-Control": "no-store" } });
}
