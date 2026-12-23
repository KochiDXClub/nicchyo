import { NextResponse } from "next/server";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import { guardAdminWrite } from "@/lib/admin/shopApiGuard";
import { requireAdminApi } from "@/lib/auth/requireAdminApi";
import { privateNoStoreHeaders } from "@/lib/http/cacheHeaders";
import { revalidatePublicShops } from "@/app/(public)/map/services/shopCache";
import { logAdminAudit } from "@/lib/audit/logAdminAudit";
import { readScheduleData } from "@/lib/market-schedule/read.server";
import { readMeasurements, record } from "@/lib/market-schedule/stalls.server";
import { stallPlan, validSize } from "@/lib/market-schedule/stalls";
import { isMarketDate } from "@/lib/market-schedule/calendar";
import { planFor } from "@/lib/market-schedule/dayPlan";
import { readScheduleVisibility } from "@/lib/market-schedule/markets.server";

const headers = privateNoStoreHeaders();
const fail = (status: number) => NextResponse.json({error: "寸法・予定を確認してください"},{status,headers});
const uuid = z.string().uuid();
const day = z.string().refine(isMarketDate);
const size = {marketId:uuid,version:z.number().int().nonnegative(), width:z.number().nullable(),depth:z.number().nullable()};
const schema = z.discriminatedUnion("kind",[
  z.object({...size,kind:z.literal("request"),vendor:uuid,date:day.nullable()}),
  z.object({...size,kind:z.literal("site"),location:uuid,bearing:z.number().int().min(0).max(179).nullable(),
    clearance:z.enum(["unknown","verified","blocked"]),latitude:z.number().nullable(),longitude:z.number().nullable()}),
  z.object({...size,kind:z.literal("allocation"),location:uuid,date:day,membershipId:uuid.nullable(),
    expected:z.number().int().positive().nullable(),mode:z.enum(["set","clear"]),enabled:z.boolean()}),
]);

export async function GET(request: Request) {
  const auth = await requireAdminApi();
  if ("error" in auth) return auth.error;
  const market = uuid.safeParse(new URL(request.url).searchParams.get("market"));
  if (!market.success) return fail(400);
  try {
    return NextResponse.json(await readMeasurements(auth.adminClient as unknown as SupabaseClient,market.data),{headers});
  } catch { return fail(503); }
}

export async function POST(request: Request) {
  const guard = await guardAdminWrite(request,{bucket:"admin-stall-sizes",limit:120,json:true});
  if ("error" in guard) return guard.error;
  const input = schema.safeParse(guard.body);
  if (!input.success || !validSize(input.data)) return fail(400);
  const body = input.data;
  const {ctx} = guard;
  const db = ctx.adminClient as unknown as SupabaseClient;
  try {
    const state = await readMeasurements(db,body.marketId);
    if (body.version !== state.version) return fail(409);
    let payload: object = body;
    if (body.kind === "allocation") {
      const schedule = await readScheduleData(db,{marketId:body.marketId});
      if (!schedule.market) return fail(409);
      const enabled = await readScheduleVisibility(schedule.market);
      const plan = planFor({...schedule,enabled},body.date);
      const row = plan.byId.get(body.location);
      if (!row || enabled !== body.enabled || row.state === "market_closed") return fail(409);
      const choice = body.membershipId ?? (body.mode === "clear" ? "clear" : "closed");
      const edit = plan.edit(body.location,choice);
      const resizing = choice === edit.current && row.state === "scheduled" && !!body.membershipId;
      if ((!edit.valid && !resizing) || edit.change.expected !== body.expected ||
          edit.change.membershipId !== body.membershipId || edit.change.mode !== body.mode) return fail(409);
      const sizes = stallPlan(schedule,body.date,state);
      const member = schedule.memberships.find(m => m.id === body.membershipId);
      if (!member && body.width !== null) return fail(400);
      if (member) {
        const desired = sizes.desired(member.vendor_id);
        const fit = sizes.assess(body.location,body);
        if (sizes.assess(body.location,desired).startsWith("不可") || fit.startsWith("不可") ||
            (body.width && (!fit.startsWith("候補") || body.width < (desired.width ?? 0) || body.depth! < (desired.depth ?? 0)))) return fail(409);
        const site = sizes.sites.get(body.location);
        payload = {...body,bearing:site?.bearing,latitude:site?.latitude,longitude:site?.longitude};
      }
    }
    if (!await record(db,body.marketId,ctx.user.id,body.version,payload)) return fail(409);
    if (body.kind === "allocation") revalidatePublicShops();
    await logAdminAudit(ctx.adminClient,{id:ctx.user.id,email:ctx.user.email,role:ctx.role},{
      action:"market_schedule_edit",targetType:"market_schedule",targetId:body.kind==="request"?body.vendor:body.location,
      details:JSON.stringify(body),ipAddress:ctx.ip,
    });
    return NextResponse.json({ok:true},{headers});
  } catch { return fail(503); }
}
