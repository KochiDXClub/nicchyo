import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET, POST } from "./route";
import { PATCH } from "./[id]/route";

const mocks = vi.hoisted(() => ({
  requireCityApi: vi.fn(),
  loadStoryOccurrences: vi.fn(),
  enforceRateLimit: vi.fn(),
  logAdminAudit: vi.fn(),
}));

vi.mock("@/lib/auth/requireCityApi", () => ({ requireCityApi: mocks.requireCityApi }));
vi.mock("@/lib/story/occurrences.server", () => ({ loadStoryOccurrences: mocks.loadStoryOccurrences }));
vi.mock("@/lib/security/rateLimit", () => ({ enforceRateLimit: mocks.enforceRateLimit, getClientIp: () => "unknown" }));
vi.mock("@/lib/audit/logAdminAudit", () => ({ logAdminAudit: mocks.logAdminAudit }));

const sunday = "00000000-0000-0000-0000-000000000001";
const thursday = "00000000-0000-0000-0000-000000000002";
const notice = "00000000-0000-0000-0000-000000000003";
const actor = "staff-user";
const date = "2026-12-17";
const choices = [
  { marketId: thursday, marketSlug: "mokuyo", marketName: "木曜市", date, status: "closed", count: 10 },
  { marketId: sunday, marketSlug: "nichiyo", marketName: "日曜市", date: "2026-12-20", status: "open", count: 2 },
];
const titleBody = { title: " 件名 ", body: " 本文 ", published: false };
const dbNotice = { id: notice, market_id: thursday, event_date: date, title: "件名", description: "本文", is_published: false };

function fakeDb() {
  const notices = {
    eq: vi.fn().mockReturnThis(), is: vi.fn().mockReturnThis(), in: vi.fn().mockReturnThis(),
    order: vi.fn().mockReturnThis(), insert: vi.fn().mockReturnThis(), select: vi.fn().mockReturnThis(),
    update: vi.fn().mockReturnThis(), single: vi.fn().mockResolvedValue({ data: { id: notice } }),
    maybeSingle: vi.fn().mockResolvedValue({ data: { id: notice } }),
    range: vi.fn().mockResolvedValue({ data: [dbNotice] }),
  };
  const markets = {
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockResolvedValue({ data: [{ id: sunday }, { id: thursday }] }),
  };
  return { notices, markets, from: vi.fn((table: string) => table === "markets" ? markets : notices) };
}

const params = Promise.resolve({ id: notice });
function request(body: unknown, method = "POST", origin = "https://nicchyo.test") {
  return new Request("https://nicchyo.test/api/city/story-notices", {
    method, body: JSON.stringify(body), headers: { origin, "content-type": "application/json" },
  });
}

describe("開催回のお知らせ (city API)", () => {
  let db: ReturnType<typeof fakeDb>;

  beforeEach(() => {
    vi.resetAllMocks();
    db = fakeDb();
    mocks.requireCityApi.mockResolvedValue({ user: { id: actor }, role: "city_official", adminClient: db });
    mocks.loadStoryOccurrences.mockResolvedValue({ occurrences: choices });
  });

  it("returns both market occurrences, including closed dates, and does not disclose creators or unrelated fields", async () => {
    const res = await GET();
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
    expect(await res.json()).toEqual({
      occurrences: choices.map(({ count: _count, ...occurrence }) => occurrence),
      notices: [{ id: notice, marketId: thursday, date, title: "件名", body: "本文", published: false }],
    });
    expect(db.markets.eq).toHaveBeenCalledWith("is_public", true);
    expect(db.notices.eq).toHaveBeenCalledWith("category", "notice");
    expect(db.notices.eq).toHaveBeenCalledWith("created_by", actor);
    expect(db.notices.is).toHaveBeenCalledWith("end_date", null);
    expect(db.notices.in).toHaveBeenCalledWith("market_id", [sunday, thursday]);
  });

  it("lets admins list notices across staff accounts", async () => {
    mocks.requireCityApi.mockResolvedValue({ user: { id: actor }, role: "admin", adminClient: db });
    expect((await GET()).status).toBe(200);
    expect(db.notices.eq).not.toHaveBeenCalledWith("created_by", actor);
  });

  it("stores a draft for the exact closed Thursday occurrence, and audits the write", async () => {
    const res = await POST(request({ ...titleBody, marketId: thursday, date }));
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ ok: true });
    expect(mocks.loadStoryOccurrences).toHaveBeenCalledWith({ futureOnly: true });
    expect(db.notices.insert).toHaveBeenCalledWith({
      title: "件名", description: "本文", is_published: false, market_id: thursday,
      event_date: date, end_date: null, category: "notice", created_by: actor,
    });
    expect(mocks.logAdminAudit).toHaveBeenCalledWith(db, expect.objectContaining({ id: actor }), expect.objectContaining({ action: "event_created", targetId: notice }));
  });

  it.each([
    { ...titleBody, marketId: sunday, date },
    { ...titleBody, marketId: thursday, date, published: "true" },
    { title: "件名", body: "本文", marketId: thursday, date },
    { ...titleBody, marketId: thursday, date, body: "x".repeat(1001) },
  ])("rejects invalid input without writing", async (body) => {
    expect((await POST(request(body))).status).toBe(400);
    expect(db.notices.insert).not.toHaveBeenCalled();
  });

  it("does not write when occurrences cannot be verified", async () => {
    mocks.loadStoryOccurrences.mockRejectedValue(new Error("offline"));
    expect((await POST(request({ ...titleBody, marketId: thursday, date }))).status).toBe(503);
    expect(db.notices.insert).not.toHaveBeenCalled();
  });

  it("updates content and visibility without moving the occurrence or touching unrelated event types", async () => {
    const res = await PATCH(request({ ...titleBody, published: true }, "PATCH"), { params });
    expect(res.status).toBe(200);
    expect(db.notices.update).toHaveBeenCalledWith({ title: "件名", description: "本文", is_published: true });
    expect(db.notices.eq).toHaveBeenCalledWith("id", notice);
    expect(db.notices.eq).toHaveBeenCalledWith("category", "notice");
    expect(db.notices.is).toHaveBeenCalledWith("end_date", null);
    expect(db.notices.in).toHaveBeenCalledWith("market_id", [sunday, thursday]);
    expect(db.notices.eq).toHaveBeenCalledWith("created_by", actor);
    expect(mocks.logAdminAudit).toHaveBeenCalledWith(db, expect.objectContaining({ id: actor }), expect.objectContaining({ action: "event_updated", targetId: notice }));
  });

  it("does not acknowledge an update for a missing row or another staff member's notice", async () => {
    db.notices.maybeSingle.mockResolvedValue({ data: null });
    expect((await PATCH(request(titleBody, "PATCH"), { params })).status).toBe(404);
    expect(mocks.logAdminAudit).not.toHaveBeenCalled();
  });

  it("rejects attempts to move an occurrence and requests from another origin", async () => {
    expect((await PATCH(request({ ...titleBody, date }, "PATCH"), { params })).status).toBe(400);
    expect((await PATCH(request(titleBody, "PATCH", "https://external.test"), { params })).status).toBe(403);
    expect(db.notices.update).not.toHaveBeenCalled();
  });
});
