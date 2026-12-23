import { NextResponse } from "next/server";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import { privateNoStoreHeaders } from "@/lib/http/cacheHeaders";
import { requireSameOrigin } from "@/lib/security/requestGuards";
import { enforceRateLimit } from "@/lib/security/rateLimit";
import { requireVendorContext } from "@/lib/vendor/shopContext.server";
import { createTypedAdminClient } from "@/lib/supabase/adminClient";
import { readMeasurements, record } from "@/lib/market-schedule/stalls.server";
import { validSize, sizeOf } from "@/lib/market-schedule/stalls";

const permission = {permission:"store_edit"} as const;
const headers = privateNoStoreHeaders();
const fail = (status:number) => NextResponse.json({error:"希望寸法を確認してください。"},{status,headers});
const requestSize = z.object({version:z.number().int().nonnegative(),width:z.number().nullable(),depth:z.number().nullable()}).strict();

export async function GET() {
  const auth = await requireVendorContext(permission);
  if (!auth.ok) return auth.response;
  try {
    const {state} = await readMeasurements(createTypedAdminClient() as unknown as SupabaseClient);
    const own = state.items.find(r=>r.kind==="request" && r.vendor_id===auth.vendorId && r.market_date===null);
    return NextResponse.json({version:state.version,...sizeOf(own)},{headers});
  } catch { return fail(503); }
}

export async function POST(request: Request) {
  const origin = requireSameOrigin(request);
  if (!origin.ok) return origin.response;
  const auth = await requireVendorContext(permission);
  if (!auth.ok) return auth.response;
  const limited = await enforceRateLimit(request,{bucket:"vendor-stall-size",limit:20,windowMs:600000,identity:auth.user.id});
  if (limited) return limited;
  const parsed = requestSize.safeParse(await request.json().catch(()=>null));
  if (!parsed.success || !validSize(parsed.data)) return fail(400);
  try {
    const db = createTypedAdminClient() as unknown as SupabaseClient;
    const {id} = await readMeasurements(db);
    const ok = await record(db,id,auth.user.id,parsed.data.version,{...parsed.data,kind:"request",vendor:auth.vendorId});
    return ok ? NextResponse.json({ok:true},{headers}) : fail(409);
  } catch { return fail(503); }
}
