import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

// purge_expired_personal_data を create or replace するたびに、前の版の処理を落としていないかを
// SQL の文面で確かめる（ローカルに Postgres が無くても CI で回せる静的チェック）。
const MIGRATIONS = join(process.cwd(), "supabase/migrations");
const PREVIOUS = readFileSync(join(MIGRATIONS, "20260930150000_create_vendor_help_logs.sql"), "utf-8");
const LATEST = readFileSync(join(MIGRATIONS, "20261007110000_privacy_retention_purge.sql"), "utf-8");

/** 関数本体の中の SQL 文（update / delete / perform）を、空白をそろえて取り出す */
function purgeStatements(sql: string): string[] {
  const start = sql.indexOf("create or replace function public.purge_expired_personal_data");
  const code = sql
    .slice(start)
    .split("\n")
    .filter((line) => !line.trim().startsWith("--"))
    .join("\n");
  return (code.match(/(?:update|delete from|perform)\s[^;]+;/g) ?? []).map((s) => s.replace(/\s+/g, " ").trim());
}

describe("20261007110000_privacy_retention_purge.sql", () => {
  it("前の版の purge 処理を1つも落としていない", () => {
    const previous = purgeStatements(PREVIOUS);
    const latest = purgeStatements(LATEST);
    expect(previous.length).toBeGreaterThan(8);
    for (const statement of previous) expect(latest).toContain(statement);
  });

  it("AI相談への評価・通報の自由記述・未対応の問い合わせ/通報の保持期限を足している", () => {
    const latest = purgeStatements(LATEST).join("\n");
    expect(latest).toContain(
      "update public.ai_consult_feedback set question_text = null, turn_text = null, comment = null"
    );
    expect(latest).toMatch(
      /update public\.reports set reporter_email = null, details = null .*created_at < now\(\) - interval '365 days'/
    );
    expect(latest).toMatch(
      /update public\.inquiries set email = null, name = null where \(email is not null or name is not null\) and created_at < now\(\) - interval '365 days'/
    );
    expect(latest).toContain("delete from public.vendor_help_logs where created_at < now() - interval '180 days'");
  });

  it("security definer のまま、anon / authenticated から直接実行できない", () => {
    expect(LATEST).toMatch(/security definer\s+set search_path = public/);
    for (const role of ["public", "anon", "authenticated"]) {
      expect(LATEST).toContain(`revoke execute on function public.purge_expired_personal_data() from ${role};`);
    }
  });
});

describe("20261113120000_fix_purge_missing_shop_interactions.sql", () => {
  const sql = readFileSync(join(MIGRATIONS, "20261113120000_fix_purge_missing_shop_interactions.sql"), "utf-8");

  it("削除済みテーブル shop_interactions を関数の中で参照しない（参照すると毎回丸ごと失敗する、#856）", () => {
    expect(purgeStatements(sql).join("\n")).not.toContain("shop_interactions");
  });

  it("shop_interactions 以外の、前の版（20261007110000）の処理を1つも落としていない", () => {
    const latest = purgeStatements(sql);
    const kept = purgeStatements(LATEST).filter((statement) => !statement.includes("shop_interactions"));
    expect(kept.length).toBeGreaterThan(10);
    for (const statement of kept) expect(latest).toContain(statement);
    expect(latest).toHaveLength(kept.length);
  });

  it("security definer のまま、anon / authenticated から直接実行できない", () => {
    expect(sql).toMatch(/security definer\s+set search_path = public/);
    for (const role of ["public", "anon", "authenticated"]) {
      expect(sql).toContain(`revoke execute on function public.purge_expired_personal_data() from ${role};`);
    }
  });
});

describe("20261117100000_purge_product_search_logs.sql", () => {
  const sql = readFileSync(join(MIGRATIONS, "20261117100000_purge_product_search_logs.sql"), "utf-8");
  const fixed = readFileSync(join(MIGRATIONS, "20261113120000_fix_purge_missing_shop_interactions.sql"), "utf-8");
  const SEARCH_LOG_PURGE = "delete from public.product_search_logs where searched_at < now() - interval '90 days';";

  it("前の版（20261113120000）の処理を1つも落とさず、検索ログの 90 日削除だけを足している（#923）", () => {
    const latest = purgeStatements(sql);
    const previous = purgeStatements(fixed);
    for (const statement of previous) expect(latest).toContain(statement);
    expect(latest).toContain(SEARCH_LOG_PURGE);
    expect(latest).toHaveLength(previous.length + 1);
  });

  it("削除済みテーブル shop_interactions を参照しない（#856 を戻さない）", () => {
    expect(purgeStatements(sql).join("\n")).not.toContain("shop_interactions");
  });

  it("security definer のまま、anon / authenticated から直接実行できない", () => {
    expect(sql).toMatch(/security definer\s+set search_path = public/);
    for (const role of ["public", "anon", "authenticated"]) {
      expect(sql).toContain(`revoke execute on function public.purge_expired_personal_data() from ${role};`);
    }
  });
});

describe("20261222120000_ai_consult_logs_fk_and_retention.sql", () => {
  const sql = readFileSync(join(MIGRATIONS, "20261222120000_ai_consult_logs_fk_and_retention.sql"), "utf-8");
  const previousSql = readFileSync(join(MIGRATIONS, "20261117100000_purge_product_search_logs.sql"), "utf-8");
  const VISITOR_KEY_PURGE =
    "update public.ai_consult_logs set visitor_key = null where visitor_key is not null and consulted_at < now() - interval '90 days';";
  const CONSULT_LOG_PURGE = "delete from public.ai_consult_logs where consulted_at < now() - interval '365 days';";

  it("前の版（20261117100000）の処理を1つも落とさず、AI相談ログの識別子 90 日・行 365 日の2つだけを足している（#1503）", () => {
    const latest = purgeStatements(sql);
    const previous = purgeStatements(previousSql);
    for (const statement of previous) expect(latest).toContain(statement);
    expect(latest).toContain(VISITOR_KEY_PURGE);
    expect(latest).toContain(CONSULT_LOG_PURGE);
    expect(latest).toHaveLength(previous.length + 2);
  });

  it("security definer のまま、anon / authenticated から直接実行できない", () => {
    expect(sql).toMatch(/security definer\s+set search_path = public/);
    for (const role of ["public", "anon", "authenticated"]) {
      expect(sql).toContain(`revoke execute on function public.purge_expired_personal_data() from ${role};`);
    }
  });
});
