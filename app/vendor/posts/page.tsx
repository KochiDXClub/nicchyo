"use client";

export const dynamic = "force-dynamic";

import { useEffect, useRef, useState } from "react";
import { AlertCircle } from "lucide-react";
import { Badge, Button, CenteredLoading, EmptyMessage, PageContainer, PageShell, PageTitle, Surface } from "@/components/ui";
import { formatEventDate } from "@/lib/market/calendar";
import { formatJaDateTime } from "@/lib/utils/date";
import { STORY_OCCURRENCE_CHANGED_MESSAGE, type StoryOccurrence } from "@/lib/story/occurrences";
import { sumPostStats } from "@/lib/story/postStats";
import { useAuth } from "@/lib/auth/AuthContext";
import { hasShopPermission } from "@/lib/vendor/shopPermissions";
import { canDecodeImage, imageErrorMessage, IMAGE_DECODE_ERROR_MESSAGE } from "@/lib/image/clientCompression";
import { createPost, fetchPostIdentity, fetchVendorPosts, hideVendorPost, REPOST_IMAGE_UNAVAILABLE_MESSAGE, REPOST_NO_IMAGE_MESSAGE } from "../_services/postsService";
import type { Post, PostStatus } from "../_types";
import {
  Pencil, Clock, CheckCircle2,
  XCircle, Image as ImageIcon, Heart, Eye,
} from "lucide-react";
import PhotoPicker from "./components/PhotoPicker";
import StoryComposer from "./components/StoryComposer";
import PostDone from "./components/PostDone";

type FilterTab = "all" | "active" | "expired";

function timeAgo(isoString: string): string {
  const diff = Date.now() - new Date(isoString).getTime();
  const m = Math.floor(diff / 60000);
  const h = Math.floor(m / 60);
  const d = Math.floor(h / 24);
  if (d > 0) return `${d}日前`;
  if (h > 0) return `${h}時間前`;
  if (m > 0) return `${m}分前`;
  return "たった今";
}

function StatusBadge({ status }: { status: PostStatus }) {
  const active = status === "active";
  const Icon = active ? CheckCircle2 : XCircle;
  return (
    <Badge variant={active ? "good" : "neutral"}>
      <Icon size={12} aria-hidden="true" />{status === "hidden" ? "非公開" : active ? "マップ掲載期限内" : "マップ掲載期限切れ"}
    </Badge>
  );
}

function PostCard({
  post,
  onEditRepost,
  onHide,
  hiding,
}: {
  post: Post;
  onEditRepost: (post: Post) => void;
  onHide?: (post: Post) => void;
  hiding: boolean;
}) {
  return (
    <Surface padding="sm">
      <div className="flex items-start gap-3">
        {post.image_url ? (
          <div className="h-16 w-16 flex-shrink-0 overflow-hidden rounded-card bg-nicchyo-ink/5" style={{ backgroundImage: `url(${post.image_url})`, backgroundSize: "cover", backgroundPosition: "center" }} />
        ) : (
          <div className="flex h-16 w-16 flex-shrink-0 items-center justify-center rounded-card bg-nicchyo-ink/5 text-nicchyo-ink/40">
            <ImageIcon size={20} />
          </div>
        )}
        <div className="min-w-0 flex-1">
          {/* 写真だけの投稿（ひとこと無し）は空の段落を出さず、見分けられる文言にする */}
          <p className={`line-clamp-3 text-sm leading-relaxed ${post.text ? "text-nicchyo-ink" : "text-nicchyo-ink/55"}`}>
            {post.text || "写真だけの投稿"}
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <StatusBadge status={post.status} />
            <span className="flex items-center gap-1 text-[11px] text-nicchyo-ink/55">
              <Clock size={10} />{timeAgo(post.created_at)}
            </span>
          </div>
          {post.expiration_time && (
            <p className="mt-1 text-xs text-nicchyo-ink/70">マップ掲載期限：{formatJaDateTime(post.expiration_time)}（日本時間）</p>
          )}
          {post.market_date && (
            <p className="mt-1 text-xs">開催回 {formatEventDate(post.market_date)} {post.market_name ?? "（市名は表示できません）"}</p>
          )}
          {post.archive_opted_in && post.status !== "hidden" && (
            <p className="mt-1 text-xs text-nicchyo-ink/70">開催日から1年間は近況の履歴の公開対象です。</p>
          )}
          <PostStatsRow post={post} />
        </div>
      </div>
      <div className="mt-3 flex flex-col gap-2 border-t border-line pt-3 sm:flex-row">
        <Button variant="ghost" size="sm" shape="soft" className="flex-1" onClick={() => onEditRepost(post)}>
          <Pencil size={15} aria-hidden="true" />編集して再投稿
        </Button>
        {onHide && post.archive_opted_in && post.status !== "hidden" && (
          <Button variant="secondary" size="sm" disabled={hiding} onClick={() => onHide(post)}>
            {hiding ? "非公開にしています…" : "非公開にする"}
          </Button>
        )}
      </div>
    </Surface>
  );
}

