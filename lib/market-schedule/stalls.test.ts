import { describe, expect, it } from "vitest";
import { footprint, overlaps, sizeOf, stallPlan, toMm, validSize, type RecordSize } from "./stalls";
import type { ScheduleAdminData } from "./adminTypes";

const date = "2027-01-03";
const site: RecordSize = { kind:"site",location_id:"a",vendor_id:null,market_date:null,width_mm:2000,depth_mm:1500,
  bearing:90,latitude:33.56,longitude:133.53,clearance:"verified",assignment_revision:null };
const data: ScheduleAdminData = {
  places:["a","b"].map((id,i)=>({id,store_number:i+1,latitude:site.latitude,longitude:site.longitude,official_number:null,
    branch_number:null,place_name:null,district:null})),
  vendors:[], memberships:[{id:"m",location_id:"a",vendor_id:"v",vendor_number:1}],
  periods:[{id:"p",membership_id:"m",starts_on:date,ends_on:null}],rules:[],
  overrides:[{location_id:"a",market_date:date,membership_id:"m",revision:2,is_cleared:false,updated_at:""}],
};
const assigned: RecordSize = {...site,kind:"allocation",vendor_id:"v",market_date:date,assignment_revision:2};
const request: RecordSize = {...site,kind:"request",vendor_id:"v",location_id:null,width_mm:2500};

describe("出店寸法",()=>{
  it("整数mmのみ。片側だけ・ゼロ・負数・過大な値を保存しない",()=>{
    expect(toMm("2.501")).toBe(2501);
    for (const width of [null,0,-1,30001,1.2,toMm("1.0001")]) expect(validSize({width,depth:1500})).toBe(false);
    expect(validSize({width:null,depth:null})).toBe(true);
  });
  it("同じ場所で2mは候補、2.5mは不可。未確認を候補にしない",()=>{
    const p=stallPlan(data,date,{version:1,items:[site]});
    expect(p.assess("a",sizeOf(site))).toMatch(/^候補/);
    expect(p.assess("a",sizeOf(request))).toMatch(/^不可/);
    expect(p.assess("b",sizeOf(request))).toMatch(/^要確認/);
    expect(p.assess("a",sizeOf())).toMatch(/^要確認/);
  });
  it("希望の例外と確定済みの寸法を混ぜず、予定変更後は古い寸法を適用しない",()=>{
    const state={version:2,items:[request,assigned,{...request,market_date:date,width_mm:1800}]};
    const p=stallPlan(data,date,state);
    expect(p.desired("v").width).toBe(1800);
    expect(p.allocations.get("a")?.width_mm).toBe(2000);
    expect(stallPlan(data,"2027-01-10",state).desired("v").width).toBe(2500);
    expect(stallPlan({...data,overrides:[{...data.overrides[0],revision:3}]},date,state).shapes.size).toBe(0);
  });
  it("隣接する確定区画との重なり、向き、離れた配置を判別する",()=>{
    const p=stallPlan(data,date,{version:1,items:[assigned,{...site,location_id:"b",bearing:15}]});
    expect(p.assess("b",sizeOf(site))).toContain("重複");
    expect(overlaps(p.shapes.get("a")!,footprint({...site,longitude:133.54},sizeOf(site))!)).toBe(false);
  });
  it("辺が接するだけの隣の区画を重複にしない。2cmの食い込みは重複にする",()=>{
    const next=(bearing:number,metres:number)=>{
      const a=bearing*Math.PI/180;
      return {...site,bearing,latitude:site.latitude!+metres*Math.cos(a)/111320,
        longitude:site.longitude!+metres*Math.sin(a)/(111320*Math.cos(site.latitude!*Math.PI/180))};
    };
    for (let bearing=0;bearing<180;bearing++) {
      const here=footprint({...site,bearing},sizeOf(site))!;
      expect(overlaps(here,footprint(next(bearing,2),sizeOf(site))!)).toBe(false);
      expect(overlaps(here,footprint(next(bearing,1.98),sizeOf(site))!)).toBe(true);
    }
  });
  it("区画を動かしたあとは、以前の位置の実線を出さず、記録した寸法は残す",()=>{
    const moved={...data,places:data.places.map(p=>p.id==="a"?{...p,latitude:33.57}:p)};
    const p=stallPlan(moved,date,{version:1,items:[site,assigned]});
    expect(p.shapes.size).toBe(0);
    expect(p.allocations.get("a")?.width_mm).toBe(2000);
    expect(p.assess("a",sizeOf(site))).toMatch(/^要確認/);
  });
});
