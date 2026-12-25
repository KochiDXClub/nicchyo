import { NextResponse } from "next/server";
import { authorizeContentAdmin } from "./_auth";
import { requireSameOrigin } from "@/lib/security/requestGuards";
import { enforceRateLimit } from "@/lib/security/rateLimit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const originCheck = requireSameOrigin(req);
  if (!originCheck.ok) return originCheck.response;

  const rateLimited = await enforceRateLimit(req, {
    bucket: "admin-content-get",
    limit: 60,
    windowMs: 10 * 60 * 1000,
  });
  if (rateLimited) return rateLimited;
  const authorized = await authorizeContentAdmin();
  if (!authorized.ok) return authorized.response;
  const { dc } = authorized;
  const { data, error } = await dc
    .from("vendor_contents")
    .select("id, vendor_id, title, body, image_url, expires_at, created_at, status, vendors(shop_name)")
    .order("created_at", { ascending: false });

  if (error) {
    console.error("[admin/content] select failed:", error.message);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
  return NextResponse.json({ contents: data });
}
