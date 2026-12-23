import { it,expect,vi } from "vitest";
const auth = vi.hoisted(()=>vi.fn());
const record = vi.hoisted(()=>vi.fn().mockResolvedValue(true));
vi.mock("@/lib/vendor/shopContext.server",()=>({requireVendorContext:auth}));
vi.mock("@/lib/security/requestGuards",()=>({requireSameOrigin:()=>({ok:true})}));
vi.mock("@/lib/security/rateLimit",()=>({enforceRateLimit:async()=>null}));
vi.mock("@/lib/supabase/adminClient",()=>({createTypedAdminClient:()=>({})}));
vi.mock("@/lib/market-schedule/stalls.server",()=>({record,readMeasurements:async()=>({version:3,items:[
  {kind:"request",vendor_id:"other",market_date:null,width_mm:2500,depth_mm:1500},
]})}));
vi.mock("@/lib/market/publicMarkets.server",()=>({readPublicMarkets:async()=>[{id:"00000000-0000-4000-8000-000000000001",name:"日曜市"}]}));
import {GET,POST} from "./route";

it("店舗編集権限を要求し、他店の希望は返さず本人の通常値だけを保存する",async()=>{
  const send=(body:object)=>POST(new Request("https://example.test",{method:"POST",body:JSON.stringify(body)}));
  const marketId="00000000-0000-4000-8000-000000000001";
  const size={marketId,version:3,width:2000,depth:1500};
  auth.mockResolvedValueOnce({ok:false,response:new Response(null,{status:403})});
  expect((await send(size)).status).toBe(403);
  expect(auth).toHaveBeenCalledWith({permission:"store_edit"});
  auth.mockResolvedValue({ok:true,user:{id:"u"},vendorId:"own"});
  expect(await (await GET()).json()).toEqual({markets:[{id:marketId,name:"日曜市",width:null,depth:null,version:3}]});
  expect((await send({...size,vendor:"other"})).status).toBe(400);
  expect((await send({...size,marketId:"00000000-0000-4000-8000-000000000002"})).status).toBe(409);
  expect(record).not.toHaveBeenCalled();
  expect((await send(size)).ok).toBe(true);
  expect(record).toHaveBeenCalledWith({},marketId,"u",3,{version:3,width:2000,depth:1500,kind:"request",vendor:"own"});
});
