import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { customerCookieName, jsonError, normalizeIndianMobile, randomSecret, sha256 } from "@/lib/security";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  let body: { slug?: string; name?: string; mobile?: string; birthday?: string };
  try { body = await request.json(); } catch { return jsonError("Please complete the form."); }

  const slug = String(body.slug ?? "").trim();
  const name = String(body.name ?? "").trim().replace(/\s+/g, " ");
  const phone = normalizeIndianMobile(String(body.mobile ?? ""));
  const birthday = body.birthday ? String(body.birthday) : null;
  if (!slug || name.length < 2 || name.length > 80 || !phone) {
    return jsonError("Enter your name and a valid 10-digit Indian mobile number.");
  }
  if (birthday && !/^\d{4}-\d{2}-\d{2}$/.test(birthday)) return jsonError("Birthday must be a valid date.");

  const db = supabaseAdmin();
  const { data: business, error: businessError } = await db
    .from("businesses").select("id, slug, is_active").eq("slug", slug).eq("is_active", true).maybeSingle();
  if (businessError || !business) return jsonError("This MyWylo business link is unavailable.", 404);

  const sessionSecret = randomSecret(32);
  const expiresAt = new Date(Date.now() + 180 * 24 * 60 * 60 * 1000).toISOString();
  const { data, error } = await db.rpc("register_business_customer", {
    p_business_id: business.id,
    p_full_name: name,
    p_phone_e164: phone,
    p_birthday: birthday,
    p_session_hash: sha256(sessionSecret),
    p_session_expires_at: expiresAt,
  });

  if (error) {
    if (error.message.toLowerCase().includes("duplicate") || error.code === "23505") {
      return jsonError("This mobile number is already registered at this café. Please ask the café team to help you access your existing card.", 409);
    }
    console.error("Customer registration failed:", error.message);
    return jsonError("We couldn't create your card. Please try again.", 500);
  }

  const response = NextResponse.json({ ok: true });
  response.cookies.set(customerCookieName(slug), sessionSecret, {
    httpOnly: true,
    secure: process.env.APP_ENV === "production" || process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 180 * 24 * 60 * 60,
  });
  response.headers.set("Cache-Control", "no-store");
  return response;
}
