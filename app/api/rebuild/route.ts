import { noStoreHeaders } from "@/lib/http/cacheHeaders";
import { authorizeAdmin } from "@/lib/auth/requireAdminApi";
import { enforceRateLimit } from "@/lib/security/rateLimit";
import { requireSameOrigin } from "@/lib/security/requestGuards";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Notion で書いた「取り組み」をサイトに反映する「サイト更新ボタン」（docs/NOTION_ACTIVITIES.md）。
 *
 * - GET  /api/rebuild : 確認ページを出すだけ（リンクのプレビュー等で誤ってビルドしないため）
 * - POST /api/rebuild : 確認ページのフォームから送られ、Vercel の Deploy Hook を叩いて再ビルドする
 *
 * 押せるのは nicchyo に管理者でログインしている人だけ（Google ログイン → 管理者ロール）。
 * 誰でも押せると、Vercel の「1日100デプロイ」の上限を外から使い切られるため。
 * 念のため、サイト全体の回数も絞る（1時間3回・1日10回。IP に関係なく数える）。
 * 全体の回数は Upstash で数える（未設定だとインスタンスごとの数え方になり、上限が甘くなる）。
 * このリポジトリは公開なので、Deploy Hook の URL はコードに書かず環境変数にだけ置く
 * （URL が知られると、このページを通さずに直接ビルドを起こせるため）。
 *
 * サイトの CSP（proxy.ts）はインラインスクリプトを許さないため、JS を使わず素の form で送る。
 */

const hook = () => process.env.VERCEL_DEPLOY_HOOK?.trim() ?? "";
function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

type PageState =
  | { kind: "confirm" }
  | { kind: "done" }
  | { kind: "error"; message: string }
  | { kind: "login" };

function page(state: PageState, status = 200) {
  const body =
    state.kind === "confirm"
      ? `<div class="mark">🔄</div>
  <h1>サイトを更新する</h1>
  <p>Notion で編集した「取り組み」をサイト（/activities）に反映します。<br>ボタンを押すと再ビルドが始まり、<b>数分ほど</b>で反映されます。</p>
  <form method="post" action="/api/rebuild">
    <button type="submit">サイトを更新する</button>
  </form>`
      : state.kind === "done"
        ? `<div class="mark">✅</div>
  <h1 class="ok">更新を開始しました</h1>
  <p>数分ほどで <a href="/activities">/activities</a> に反映されます。<br>このページは閉じて大丈夫です。</p>`
        : state.kind === "login"
          ? `<div class="mark">🔒</div>
  <h1>管理者のログインが必要です</h1>
  <p>サイトの更新は nicchyo の管理者だけができます。<br>管理者の Google アカウントでログインしてから、もう一度 Notion のリンクを開いてください。</p>
  <p><a href="/login">ログインする</a></p>`
          : `<div class="mark">⚠️</div>
  <h1 class="err">更新できませんでした</h1>
  <p>${escapeHtml(state.message)}</p>`;

  const html = `<!doctype html>
<html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex">
<title>サイト更新｜nicchyo</title>
<style>
  body{font-family:'Hiragino Kaku Gothic ProN','Noto Sans JP',sans-serif;background:#f7f1e8;color:#40230e;margin:0;display:flex;min-height:100vh;align-items:center;justify-content:center}
  .card{background:#fff;border:1px solid #ead8c0;border-radius:16px;box-shadow:0 4px 24px rgba(102,58,20,.08);padding:40px;max-width:440px;width:calc(100% - 40px);text-align:center}
  h1{font-size:20px;margin:0 0 10px}
  p{color:#57534e;line-height:1.8;font-size:14px;margin:0 0 24px}
  button{font:inherit;font-weight:700;font-size:16px;color:#fff;background:#8a5129;border:0;border-radius:10px;padding:14px 28px;cursor:pointer}
  button:hover{background:#6f3a16}
  .ok{color:#3f7d3a} .err{color:#b42318}
  .mark{font-size:40px;margin-bottom:8px}
  a{color:#8a5129}
</style></head><body><div class="card">
${body}
</div></body></html>`;

  return new Response(html, {
    status,
    headers: {
      "content-type": "text/html; charset=utf-8",
      ...noStoreHeaders(),
      // no-referrer にするとフォーム送信の Origin が null になり requireSameOrigin で弾かれるので same-origin にする
      "referrer-policy": "same-origin",
    },
  });
}

const REBUILD_LIMITS = [
  {
    bucket: "rebuild-hour",
    limit: 3,
    windowMs: 60 * 60 * 1000,
    message: "この1時間に何度も更新されたため止めました。しばらく待ってからやり直してください。",
  },
  {
    bucket: "rebuild-day",
    limit: 10,
    windowMs: 24 * 60 * 60 * 1000,
    message: "今日の更新の回数の上限に達しました。明日になるとまた押せます。急ぐときは Vercel の Redeploy を使ってください。",
  },
];

const NOT_CONFIGURED = "サーバーに VERCEL_DEPLOY_HOOK が設定されていません。docs/NOTION_ACTIVITIES.md を見て設定してください。";

export async function GET() {
  const { user } = await authorizeAdmin();
  if (!user) return page({ kind: "login" }, 403);
  if (!hook()) return page({ kind: "error", message: NOT_CONFIGURED }, 503);
  return page({ kind: "confirm" });
}

export async function POST(request: Request) {
  const origin = requireSameOrigin(request);
  if (!origin.ok) return origin.response;

  const { user } = await authorizeAdmin();
  if (!user) return page({ kind: "login" }, 403);

  // 管理者どうしで連打しても上限を使い切らないよう、identity でサイト全体を1つとして数える。
  // ビルドは数分かかるので1時間3回あれば足り、1日10回なら上限（100）をほとんど使わない
  for (const limit of REBUILD_LIMITS) {
    const rateLimited = await enforceRateLimit(request, { ...limit, identity: "global" });
    if (rateLimited) return page({ kind: "error", message: limit.message }, 429);
  }

  if (!hook()) return page({ kind: "error", message: NOT_CONFIGURED }, 503);

  try {
    const res = await fetch(hook(), { method: "POST", signal: AbortSignal.timeout(10_000) });
    if (!res.ok) {
      console.error(`[rebuild] Deploy Hook が ${res.status} を返しました`);
      return page({ kind: "error", message: `Vercel が更新を受け付けませんでした（${res.status}）。` }, 502);
    }
  } catch (e) {
    console.error("[rebuild] Deploy Hook の呼び出しに失敗しました", e);
    return page({ kind: "error", message: "Vercel に接続できませんでした。少し待ってからやり直してください。" }, 502);
  }

  return page({ kind: "done" });
}
