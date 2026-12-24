"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import NavigationBar from "../../components/NavigationBar";
import { formatShopIdToCode } from "@/lib/shops/route";
import ShopDetailBanner from "../map/components/ShopDetailBanner";
import ConsultStage from "./components/ConsultStage";
import {
  CONSULT_CHARACTER_BY_ID,
  DEFAULT_CONSULT_CHARACTER_ID,
  type ConsultCharacterId,
} from "./data/consultCharacters";
import type {
  ConsultAskResponse,
  ConsultAskStreamEvent,
  ConsultHistoryEntry,
} from "./types/consultConversation";
import type { Shop } from "../map/data/shops";
import { getOrCreateConsultVisitorKey } from "@/lib/consultVisitorKey";
import { useT } from "@/lib/i18n/LocaleContext";
import { readConsultAskResponse } from "./utils/readConsultAskResponse";
import { recordFeatureUsage } from "@/lib/analytics/featureUsage";

const PREFERRED_CHARACTER_STORAGE_KEY = "nicchyo-consult-preferred-character";

/**
 * 1回の相談を待つ上限。OpenAI や回線が詰まったときに「考え中」のまま固まらないよう、
 * ここで打ち切って失敗として返す（入力欄が再び使える）。回答は数秒〜数十秒で終わる
 */
const ASK_TIMEOUT_MS = 60_000;

