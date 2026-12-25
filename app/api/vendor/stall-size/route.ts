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
import { readPublicMarkets } from "@/lib/market/publicMarkets.server";

const permission = {permission:"store_edit"} as const;
const headers = privateNoStoreHeaders();
const fail = (status:number) => NextResponse.json({error:"希望寸法を確認してください。"},{status,headers});
const requestSize = z.object({marketId:z.string().uuid(),version:z.number().int().nonnegative(),width:z.number().nullable(),depth:z.number().nullable()}).strict();

export async function GET() {
  const auth = await requireVendorContext(permission);
  if (!auth.ok) return auth.response;
  try {
    const db = createTypedAdminClient();
    if (!db) return fail(503);
    // 希望は市ごと。公開前の市は出店者に見せない。
    const markets = await Promise.all((await readPublicMarkets(db)).map(async ({id,name})=>{
      const state = await readMeasurements(db as unknown as SupabaseClient,id);
      const own = state.items.find(r=>r.kind==="request" && r.vendor_id===auth.vendorId && r.market_date===null);
      return {id,name,version:state.version,...sizeOf(own)};
    }));
    return NextResponse.json({markets},{headers});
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
    const db = createTypedAdminClient();
    if (!db) return fail(503);
    const {marketId,...size} = parsed.data;
    if (!(await readPublicMarkets(db)).some(({id})=>id===marketId)) return fail(409);
    const ok = await record(db as unknown as SupabaseClient,marketId,auth.user.id,size.version,{...size,kind:"request",vendor:auth.vendorId});
    return ok ? NextResponse.json({ok:true},{headers}) : fail(409);
  } catch { return fail(503); }
}
