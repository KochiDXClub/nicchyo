/**
 * 管理者向け API ルートの認可ガード
 *
 * 同じ実装が API ルートごとにコピーされていくと、片方だけ直して片方が
 * 取り残される形の劣化が起きる。認可の判定はここ1箇所に置く。
 *
 * ロール判定は lib/auth/permissions.ts の getRole() を使う。
 * user_metadata は改ざん可能なため判定に使わない（AuthContext と同じ方針）。
 */
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import type { SupabaseClient, User } from "@supabase/supabase-js";
import { createTypedAdminClient } from "@/lib/supabase/adminClient";
import { createClient as createServerClient } from "@/utils/supabase/server";
import type { DatabaseWithExtensions } from "@/types/database.extensions";
import { logEvent } from "@/lib/observability/log";
import { getRole, isAdmin, isModerator } from "./permissions";

export type AdminApiContext = {
  // 検証済みセッションの User をそのまま渡す。id だけに絞ると、監査ログに
  // actor_email / actor_role を書きたくなったときに型で到達できない
  user: User;
  /** getRole(user) の結果。監査ログの actor_role にそのまま入れる */
  role: string | null;
  /** RLS をバイパスする service role クライアント */
  adminClient: SupabaseClient<DatabaseWithExtensions>;
};

export function createAdminServiceClient(
  supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL,
): SupabaseClient<DatabaseWithExtensions> {
  const client = createTypedAdminClient(supabaseUrl);
  if (!client) {
    throw new Error("Supabase service role env vars are missing.");
  }
  return client;
}

/**
 * admin ロールでなければ 401 を返す。
 *
 * ```ts
 * const auth = await requireAdminApi();
 * if ("error" in auth) return auth.error;
 * // auth.user / auth.adminClient が使える
 * ```
 */
export async function requireAdminApi(): Promise<
  AdminApiContext | { error: NextResponse }
> {
  const { user } = await authorizeAdmin();
  if (!user) {
    return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  }

  return { user, role: getRole(user), adminClient: createAdminServiceClient() };
}

/**
 * admin ロールでなければ弾く、requireAdminApi() の簡易版。
 *
 * 呼び出し側で `{ user, error }` の形をそのまま使い続けている既存ルートが
 * 多いため、そちらに合わせた戻り値の形で用意している
 * （エラーを NextResponse ではなく文字列で返す。呼び出し側は自前で
 * `NextResponse.json({ error }, { status: 403 })` 等に変換する）。
 * `adminClient` は含まないので、必要なら `@/lib/supabase/adminClient` の
 * createAdminClient() を別途呼ぶこと。
 *
 * 新規に書くルートは requireAdminApi() を使うことを推奨する
 * （adminClient・role がまとめて手に入り、401レスポンスも直接返せるため）。
 * これは、既に authorizeAdmin() の形で書かれている既存ルート向けの
 * 共通化用エクスポート（Issue: 共通化調査で見つかった重複）。
 */
export async function authorizeAdmin(
  sessionClient?: ReturnType<typeof createServerClient>,
): Promise<
  { user: User; error: null } | { user: null; error: string }
> {
  const supabase = sessionClient ?? createServerClient(await cookies());
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user || !isAdmin(getRole(user))) {
    // 拒否の記録。メール・IP は残さず、認証なし／権限不足の区別と user id だけにする
    // 回数を「未ログイン」と「ログイン済みだが管理者でない」に分けて数える（後者のほうが注目に値する）
    logEvent("warn", user ? "security.admin_api_forbidden" : "security.admin_api_unauthenticated", {
      userId: user?.id ?? null,
      role: user ? getRole(user) : null,
    });
    return { user: null, error: "Forbidden" };
  }
  return { user, error: null };
}

/**
 * moderator 以上（moderator・admin）でなければ弾く。authorizeAdmin() と同じ戻り値の形。
 * 通報・問い合わせ・通知・出店者からの連絡など、運営（admin/moderator）が扱う API で使う。
 */
export async function authorizeModerator(
  sessionClient?: ReturnType<typeof createServerClient>,
): Promise<
  { user: User; error: null } | { user: null; error: string }
> {
  const supabase = sessionClient ?? createServerClient(await cookies());
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user || !isModerator(getRole(user))) return { user: null, error: "Forbidden" };
  return { user, error: null };
}

/**
 * createAdminServiceClient() の env未設定時版。例外を投げず null を返す。
 *
 * 「env が無ければ 503 を返して終わる」ルートで使う（呼び出し側で
 * `if (!dc) return NextResponse.json(..., { status: 503 })` のように書ける）。
 * DatabaseWithExtensions の型が必要な箇所での createAdminClient() の
 * 再実装（env未設定チェック＋createServiceClient呼び出し）が何箇所かに
 * あったため、ここに1本化する。
 */
export function createAdminServiceClientOrNull(): SupabaseClient<DatabaseWithExtensions> | null {
  try {
    return createAdminServiceClient();
  } catch {
    return null;
  }
}
