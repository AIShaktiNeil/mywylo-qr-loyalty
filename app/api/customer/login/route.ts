import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { customerCookieName, jsonError, normalizeIndianMobile, randomSecret, sha256 } from "@/lib/security";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => ({}));
  const slug = typeof body.slug === "string" ? body.slug.trim() : "";
  const phone = normalizeIndianMobile(String(body.mobile ?? ""));
  if (!slug || !phone) return jsonError("Enter your registered 10-digit Indian mobile number.");

  const db = supabaseAdmin();
  const { data: business } = await db.from("businesses").select("id").eq("slug", slug).eq("is_active", true).maybeSingle();
  if (!business) return jsonError("This MyWylo business link is unavailable.", 404);
  const { data: customer, error: lookupError } = await db.from("business_customers")
    .select("id").eq("business_id", business.id).eq("phone_e164", phone).maybeSingle();
  if (lookupError || !customer) return jsonError("We couldn't find a card with that mobile number at this café.", 404);

  // Passwordless recovery for this low-friction MVP. This does not verify phone ownership.
  const sessionSecret = randomSecret(32);
  const expiresAt = new Date(Date.now() + 180 * 24 * 60 * 60 * 1000).toISOString();
  const { error: sessionError } = await db.from("customer_sessions").insert({
    business_customer_id: customer.id,
    session_hash: sha256(sessionSecret),
    expires_at: expiresAt,
  });
  if (sessionError) {
    console.error("Customer session creation failed:", sessionError.message);
    return jsonError("We couldn't sign you in. Please try again.", 500);
  }
  const response = NextResponse.json({ ok: true });
  response.cookies.set(customerCookieName(slug), sessionSecret, {
    httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: 180 * 24 * 60 * 60,
  });
  response.headers.set("Cache-Control", "no-store");
  return response;
}
