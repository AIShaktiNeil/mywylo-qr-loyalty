import { cookies } from "next/headers";
import { customerCookieName, sha256 } from "@/lib/security";
import { supabaseAdmin } from "@/lib/supabase-admin";

export async function getCustomerSession(slug: string) {
  const cookieStore = await cookies();
  const rawSession = cookieStore.get(customerCookieName(slug))?.value;
  if (!rawSession) return null;

  const db = supabaseAdmin();
  const { data: business } = await db
    .from("businesses")
    .select("id, slug, name, stamp_threshold, is_active")
    .eq("slug", slug)
    .eq("is_active", true)
    .maybeSingle();
  if (!business) return null;

  const { data: session } = await db
    .from("customer_sessions")
    .select("id, business_customer_id, expires_at, revoked_at")
    .eq("session_hash", sha256(rawSession))
    .is("revoked_at", null)
    .gt("expires_at", new Date().toISOString())
    .maybeSingle();
  if (!session) return null;

  const { data: membership } = await db
    .from("business_customers")
    .select("id, business_id, full_name, phone_e164, total_stamps, current_stamps, rewards_available, created_at")
    .eq("id", session.business_customer_id)
    .eq("business_id", business.id)
    .maybeSingle();
  if (!membership) return null;

  return { business, membership, sessionId: session.id, expiresAt: session.expires_at };
}