/** 近況ごとの「見た人」「ハート」。数を読めなかったときは出さない */
function PostStatsRow({ post }: { post: Post }) {
  if (typeof post.viewCount !== "number" && typeof post.heartCount !== "number") return null;
  return (
    <dl className="mt-2 flex items-center gap-4 text-sm">
      {typeof post.viewCount === "number" && (
        <div className="flex items-center gap-1.5 text-nicchyo-ink/70">
          <dt className="flex items-center gap-1">
            <Eye size={15} aria-hidden="true" />
            見た人
          </dt>
          <dd className="font-bold tabular-nums text-nicchyo-ink">{post.viewCount}</dd>
        </div>
      )}
      {typeof post.heartCount === "number" && (
        <div className="flex items-center gap-1.5 text-rose-600">
          <dt className="flex items-center gap-1">
            <Heart size={15} className="fill-current" aria-hidden="true" />
            <span className="sr-only">ハート</span>
          </dt>
          <dd className="font-bold tabular-nums">{post.heartCount}</dd>
        </div>
      )}
    </dl>
  );
}

/** マップ掲載期限内の近況の反応（実際の公開可否とは別）。 */
function ActiveSummary({ posts }: { posts: Post[] }) {
  const active = posts.filter((post) => post.status === "active");
  if (posts.every((post) => typeof post.viewCount !== "number")) return null;
  const total = sumPostStats(active.map((post) => ({ views: post.viewCount ?? 0, hearts: post.heartCount ?? 0 })));
  return (
    <Surface className="mb-4">
      <h2 className="text-sm font-bold text-nicchyo-ink/70">マップ掲載期限内の近況（{active.length}件）</h2>
      <dl className="mt-3 grid grid-cols-2 gap-3">
        <div className="rounded-btn bg-nicchyo-base px-4 py-3">
          <dt className="flex items-center gap-1.5 text-sm text-nicchyo-ink/70">
            <Eye size={16} aria-hidden="true" />
            見た人
          </dt>
          <dd className="mt-1 text-3xl font-bold tabular-nums text-nicchyo-ink">{total.views}</dd>
        </div>
        <div className="rounded-btn bg-rose-50 px-4 py-3">
          <dt className="flex items-center gap-1.5 text-sm text-rose-700">
            <Heart size={16} className="fill-current" aria-hidden="true" />
            ハート
          </dt>
          <dd className="mt-1 text-3xl font-bold tabular-nums text-rose-700">{total.hearts}</dd>
        </div>
      </dl>
    </Surface>
  );
}

/**
 * 近況の出し方と履歴を1ページにまとめた画面。
 * 先頭で写真を選んで出し、その下で出した近況を見返す・出し直す。
 * 写真を選んだら書く画面（StoryComposer）に切り替わり、出し終えると一覧に戻る。
 */
