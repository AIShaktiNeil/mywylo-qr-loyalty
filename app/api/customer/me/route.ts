import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
import { getCustomerSession } from "@/lib/customer-session";
import { customerCookieName, jsonError, sha256 } from "@/lib/security";
import { supabaseAdmin } from "@/lib/supabase-admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const slug = request.nextUrl.searchParams.get("slug")?.trim();
  if (!slug) return jsonError("Business link is incomplete.", 400);
  const data = await getCustomerSession(slug);
  if (!data) return jsonError("No active customer session.", 401);

  const response = NextResponse.json({
    business: { name: data.business.name, slug: data.business.slug, stampThreshold: data.business.stamp_threshold },
    customer: {
      id: data.membership.id,
      name: data.membership.full_name,
      totalStamps: data.membership.total_stamps,
      currentStamps: data.membership.current_stamps,
      rewardsAvailable: data.membership.rewards_available,
    },
  }, { headers: { "Cache-Control": "no-store" } });

  // Sliding 180-day session: an active customer stays signed in; inactive sessions expire.
  const daysLeft = (new Date(data.expiresAt).getTime() - Date.now()) / (24 * 60 * 60 * 1000);
  if (daysLeft < 30) {
    const cookieStore = await cookies();
    const cookieName = customerCookieName(slug);
    const rawSession = cookieStore.get(cookieName)?.value;
    if (rawSession) {
      const newExpiry = new Date(Date.now() + 180 * 24 * 60 * 60 * 1000).toISOString();
      const db = supabaseAdmin();
      await db.from("customer_sessions").update({ expires_at: newExpiry }).eq("session_hash", sha256(rawSession)).is("revoked_at", null);
      response.cookies.set(cookieName, rawSession, {
        httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: 180 * 24 * 60 * 60,
      });
    }
  }
  return response;
}
