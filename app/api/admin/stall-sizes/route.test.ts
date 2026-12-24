import { expect,it,vi } from "vitest";
const {guard,record,read} = vi.hoisted(()=>({guard:vi.fn(),record:vi.fn(),read:vi.fn()}));
vi.mock("@/lib/admin/shopApiGuard",()=>({guardAdminWrite:guard}));
vi.mock("@/lib/auth/requireAdminApi",()=>({requireAdminApi:vi.fn()}));
vi.mock("@/lib/audit/logAdminAudit",()=>({logAdminAudit:vi.fn()}));
vi.mock("@/app/(public)/map/services/shopCache",()=>({revalidatePublicShops:vi.fn()}));
vi.mock("@/lib/market-schedule/markets.server",()=>({readScheduleVisibility:async()=>false}));
vi.mock("@/lib/market-schedule/read.server",()=>({readScheduleData:read}));
vi.mock("@/lib/market-schedule/stalls.server",()=>({record,readMeasurements:async()=>({
  version:1,items:[{kind:"site",location_id:"00000000-0000-4000-8000-000000000001",
    width_mm:2000,depth_mm:1500,bearing:90,latitude:33.56,longitude:133.53,clearance:"verified"}],
})}));
import {POST} from "./route";

it("管理者・版・寸法を再確認してから一度だけ保存する",async()=>{
  const location="00000000-0000-4000-8000-000000000001";
  const membershipId="00000000-0000-4000-8000-000000000002";
  const date="2027-01-03";
  const ctx={adminClient:{},user:{id:"actor"}};
  const marketId="00000000-0000-4000-8000-000000000003";
  const body={marketId,location,membershipId,date,version:1,kind:"allocation",enabled:false,mode:"set",expected:null,width:2000,depth:1500};
  const save=()=>POST(new Request("https://example.test",{method:"POST"}));
  read.mockResolvedValue({market:{id:marketId,weekday:0},places:[{id:location,latitude:33.56,longitude:133.53}],vendors:[],rules:[],overrides:[],
    memberships:[{id:membershipId,location_id:location,vendor_id:"v"}],
    periods:[{membership_id:membershipId,starts_on:date,ends_on:null}]});
  guard.mockResolvedValueOnce({error:new Response(null,{status:403})})
    .mockResolvedValueOnce({ctx,body:{...body,version:0}})
    .mockResolvedValueOnce({ctx,body:{...body,width:2500}})
    .mockResolvedValueOnce({ctx,body:{...body,marketId:undefined}})
    .mockResolvedValue({ctx,body});
  expect((await save()).status).toBe(403);
  expect((await save()).status).toBe(409);
  expect((await save()).status).toBe(409);
  expect((await save()).status).toBe(400);
  expect(record).not.toHaveBeenCalled();
  record.mockResolvedValue(true);
  expect((await save()).status).toBe(200);
  expect(record).toHaveBeenCalledTimes(1);
  expect(read).toHaveBeenLastCalledWith({},{marketId});
  expect(record.mock.calls[0][1]).toBe(marketId);
});