export default function VendorPostsPage() {
  const { user } = useAuth();
  // 店舗の ID はアカウントの ID（user.id）とは別。必ず所属店舗の ID を使う
  const vendorId = user?.vendorId;
  const canHide = hasShopPermission(user?.shopMembership, "post");

  // ── 履歴 ──
  const [activeTab, setActiveTab] = useState<FilterTab>("all");
  const [posts, setPosts]         = useState<Post[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [hidingPost, setHidingPost] = useState<string | null>(null);
  const hideInFlight = useRef(false);
  const [error, setError]         = useState<string | null>(null);

  // ── 近況を出す ──
  const [identity, setIdentity] = useState<{ shopName: string | null; shopImageUrl: string | null }>({
    shopName: null,
    shopImageUrl: null,
  });
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  /** 前の投稿をもとに出し直すときの、すでに保存されている写真 */
  const [existingImageUrl, setExistingImageUrl] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [occurrence, setOccurrence] = useState<StoryOccurrence>();
  const [archiveOptedIn, setArchiveOptedIn] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);
  const [composeError, setComposeError] = useState<string | null>(null);
  const [done, setDone] = useState<{ id: string; imageUrl: string; occurrenceLabel: string } | null>(null);

  useEffect(() => {
    if (!vendorId) return;
    fetchVendorPosts(vendorId)
      .then(setPosts)
      .catch(() => setError("投稿の読み込みに失敗しました"))
      .finally(() => setIsLoading(false));
  }, [vendorId]);

  useEffect(() => {
    if (!vendorId) return;
    let cancelled = false;
    fetchPostIdentity(vendorId)
      .then((loaded) => {
        if (!cancelled) setIdentity(loaded);
      })
      .catch((err: unknown) => {
        // 名札が出せなくても投稿はできる。原因は追えるようにしておく
        console.warn("[VendorPostsPage] お店の名札を読めませんでした", err);
      });
    return () => {
      cancelled = true;
    };
  }, [vendorId]);

  // 端末の写真を見せるための一時 URL は、差し替えたら手放す
  useEffect(() => {
    if (!imagePreview?.startsWith("blob:")) return;
    return () => URL.revokeObjectURL(imagePreview);
  }, [imagePreview]);

  const filtered = activeTab === "all" ? posts : posts.filter((p) => p.status === activeTab);

  const TABS: { key: FilterTab; label: string; count: number }[] = [
    { key: "all",     label: "すべて",  count: posts.length },
    { key: "active",  label: "期限内",  count: posts.filter((p) => p.status === "active").length },
    { key: "expired", label: "期限切れ",count: posts.filter((p) => p.status === "expired").length },
  ];

  async function handlePick(file: File) {
    // 送るときの変換でつまずく前に、このブラウザで読める写真かを確かめる
    if (!(await canDecodeImage(file))) {
      setComposeError(IMAGE_DECODE_ERROR_MESSAGE);
      return;
    }
    setComposeError(null);
    setArchiveOptedIn(false);
    setImageFile(file);
    setExistingImageUrl(null);
    setImagePreview(URL.createObjectURL(file));
  }

  function discardPhoto() {
    setArchiveOptedIn(false);
    setImageFile(null);
    setImagePreview(null);
    setExistingImageUrl(null);
    setComposeError(null);
    setOccurrence(undefined);
  }

  function resetComposer() {
    discardPhoto();
    setText("");
  }

  async function handleSubmit() {
    if (!vendorId || submittingRef.current) return;
    if (!imageFile && !existingImageUrl) return;
    if (!occurrence || !archiveOptedIn) return;
    submittingRef.current = true;
    setSubmitting(true);
    setComposeError(null);
    try {
      const post = await createPost(vendorId, text.trim(), occurrence, imageFile ?? undefined, existingImageUrl ?? undefined, archiveOptedIn);
      const marketDate = post.market_date ?? occurrence.date;
      const marketName = post.market_name ?? occurrence.marketName;
      setDone({
        id: post.id,
        imageUrl: post.image_url ?? imagePreview ?? "",
        occurrenceLabel: [formatEventDate(marketDate), marketName].filter(Boolean).join(" "),
      });
      // 出した近況を、戻ったときの一覧にすぐ出す
      setPosts((prev) => [{ ...post, viewCount: 0, heartCount: 0 }, ...prev]);
    } catch (err) {
      setComposeError(err instanceof Error && [STORY_OCCURRENCE_CHANGED_MESSAGE, REPOST_IMAGE_UNAVAILABLE_MESSAGE].includes(err.message)
        ? err.message
        : imageErrorMessage(err, "うまく出せませんでした。もう一度お試しください。"));
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  }

  async function handleHide(post: Post) {
    if (!vendorId || !canHide || hideInFlight.current || post.vendor_id !== vendorId || !post.archive_opted_in || post.status === "hidden") return;
    if (!window.confirm("この近況をマップと公開履歴から非公開にしますか？ お店の投稿履歴には残ります。")) return;
    hideInFlight.current = true;
    setHidingPost(post.id);
    setError(null);
    try {
      await hideVendorPost(vendorId, post.id);
      setPosts((prev) => prev.map((entry) => entry.id === post.id ? { ...entry, status: "hidden" } : entry));
    } catch (err) {
      setError(err instanceof Error ? err.message : "非公開にできませんでした。もう一度お試しください。");
    } finally {
      hideInFlight.current = false;
      setHidingPost(null);
    }
  }

  function backToList() {
    resetComposer();
    setDone(null);
  }

  /** 前の投稿の写真とひとことで、書く画面を開く */
  function handleEditRepost(post: Post) {
    if (!post.image_url) { setError(REPOST_NO_IMAGE_MESSAGE); return; }
    setError(null);
    resetComposer();
    setText(post.text);
    setImagePreview(post.image_url);
    setExistingImageUrl(post.image_url);
    window.scrollTo({ top: 0 });
  }

  const composing = imagePreview !== null;
  const width = done || composing ? "narrow" : "reading";

  return (
    <PageShell bottomNav={false}>
      <PageTitle title={done ? "出しました" : composing ? "近況を出す" : "近況"} width={width} />

      <PageContainer width={width}>
        {done ? (
          <PostDone
            postId={done.id}
            imageUrl={done.imageUrl}
            occurrenceLabel={done.occurrenceLabel}
            onAnother={backToList}
            onBack={backToList}
          />
        ) : composing ? (
          <StoryComposer
            imageUrl={imagePreview}
            shopName={identity.shopName ?? user?.name ?? "あなたのお店"}
            shopImageUrl={identity.shopImageUrl}
            text={text}
            onTextChange={setText}
            occurrence={occurrence}
            onOccurrenceChange={setOccurrence}
            archiveOptedIn={archiveOptedIn}
            onArchiveOptedInChange={setArchiveOptedIn}
            submitting={submitting}
            error={composeError}
            onDiscard={discardPhoto}
            onSubmit={handleSubmit}
          />
        ) : (
          <>
            {composeError && (
              <p role="alert" className="mb-4 flex items-start gap-2 rounded-btn bg-rose-50 px-4 py-3 text-sm text-rose-700">
                <AlertCircle size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
                {composeError}
              </p>
            )}
            <div className="mb-8">
              <PhotoPicker onPick={handlePick} />
            </div>

            {!isLoading && <ActiveSummary posts={posts} />}

            {error && (
              <div role="alert" className="mb-4 rounded-card border border-rose-100 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div>
            )}

            <h2 className="mb-3 text-sm font-bold text-nicchyo-ink/70">これまでの近況・もう一度出す</h2>
            <div className="mb-4 flex gap-1.5 rounded-3xl border border-line bg-white p-1.5 shadow-sm">
              {TABS.map((tab) => (
                <button type="button" key={tab.key} aria-pressed={activeTab === tab.key} onClick={() => setActiveTab(tab.key)}
                  className={`flex flex-1 items-center justify-center gap-1.5 rounded-2xl py-3 text-sm font-semibold transition ${activeTab === tab.key ? "bg-amber-500 text-white shadow-sm" : "text-nicchyo-ink/70 hover:text-nicchyo-ink"}`}
                >
                  {tab.label}
                  <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${activeTab === tab.key ? "bg-amber-400 text-white" : "bg-nicchyo-ink/5 text-nicchyo-ink/55"}`}>
                    {tab.count}
                  </span>
                </button>
              ))}
            </div>

            {isLoading ? (
              <CenteredLoading />
            ) : filtered.length === 0 ? (
              <EmptyMessage message="投稿がありません" padding="py-12" />
            ) : (
              <div className="space-y-3">
                {filtered.map((post) => (
                  <PostCard
                    key={post.id}
                    post={post}
                    onEditRepost={handleEditRepost}
                    onHide={canHide ? (entry) => void handleHide(entry) : undefined}
                    hiding={hidingPost === post.id}
                  />
                ))}
              </div>
            )}
          </>
        )}
      </PageContainer>

    </PageShell>
  );
}