export default function ConsultClient() {
  const t = useT();
  const [knownShops, setKnownShops] = useState<Shop[]>([]);
  const [selectedShop, setSelectedShop] = useState<Shop | null>(null);
  // 既定はにちよさん。null にすると話し手が毎回変わり、会話全体が掛け合いに見える
  const [preferredCharacterId, setPreferredCharacterId] =
    useState<ConsultCharacterId>(DEFAULT_CONSULT_CHARACTER_ID);
  // 「これまでの相談」サイドバー（PC・モバイル共通）の開閉。既定は閉じ、チャット欄を中央のまま保つ
  const [isHistorySidebarOpen, setIsHistorySidebarOpen] = useState(false);
  // 送信中の相談。画面を離れるときに止めて、サーバー側の OpenAI 受信も止める
  const inFlightAsksRef = useRef(new Set<AbortController>());

  useEffect(() => {
    recordFeatureUsage("consult");
  }, []);

  useEffect(() => {
    const inFlight = inFlightAsksRef.current;
    return () => inFlight.forEach((controller) => controller.abort());
  }, []);
  const searchParams = useSearchParams();
  const router = useRouter();

  // 「ここへ案内」：地図へ移り、着いたらこの店への道案内を始める（店舗ページと同じ経路）
  const navigateToSelectedShop = useCallback(() => {
    if (!selectedShop) return;
    const code = formatShopIdToCode(selectedShop.id);
    if (!code) return;
    router.push(`/map?shop=${code}&navigate=1`);
  }, [selectedShop, router]);

  const handleSelectShop = useCallback(
    (shopId: number, shopFromCard?: Shop) => {
      const shop = shopFromCard ?? knownShops.find((item) => item.id === shopId) ?? null;
      if (shop) setSelectedShop(shop);
    },
    [knownShops]
  );

  useEffect(() => {
    if (typeof window === "undefined") return;
    const saved = window.localStorage.getItem(PREFERRED_CHARACTER_STORAGE_KEY);
    // 消えたキャラのIDが残っていても既定に落ちるようにする
    if (!saved || !CONSULT_CHARACTER_BY_ID.has(saved as ConsultCharacterId)) return;
    setPreferredCharacterId(saved as ConsultCharacterId);
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;
    window.localStorage.setItem(PREFERRED_CHARACTER_STORAGE_KEY, preferredCharacterId);
  }, [preferredCharacterId]);

  const mergeKnownShops = useCallback((shops: Shop[] | undefined) => {
    if (!shops || shops.length === 0) return;
    setKnownShops((prev) => {
      const next = new Map<number, Shop>();
      prev.forEach((shop) => next.set(shop.id, shop));
      shops.forEach((shop) => next.set(shop.id, shop));
      return Array.from(next.values());
    });
  }, []);

  const buildAskRequest = useCallback((
    text: string,
    imageFile?: File | null,
    context?: { shopId?: number; shopName?: string; source?: "suggestion" | "input" },
    history?: ConsultHistoryEntry[],
    memorySummary?: string,
    stream?: boolean
  ) => {
    const visitorKey = getOrCreateConsultVisitorKey();
    const useForm = !!imageFile;
    const body = useForm
      ? (() => {
          const form = new FormData();
          form.append("text", text);
          form.append("location", JSON.stringify(null));
          if (context?.shopId) form.append("shopId", String(context.shopId));
          if (context?.shopName) form.append("shopName", context.shopName);
          form.append("history", JSON.stringify(history ?? []));
          form.append("memorySummary", memorySummary ?? "");
          if (preferredCharacterId) {
            form.append("preferredCharacterId", preferredCharacterId);
          }
          if (visitorKey) {
            form.append("visitorKey", visitorKey);
          }
          if (stream) {
            form.append("stream", "1");
          }
          if (imageFile) form.append("image", imageFile);
          return form;
        })()
      : JSON.stringify({
          text,
          location: null,
          shopId: context?.shopId ?? null,
          shopName: context?.shopName ?? null,
          history: history ?? [],
          memorySummary: memorySummary ?? "",
          preferredCharacterId,
          visitorKey,
          stream: !!stream,
        });

    return {
      body,
      headers: useForm ? undefined : { "Content-Type": "application/json" as const },
    };
  }, [preferredCharacterId]);

  const normalizeAskResponse = useCallback((
    payload: {
      reply?: string;
      imageUrl?: string;
      shopIds?: number[];
      shops?: Shop[];
      turns?: ConsultAskResponse["turns"];
      followUpQuestion?: string;
      memorySummary?: string;
      errorCode?: ConsultAskResponse["errorCode"];
      helperQuestions?: string[];
      errorMessage?: string;
      retryable?: boolean;
      consultId?: string;
    },
    ok: boolean
  ): ConsultAskResponse => {
    mergeKnownShops(payload.shops);

    return {
      // サーバーが固定の日本語で返す定型文も、辞書にあれば訳す（AI の返答は訳さない）
      reply: t(payload.reply ?? "ごめんね、今は答えを出せんかった。時間をおいて試してね。"),
      imageUrl: payload.imageUrl,
      shopIds: payload.shopIds,
      shops: payload.shops,
      turns: payload.turns,
      followUpQuestion: payload.followUpQuestion,
      memorySummary: payload.memorySummary,
      errorCode: ok ? payload.errorCode : payload.errorCode ?? "system_error",
      helperQuestions: payload.helperQuestions,
      // 知らせの文言はサーバーが来訪者の言語で返す。古いサーバーの日本語が残っても辞書にあれば訳す
      errorMessage:
        (payload.errorMessage ? t(payload.errorMessage) : undefined) ??
        (ok
          ? undefined
          : t("相談の送信に失敗しました。通信状況を確認して、もう一度試してください。")),
      retryable: ok
        ? payload.retryable ?? false
        : payload.retryable ?? payload.errorCode === "system_error",
      consultId: payload.consultId,
    };
  }, [mergeKnownShops, t]);


  const handleGrandmaAskStream = useCallback(async (
    text: string,
    imageFile?: File | null,
    context?: { shopId?: number; shopName?: string; source?: "suggestion" | "input" },
    history?: ConsultHistoryEntry[],
    memorySummary?: string,
    onEvent?: (event: ConsultAskStreamEvent) => void
  ): Promise<ConsultAskResponse> => {
    const controller = new AbortController();
    inFlightAsksRef.current.add(controller);
    const timeoutId = setTimeout(() => controller.abort(), ASK_TIMEOUT_MS);
    try {
      const { body, headers } = buildAskRequest(
        text,
        imageFile,
        context,
        history,
        memorySummary,
        true
      );
      const response = await fetch("/api/grandma/ask", {
        method: "POST",
        headers,
        body,
        signal: controller.signal,
      });
      const result = await readConsultAskResponse(response, onEvent);
      if (result?.rateLimited) {
        // 回数制限は、すぐ送り直しても同じ結果になる。「もう一度」は出さず、待つよう伝える
        return {
          reply: t("ごめんね、今は答えを出せんかった。時間をおいて試してね。"),
          errorCode: "system_error",
          errorMessage: t("たくさん聞かれちゅうき、少し待ってからまた聞いてね。"),
          retryable: false,
        };
      }
      if (result) {
        return normalizeAskResponse(result.payload, result.ok);
      }

      return {
        reply: t("ごめんね、今は答えを出せんかった。時間をおいて試してね。"),
        errorCode: "system_error",
        errorMessage: t("返答の取得に失敗しました。もう一度お試しください。"),
        retryable: true,
      };
    } catch {
      return {
        reply: t("ごめんね、今は答えを出せんかった。時間をおいて試してね。"),
        errorCode: "system_error",
        errorMessage: t("接続に失敗しました。少し時間をおいて、もう一度試してください。"),
        retryable: true,
      };
    } finally {
      clearTimeout(timeoutId);
      inFlightAsksRef.current.delete(controller);
    }
  }, [buildAskRequest, normalizeAskResponse, t]);

  const autoAskText = searchParams?.get("q") || null;
  const autoAskShopIdRaw = searchParams?.get("shopId");
  const autoAskShopId = autoAskShopIdRaw ? Number(autoAskShopIdRaw) : undefined;
  const autoAskShopName = searchParams?.get("shopName") || undefined;
  const autoAskContext =
    autoAskShopId || autoAskShopName
      ? { shopId: Number.isFinite(autoAskShopId) ? autoAskShopId : undefined, shopName: autoAskShopName }
      : undefined;

  return (
    <div
      // チャットのスクロールは ConsultStage 内側の overflow-y-auto だけで完結させたい。
      // ここに overflow-hidden を付けておかないと、何かの拍子に中身が 100dvh を
      // わずかに超えたときページ本体（html）側にもスクロールバーが出て、意図した
      // チャット用スクロールバーの隣にもう1本（グローバル装飾で同じ緑色の）スクロール
      // バーが並んで見えてしまう
      // 「マップにもどる」バーは、スマホは下端、lg 以上は右上の小さなバー。
      // lg 以上は下端にナビの分の余白は要らないので --nav-bar-height を 0 にし、相談の下端まわりの計算
      // （入力欄の位置・スクロール領域の高さ）がそれに追従するようにする
      className="relative min-h-screen overflow-hidden bg-[var(--consult-bg)] lg:[--nav-bar-height:0px]"
    >
      <div className="pointer-events-none absolute inset-0 z-0 bg-[var(--consult-bg)]" aria-hidden="true" />
      {/*
        「これまでの相談」サイドバー（lg 以上）を開いているときは、
        サイドバー（幅 22rem）のすぐ右（固定ガター lg:pl-96）から本文を始める。

        ここでは幅を max-w-3xl に絞らない（ConsultStage に w-full のまま渡す）。
        絞ってしまうと、その狭い箱の内側でスクロールすることになり、縦スクロール
        バーが画面の右端ではなく「箱の右端＝画面中央寄りの中途半端な位置」に
        出てしまう（サイドバーを開いて本文が中央からずれるとなおさら目立つ）。
        読みやすい行幅への制限と中央/左寄せの切り替えは、スクロール領域の
        内側（ConsultStage 側の内側ラッパー）で行い、スクロールする箱自体は
        画面の右端まで届く幅にしておく。

        同じ理由で左右の px も持たせない（横方向の余白は ConsultStage 側の
        内側ラッパーが px-4 で持つ）。ここに px を付けると、スクロールする箱の
        右端が画面の真の右端から px 分だけ内側にずれ、チャットのスクロールバーが
        画面端にぴったり付かなくなる
      */}
      <main
        // サイドバーの開け閉めに合わせて、本文の左の空きも滑らかに広げ・縮める
        // （サイドバー側の動きと同じ速さ・緩急。ConsultStage の HISTORY_SIDEBAR_SLIDE_*）
        className={`relative z-10 w-full pb-16 motion-safe:transition-[padding-left] motion-safe:duration-300 motion-safe:ease-out-soft ${
          isHistorySidebarOpen ? "lg:pl-96" : ""
        }`}
      >
        <div className="w-full">
          {/* 現地でスマホを片手に使う前提の画面。相談はこの形に一本化した */}
          <ConsultStage
            onAskStream={handleGrandmaAskStream}
            allShops={knownShops}
            onSelectShop={handleSelectShop}
            autoAskText={autoAskText}
            autoAskContext={autoAskContext}
            preferredCharacterId={preferredCharacterId}
            onPreferredCharacterChange={setPreferredCharacterId}
            isHistorySidebarOpen={isHistorySidebarOpen}
            onHistorySidebarOpenChange={setIsHistorySidebarOpen}
          />
        </div>
      </main>
      {selectedShop && (
        <ShopDetailBanner
          shop={selectedShop}
          onClose={() => setSelectedShop(null)}
          onNavigate={selectedShop && formatShopIdToCode(selectedShop.id) ? navigateToSelectedShop : undefined}
        />
      )}
      {/* お店の詳細を開いている間は、右上のもどるバーを隠す（詳細パネルの閉じる・お気に入りと重なるため）。
          閉じるはパネル側の × で行う */}
      <NavigationBar activeHref="/consult" backBarOnTop hideTopBackBar={selectedShop !== null} />
    </div>
  );
}
