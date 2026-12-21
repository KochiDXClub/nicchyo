"use client";

import { useEffect, useState, type ReactNode } from "react";
import Image from "next/image";
import Link from "next/link";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Store, Megaphone, ChevronRight, Sparkles, CalendarDays, ShoppingBasket } from "lucide-react";
import { useAuth } from "@/lib/auth/AuthContext";
import { hasShopPermission } from "@/lib/vendor/shopPermissions";
import { fetchVendorStore } from "@/app/vendor/_services/storeService";
import { fetchVendorPosts } from "@/app/vendor/_services/postsService";
import type { Post } from "@/app/vendor/_types";
import { NicchyoLogo } from "@/components/navigation/NicchyoLogoLink";
import MarketAttendanceCard from "@/components/vendor/MarketAttendanceCard";
import NextSundayMarket from "@/components/vendor/NextSundayMarket";
import VendorSeasonInvitation from "@/components/vendor/VendorSeasonInvitation";
import VendorBackdrop from "@/components/vendor/VendorBackdrop";
import VendorAskStage from "./ask/VendorAskStage";
import NoticeBanner from "./components/NoticeBanner";
import ShopIcon from "./components/ShopIcon";

/**
 * 質問（にちよさんが聞く）では拾わない項目。新規の出店者が店舗名や写真を
 * 入れないまま進まないよう、ここで案内する。質問で聞く項目（商品・決済など）は載せない。
 */
type SetupStep = {
  label: string;
  done: boolean;
  href: string;
};

type Summary = {
  shopName: string;
  shopImageUrl?: string;
};

