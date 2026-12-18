import type { SupabaseClient } from "@supabase/supabase-js";
import { afterEach, expect, it, vi } from "vitest";
import { hashInviteToken } from "./shopInvites.server";
import { reshareInviteToken, resolveInviteHash } from "./reshareInvite.server";
import { InviteTokenSchema } from "./shopInvites";

afterEach(() => vi.unstubAllEnvs());

const SECRET = "test-invite-signing-secret-0123456789";
const original = "a".repeat(32);
const hash = hashInviteToken(original);
const id = "54a0257b-efac-4eaa-96d0-395ab9d0f704";
const db = { from: () => ({ select: () => ({ eq: () => ({
  maybeSingle: async () => ({ data: { token_hash: hash } }),
}) }) }) } as unknown as SupabaseClient;

it("発行時と再共有のURLが同じ招待に対応し、署名を書き換えたURLは無効", async () => {
  vi.stubEnv("INVITE_SIGNING_SECRET", SECRET);
  const token = reshareInviteToken(id, hash)!;
  expect(InviteTokenSchema.parse(token)).toBe(token);
  expect(await resolveInviteHash(db, original)).toBe(hash);
  expect(await resolveInviteHash(db, token)).toBe(hash);
  expect(await resolveInviteHash(db, token.slice(0, -1) + (token.endsWith("a") ? "b" : "a"))).toBeNull();
});

it("service role key では署名しない（招待専用の秘密だけを使う）", async () => {
  vi.stubEnv("INVITE_SIGNING_SECRET", "");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", SECRET);
  expect(reshareInviteToken(id, hash)).toBeNull();
});

it("秘密が無い・短いときは再共有URLを作らず、受け入れもしない。発行時のURLは使える", async () => {
  vi.stubEnv("INVITE_SIGNING_SECRET", SECRET);
  const token = reshareInviteToken(id, hash)!;

  vi.stubEnv("INVITE_SIGNING_SECRET", "too-short");
  expect(reshareInviteToken(id, hash)).toBeNull();
  expect(await resolveInviteHash(db, token)).toBeNull();
  expect(await resolveInviteHash(db, original)).toBe(hash);
});

it("秘密を入れ替えると、前の秘密で作った再共有URLは無効になる", async () => {
  vi.stubEnv("INVITE_SIGNING_SECRET", SECRET);
  const token = reshareInviteToken(id, hash)!;
  vi.stubEnv("INVITE_SIGNING_SECRET", `${SECRET}-rotated`);
  expect(await resolveInviteHash(db, token)).toBeNull();
});
