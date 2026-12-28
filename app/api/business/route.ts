import { NextRequest } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const slug = request.nextUrl.searchParams.get("slug")?.trim();
  if (!slug) {
    return Response.json({ error: "Missing business." }, { status: 400 });
  }

  try {
    const db = supabaseAdmin();
    const { data, error } = await db
      .from("businesses")
      .select("name, slug, stamp_threshold")
      .eq("slug", slug)
      .eq("is_active", true)
      .maybeSingle();

    if (error) {
      console.error("[api/business] Supabase query failed:", {
        message: error.message,
        code: error.code,
        details: error.details,
        hint: error.hint,
      });
      return Response.json(
        { error: "Unable to load business right now." },
        { status: 500, headers: { "Cache-Control": "no-store" } }
      );
    }

    if (!data) {
      return Response.json(
        { error: "Business not found." },
        { status: 404, headers: { "Cache-Control": "no-store" } }
      );
    }

    return Response.json(
      { business: data },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    console.error("[api/business] Unexpected server error:", error);
    return Response.json(
      { error: "Unable to load business right now." },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }
}