export default function MyShopPage() {
  const { user } = useAuth();
  const vendorId = user?.vendorId;
  const reduceMotion = useReducedMotion();

  const [setupSteps, setSetupSteps] = useState<SetupStep[] | null>(null);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [posts, setPosts] = useState<Post[] | null>(null);
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    if (!vendorId) return;

    Promise.all([fetchVendorStore(vendorId), fetchVendorPosts(vendorId)])
      .then(([store, posts]) => {
        setPosts(posts);
        setSummary({
          shopName: store?.name?.trim() || "お店の名前は未設定",
          shopImageUrl: store?.shop_image_url,
        });

        if (!store) return;
        setSetupSteps([
          { label: "店舗名を設定する", done: !!store.name?.trim(), href: "/vendor/store" },
          { label: "出店予定日を設定する", done: store.schedule.length > 0, href: "/vendor/store" },
          { label: "店舗写真を追加する", done: !!store.shop_image_url, href: "/vendor/store" },
          { label: "最初の投稿をする", done: posts.length > 0, href: "/vendor/posts" },
        ]);
      })
      .catch(() => {
        // 取得失敗時は静かに非表示
      });
  }, [vendorId]);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 96);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const canEdit = hasShopPermission(user?.shopMembership, "store_edit");
  const canPost = hasShopPermission(user?.shopMembership, "post");
  const incompleteSteps = setupSteps?.filter((step) => !step.done && (step.href === "/vendor/posts" ? canPost : canEdit)) ?? [];
  const quickLinks = [
    ...(canEdit ? [
      { href: "/vendor/store?edit=weekly-products", icon: ShoppingBasket, label: "今週の商品" },
      { href: "/my-shop/schedule", icon: CalendarDays, label: "休みを登録" },
    ] : []),
    ...(canPost ? [{ href: "/vendor/posts", icon: Megaphone, label: "近況を出す" }] : []),
  ];

  const shopName = summary?.shopName ?? "";

  return (
    <div className="relative min-h-screen">
      <VendorBackdrop />

      {/* スクロールで現れる細いスティッキーバー */}
      <AnimatePresence>
        {scrolled && shopName && (
          <motion.div
            key="slimbar"
            initial={reduceMotion ? false : { y: -48, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={reduceMotion ? { opacity: 0 } : { y: -48, opacity: 0 }}
            transition={{ type: "spring", damping: 26, stiffness: 320 }}
            className="fixed inset-x-0 top-0 z-30 border-b border-amber-100/70 bg-white/85 backdrop-blur-md"
            style={{ paddingTop: "env(safe-area-inset-top, 0px)" }}
          >
            <div className="mx-auto flex max-w-3xl items-center gap-2.5 px-4 py-3">
              <ShopIcon imageUrl={summary?.shopImageUrl} size="sm" />
              <p className="truncate font-display text-base text-nicchyo-ink">{shopName}</p>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <div className="relative z-10 mx-auto w-full max-w-3xl px-4">
        {/* 上部：ロゴ → 店の名前と開催日 → お知らせ → 今週の準備 */}
        <header className="space-y-5 pb-6 pt-[calc(var(--safe-top,0px)+1rem)] sm:pt-[calc(var(--safe-top,0px)+1.5rem)]">
          <NicchyoLogo />
          <div className="flex items-center gap-4">
            <ShopIcon imageUrl={summary?.shopImageUrl} />
            <div className="min-w-0 space-y-1.5">
              <h1 className="truncate font-display text-[28px] leading-tight text-nicchyo-ink sm:text-3xl">
                {shopName || "お店のページ"}
              </h1>
              <NextSundayMarket />
            </div>
          </div>
        </header>

        {/* 運営・市役所からの、まだ確認していないお知らせ（無ければ何も出さない） */}
        {vendorId && (
          <div className="empty:hidden mb-6">
            <NoticeBanner />
          </div>
        )}

        {canEdit && vendorId && <MarketAttendanceCard key={`attendance:${vendorId}`} />}

        {quickLinks.length > 0 && (
          <section aria-labelledby="weekly-actions" className="mb-6">
            <h2 id="weekly-actions" className="mb-2 font-display text-lg text-nicchyo-ink">今週の準備</h2>
            <div className="flex flex-wrap gap-2">
              {quickLinks.map(({ href, icon: Icon, label }) => (
                <Link
                  key={href}
                  href={href}
                  className="flex min-h-16 min-w-0 flex-1 flex-col items-center justify-center gap-1.5 rounded-card border border-amber-200 bg-white px-2 py-3 text-center text-sm font-bold leading-tight text-amber-900 shadow-card transition hover:bg-amber-50 active:bg-amber-100"
                >
                  <Icon size={21} aria-hidden="true" />
                  {label}
                </Link>
              ))}
            </div>
          </section>
        )}

        {canEdit && <VendorSeasonInvitation key={vendorId} className="mb-6" />}

        {/* にちよさんの質問：出店者の情報入力はここで会話の形で聞く */}
        {vendorId && (
          <div className="mb-10">
            <VendorAskStage vendorId={vendorId} accountId={user?.id} />
          </div>
        )}

        {/* 質問では聞かない項目（店舗名・出店予定日・店舗写真・最初の投稿）が未完了のときだけ */}
        {(canEdit || canPost) && incompleteSteps.length > 0 && (
          <Reveal reduceMotion={reduceMotion} className="mb-7">
            <section className="rounded-panel border border-amber-100 bg-white/85 p-5 shadow-card backdrop-blur-sm">
              <div className="mb-4 flex items-center justify-between gap-3">
                <h2 className="font-display text-xl text-nicchyo-ink">お店の準備</h2>
                <span className="rounded-full bg-amber-100 px-3 py-1 text-sm font-bold text-amber-800">
                  あと{incompleteSteps.length}件
                </span>
              </div>
              <ul className="space-y-2.5">
                {incompleteSteps.map((step, i) => (
                  <li key={step.label}>
                    <Link
                      href={step.href}
                      className="flex items-center gap-3.5 rounded-2xl bg-amber-50/80 px-4 py-4 text-nicchyo-ink transition active:scale-[0.99] active:bg-amber-100"
                    >
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white text-sm font-bold text-amber-700 shadow-sm">
                        {i + 1}
                      </span>
                      <span className="min-w-0 flex-1 text-base font-bold leading-tight">
                        {step.label}
                      </span>
                      <ChevronRight size={18} className="shrink-0 text-amber-400" />
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          </Reveal>
        )}

        {canEdit && (
          <Link
            href="/vendor/store"
            className="mb-8 flex min-h-12 items-center justify-center gap-2 rounded-card border border-amber-200 bg-white/85 px-4 py-3 text-base font-bold text-amber-900 shadow-card hover:bg-amber-50"
          >
            <Store size={20} aria-hidden="true" />
            店舗情報を更新
          </Link>
        )}

        {/* 最近の投稿 */}
        {posts !== null && (posts.length > 0 || canPost) && (
          <Reveal reduceMotion={reduceMotion} className="mb-8">
            <section>
              <div className="mb-4 flex items-end justify-between gap-3">
                <h2 className="font-display text-xl text-nicchyo-ink">最近の投稿</h2>
                {posts.length > 0 && (
                  <Link
                    href="/vendor/posts"
                    className="rounded-full border border-amber-200 bg-white/80 px-3 py-1.5 text-sm font-bold text-amber-700 shadow-sm backdrop-blur-sm transition active:scale-95"
                  >
                    すべて見る
                  </Link>
                )}
              </div>

              {posts.length === 0 ? (
                <Link
                  href="/vendor/posts"
                  className="flex items-center gap-4 rounded-panel border border-dashed border-amber-300 bg-white/80 p-5 shadow-card backdrop-blur-sm transition active:scale-[0.99]"
                >
                  <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-amber-100 text-amber-600">
                    <Sparkles size={22} />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-base font-bold text-nicchyo-ink">
                      はじめての発信をしてみましょう
                    </span>
                    <span className="mt-1 block text-sm text-nicchyo-ink/70">
                      今日のおすすめや、お休みのお知らせを届けられます
                    </span>
                  </span>
                </Link>
              ) : (
                <ul className="space-y-3">
                  {/* 上の3件のうち最新2件だけ。トップは一覧への入口にとどめる */}
                  {posts.slice(0, 2).map((post) => (
                    <li key={post.id}>
                      <div className="flex gap-4 rounded-panel border border-amber-100 bg-white/85 p-4 shadow-card backdrop-blur-sm">
                        {post.image_url && (
                          <div className="relative h-16 w-16 shrink-0 overflow-hidden rounded-2xl bg-amber-50">
                            <Image
                              src={post.image_url}
                              unoptimized={post.image_url.startsWith("/api/stories/media/")}
                              alt=""
                              fill
                              sizes="64px"
                              className="object-cover"
                            />
                          </div>
                        )}
                        <div className="min-w-0 flex-1">
                          <p className="line-clamp-2 text-[15px] leading-relaxed text-nicchyo-ink">
                            {post.text || "（本文なし）"}
                          </p>
                          <div className="mt-2.5 flex items-center gap-2">
                            <span className="text-[13px] text-nicchyo-ink/55">
                              {formatPostDate(post.created_at)}
                            </span>
                            <span
                              className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${
                                post.status === "active"
                                  ? "bg-emerald-50 text-emerald-600"
                                  : "bg-slate-100 text-slate-400"
                              }`}
                            >
                              {post.status === "hidden" ? "非公開" : post.status === "active" ? "マップ掲載中" : "マップ掲載終了"}
                            </span>
                          </div>
                        </div>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </Reveal>
        )}

        {/* ほかの機能は下部のメニューから（案内文は下部バーに任せ、ここでは出さない） */}
      </div>
    </div>
  );
}

// 投稿日を「M月D日」で表示
function formatPostDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return `${d.getMonth() + 1}月${d.getDate()}日`;
}

// スクロールで視界に入ったとき控えめにフェードアップ（reduced-motion尊重）
function Reveal({
  children,
  className,
  reduceMotion,
}: {
  children: ReactNode;
  className?: string;
  reduceMotion: boolean | null;
}) {
  if (reduceMotion) {
    return <div className={className}>{children}</div>;
  }
  return (
    <motion.div
      className={className}
      initial={{ opacity: 0, y: 16 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "-40px" }}
      transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
    >
      {children}
    </motion.div>
  );
}
