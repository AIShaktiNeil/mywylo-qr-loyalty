import { NextRequest } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const slug = request.nextUrl.searchParams.get("slug")?.trim();
  if (!slug) return Response.json({ error: "Missing business." }, { status: 400 });
  const db = supabaseAdmin();
  const { data, error } = await db.from("businesses").select("name, slug, stamp_threshold").eq("slug", slug).eq("is_active", true).maybeSingle();
  if (error || !data) return Response.json({ error: "Business not found." }, { status: 404 });
  return Response.json({ business: data }, { headers: { "Cache-Control": "no-store" } });
}
