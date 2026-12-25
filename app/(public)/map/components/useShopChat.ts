"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { readTextStream } from "@/lib/ai/readTextStream";
import type { ShopChatCharacterView } from "@/lib/grandma/shopChat/character";
import { SHOP_CHAT_MAX_HISTORY } from "@/lib/grandma/shopChat/request";
import { useT } from "@/lib/i18n/LocaleContext";

export type ChatMsg = { role: "user" | "assistant"; text: string };

/**
 * 1回の答えを待つ上限。OpenAI や回線が詰まったときに「考え中」のまま固まらないよう、
 * ここで打ち切って失敗として見せる。サーバー側（shop-chat の route.ts）はこれより短く打ち切る
 */
const SHOP_CHAT_TIMEOUT_MS = 30_000;

/**
 * お店ごとの相談の会話。
 * 送るのは shopId・質問・これまでのやりとりだけ（お店の情報はサーバーが読む）。
 */
export function useShopChat(shopId: number) {
  // 失敗の知らせは画面の言語で出す（英語のページで日本語の知らせが混ざらないように）
  const t = useT();
  const [messages, setMessages] = useState<ChatMsg[]>([]);
  const [streaming, setStreaming] = useState(false);
  /** 直近の回答を識別する ID と、そのときの質問。評価を送るときに使う */
  const [lastConsultId, setLastConsultId] = useState<string | null>(null);
  const [lastQuestion, setLastQuestion] = useState("");
  const abortRef = useRef<AbortController | null>(null);

  const reset = useCallback(() => {
    abortRef.current?.abort();
    setMessages([]);
    setStreaming(false);
    setLastConsultId(null);
    setLastQuestion("");
  }, []);

  // お店が変わったら、前のお店との会話は捨てる
  useEffect(() => {
    reset();
  }, [shopId, reset]);

  useEffect(() => () => abortRef.current?.abort(), []);

  const send = useCallback(
    async (text: string) => {
      const trimmed = text.trim();
      if (!trimmed || streaming) return;

      const history = messages.slice(-SHOP_CHAT_MAX_HISTORY);
      setMessages((prev) => [...prev, { role: "user", text: trimmed }, { role: "assistant", text: "" }]);
      setStreaming(true);

      const ctrl = new AbortController();
      abortRef.current = ctrl;
      // 時間切れも中断（AbortError）として届くので、利用者の中断と区別するために覚えておく
      let timedOut = false;
      const timeoutId = setTimeout(() => {
        timedOut = true;
        ctrl.abort();
      }, SHOP_CHAT_TIMEOUT_MS);
      try {
        const res = await fetch("/api/grandma/shop-chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: ctrl.signal,
          body: JSON.stringify({ shopId, history, text: trimmed }),
        });
        if (!res.ok || !res.body) throw new Error("upstream error");

        setLastConsultId(res.headers.get("X-Consult-Id") ?? null);
        setLastQuestion(trimmed);

        await readTextStream(res.body, (chunk) => {
          setMessages((prev) => {
            const copy = [...prev];
            const last = copy[copy.length - 1];
            if (last?.role === "assistant") copy[copy.length - 1] = { ...last, text: last.text + chunk };
            return copy;
          });
        });
      } catch (err: unknown) {
        if (timedOut || (err instanceof Error && err.name !== "AbortError")) {
          setMessages((prev) => {
            const copy = [...prev];
            const last = copy[copy.length - 1];
            if (last?.role === "assistant") {
              // 途中まで出た答えが切れたときは、その末尾に足す。足さないと切れた答えが完結して見える
              copy[copy.length - 1] = {
                ...last,
                text: last.text
                  ? `${last.text}\n\n${t("（途中で切れてしまいました。もう一度試してみてください。）")}`
                  : t("うまく答えられませんでした。もう一度試してみてください。"),
              };
            }
            return copy;
          });
        }
      } finally {
        clearTimeout(timeoutId);
        setStreaming(false);
        abortRef.current = null;
      }
    },
    [messages, shopId, streaming, t]
  );

  const abort = useCallback(() => {
    abortRef.current?.abort();
    setStreaming(false);
  }, []);

  return { messages, streaming, lastConsultId, lastQuestion, send, abort, reset };
}

/**
 * このお店の相談で話すキャラ。取れるまで（取れなかったとき）は null のまま。
 * 取れなかったときは呼び出し側が既定のキャラで出す。
 */
export function useShopChatCharacter(shopId: number): { character: ShopChatCharacterView | null; settled: boolean } {
  const [state, setState] = useState<{ shopId: number; character: ShopChatCharacterView | null } | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/grandma/shop-chat/character?shopId=${shopId}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((json: { character?: ShopChatCharacterView } | null) => {
        if (!cancelled) setState({ shopId, character: json?.character ?? null });
      })
      .catch(() => {
        if (!cancelled) setState({ shopId, character: null });
      });
    return () => {
      cancelled = true;
    };
  }, [shopId]);

  const settled = state?.shopId === shopId;
  return { character: settled ? state.character : null, settled };
}
