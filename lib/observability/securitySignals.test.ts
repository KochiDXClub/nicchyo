// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { logEvent, resetRecentEventsForTest } from "./log";
import { getSecuritySignals } from "./securitySignals";

beforeEach(() => {
  resetRecentEventsForTest();
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

describe("getSecuritySignals", () => {
  it("何も無ければ 0", () => {
    expect(getSecuritySignals()).toMatchObject({
      adminUnauthenticated: 0,
      adminForbidden: 0,
      auditWriteFailed: 0,
    });
  });

  it("event ごとの回数を数える", () => {
    logEvent("warn", "security.admin_api_unauthenticated");
    logEvent("warn", "security.admin_api_unauthenticated");
    logEvent("warn", "security.admin_api_forbidden", { userId: "u" });
    logEvent("error", "audit.write_failed");
    const s = getSecuritySignals();
    expect(s).toMatchObject({ adminUnauthenticated: 2, adminForbidden: 1, auditWriteFailed: 1 });
    expect(Date.parse(s.since)).not.toBeNaN();
  });
});
