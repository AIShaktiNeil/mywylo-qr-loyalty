import { NextRequest } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { supabaseAdmin } from "@/lib/supabase-admin";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const token = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (!token) return Response.json({ error: "Please sign in." }, { status: 401 });
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anon) return Response.json({ error: "Server configuration is incomplete." }, { status: 500 });
  const authClient = createClient(url, anon, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: authData, error: authError } = await authClient.auth.getUser(token);
  if (authError || !authData.user) return Response.json({ error: "Your staff session has expired. Sign in again." }, { status: 401 });

  const db = supabaseAdmin();
  const { data: employee, error } = await db.from("employees")
    .select("id, full_name, role, business_id, is_active")
    .eq("auth_user_id", authData.user.id).eq("is_active", true).maybeSingle();
  if (error || !employee) return Response.json({ error: "This account is not authorised as MyWylo café staff." }, { status: 403 });
  const { data: business } = await db.from("businesses").select("id, name, slug, stamp_threshold").eq("id", employee.business_id).maybeSingle();
  if (!business) return Response.json({ error: "Your business account is unavailable." }, { status: 403 });
  return Response.json({ employee: { id: employee.id, name: employee.full_name, role: employee.role }, business }, { headers: { "Cache-Control": "no-store" } });
}
