import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { createClient as createServerClient } from "@/utils/supabase/server";
import { authorizeAdmin } from "@/lib/auth/requireAdminApi";
import { createAdminClient } from "@/lib/supabase/adminClient";

type AdminDataClient = NonNullable<ReturnType<typeof createAdminClient>>;

/**
 * /api/admin/content 系の入口: 管理者かを確かめ、書き込みに使うサービスロールのクライアントを返す。
 *
 * サービスキーが無いときは 503。ログイン中の利用者の権限に落とすと、RLS で 0 件になっても
 * 「消した・変えた」と成功に見えてしまうため、そこで止める。
 */
export async function authorizeContentAdmin(): Promise<
  { ok: true; dc: AdminDataClient } | { ok: false; response: NextResponse }
> {
  const supabase = createServerClient(await cookies());
  const auth = await authorizeAdmin(supabase);
  if (!auth.user) {
    return { ok: false, response: NextResponse.json({ error: "Forbidden" }, { status: 403 }) };
  }
  const dc = createAdminClient();
  if (!dc) {
    return { ok: false, response: NextResponse.json({ error: "Service unavailable" }, { status: 503 }) };
  }
  return { ok: true, dc };
}
