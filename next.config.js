/**
 * R2 の公開バケットの配信 URL（R2_PUBLIC_BASE_URL）を next/image に許可する。未設定なら何も足さない。
 * 店舗写真などが置かれる場所（docs/OBJECT_STORAGE.md）
 */
function r2RemotePatterns() {
  const raw = process.env.R2_PUBLIC_BASE_URL?.trim();
  if (!raw) return [];
  try {
    const url = new URL(raw);
    if (url.protocol !== 'https:') return [];
    const base = url.pathname.replace(/\/+$/, '');
    return [{ protocol: 'https', hostname: url.hostname, pathname: `${base}/**` }];
  } catch {
    return [];
  }
}

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: false, // Leaflet が開発モードで二重初期化されるのを防ぐ

  // R2 の公開バケットの配信 URL を、ブラウザの判定（lib/objectStorage/publicUrl.ts）にも渡す。秘密ではない
  // R2 のエンドポイントのホストは、非公開画像の署名 URL の判定（lib/vendorInquiries/constants.ts）に使う。
  // アカウント ID は署名 URL にもそのまま入るので秘密ではない
  env: {
    NEXT_PUBLIC_MEDIA_BASE_URL: process.env.R2_PUBLIC_BASE_URL?.trim() || '',
    NEXT_PUBLIC_R2_ENDPOINT_HOST: process.env.R2_ACCOUNT_ID?.trim()
      ? `${process.env.R2_ACCOUNT_ID.trim()}.r2.cloudflarestorage.com`
      : '',
  },

  // next dev が AGENTS.md に Next.js 用の案内ブロックを自動で書き足すのを止める。
  // AGENTS.md はチームで管理しているため、dev を起動するたびに未コミットの差分が出ないようにする。
  agentRules: false,

  experimental: {
    // 直前に見たページの内容を一定時間クライアントに残す（Next 15 以降の既定は 0 秒＝残さない）。
    // マップ→相談→マップのように戻ってきたときにサーバー往復ぶんを丸ごと省ける。
    // サーバー側で描いた内容が最大 30 秒古いままになりうるので、
    // ログアウト時は AuthContext から router.refresh() で必ず捨てる。
    staleTimes: { dynamic: 30 },
  },

  // 画像最適化設定
  images: {
    // 形式ごとに変換・キャッシュされるため、1形式に絞って変換回数と取得回数を減らす（#663）
    formats: ['image/webp'],
    deviceSizes: [640, 750, 828, 1080, 1200, 1920],
    imageSizes: [16, 32, 48, 64, 96, 128, 256, 384],
    minimumCacheTTL: 86400, // 店舗写真は出店者の更新時に ?v= 付きの新URLになる（管理者の差し替えは同URL。最大1日古い写真が残りうる）
    // 期限付きの近況写真（拡張子のない /api/stories/media/:id）は、変換先にコピーを残さない。
    localPatterns: ['/*', '/**/*'].map(pathname => ({ pathname: pathname + '.{png,jpg,jpeg,webp,avif,gif,svg,ico}' })),
    remotePatterns: [
      {
        // Supabase Storage（出店者がアップロードした店舗写真・投稿画像）
        protocol: 'https',
        hostname: '*.supabase.co',
        pathname: '/storage/v1/object/public/**',
      },
      {
        // Google アカウントの写真（出店者のアカウントの写真。lib/auth/displayName.ts の許可と同じ）
        protocol: 'https',
        hostname: 'lh3.googleusercontent.com',
        pathname: '/**',
      },
      ...r2RemotePatterns(),
    ],
  },

  // 本番環境の圧縮設定
  compress: true,

  // パフォーマンス最適化
  poweredByHeader: false, // X-Powered-By ヘッダーを無効化（セキュリティ向上）


  // /news は「お知らせ」一覧ページ。以前の /news → /calendar の恒久転送は外した（#1014）
  async redirects() {
    return [
      // 独立した開催カレンダーは近況へ統合。既存URLの言語とクエリは維持する。
      { source: '/calendar', destination: '/story', permanent: true },
      { source: '/en/calendar', destination: '/en/story', permanent: true },
      // 店舗のQRコードは店舗管理（一覧と詳細）に統合した
      {
        source: '/admin/shop-claims',
        destination: '/admin/shops',
        permanent: true,
      },
      // 近況を出す画面と投稿履歴は /vendor/posts の1ページにまとめた
      {
        source: '/vendor/post/new',
        destination: '/vendor/posts',
        permanent: true,
      },
      // 旧ことづて投稿ページ（/posts、モックデータのみで導線も無かった）は削除した。近況（/story）へ転送する
      {
        source: '/posts',
        destination: '/story',
        permanent: true,
      },
      // 旧店舗検索ページ（/search）は、地図の検索（/map?q= ・ /map?category=）に一本化した。
      // 保存済みのリンクや検索エンジンに残る古いURLを、検索語（?q=）ごと地図へ転送する
      {
        source: '/search',
        destination: '/map',
        permanent: true,
      },
      // 買い物リストはお気に入りに一本化した。配ったQRコードや外部リンクが
      // /bag を指していても迷子にしない
      {
        source: '/bag',
        destination: '/favorites',
        permanent: true,
      },
      // 開催ステータス・予定の入稿は /admin/calendar に一本化した
      {
        source: '/admin/market-days',
        destination: '/admin/calendar',
        permanent: true,
      },
      {
        source: '/admin/events',
        destination: '/admin/calendar',
        permanent: true,
      },
      // 出店者の分析は1ページにまとめた。ブックマークや使い方ガイドの古いリンクを迷子にしない
      {
        source: '/vendor/analytics/:page(time|products|ai|input)',
        destination: '/vendor/analytics',
        permanent: true,
      },
    ];
  },

  // セキュリティヘッダー（CSPはproxy.tsでnonce付きで動的に設定）
  async headers() {
    return [
      {
        // 全ページ共通セキュリティヘッダー
        source: '/:path*',
        headers: [
          {
            key: 'X-DNS-Prefetch-Control',
            value: 'on'
          },
          {
            key: 'X-Content-Type-Options',
            value: 'nosniff'
          },
          {
            key: 'Referrer-Policy',
            value: 'origin-when-cross-origin'
          },
          {
            key: 'Strict-Transport-Security',
            value: 'max-age=63072000; includeSubDomains; preload'
          },
          {
            key: 'Permissions-Policy',
            value: 'camera=(), microphone=(), geolocation=(self)'
          },
          {
            key: 'Cross-Origin-Opener-Policy',
            value: 'same-origin'
          },
        ],
      },
      {
        // 地図の Worker と建物・背景画像。ファイル名にハッシュが無く immutable にできないので、
        // 1 日はそのまま使い、その後は裏で再取得しつつ古いものを返す
        source: '/maplibre/:path*',
        headers: [
          {
            key: 'Cache-Control',
            value: 'public, max-age=86400, stale-while-revalidate=604800'
          },
        ],
      },
      {
        source: '/images/maps/:path*',
        headers: [
          {
            key: 'Cache-Control',
            value: 'public, max-age=86400, stale-while-revalidate=604800'
          },
        ],
      },
      {
        // iframe 埋め込みは原則禁止（/map 以外は無条件）。
        source: '/:path((?!map$).*)',
        headers: [
          {
            key: 'X-Frame-Options',
            value: 'DENY'
          },
        ],
      },
      {
        // /map も原則禁止。
        // 例外は管理画面の計測ページ（/admin/map-perf）が同一オリジンで読み込む /map?perf=1 だけで、
        // そのときは proxy.ts の CSP frame-ancestors 'self' に委ねる（CSP があれば X-Frame-Options は無視される）。
        source: '/map',
        missing: [{ type: 'query', key: 'perf', value: '1' }],
        headers: [
          {
            key: 'X-Frame-Options',
            value: 'DENY'
          },
        ],
      },
    ];
  },
};

module.exports = nextConfig;
