"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Map } from "lucide-react";
import { cn } from "@/lib/utils/cn";
import { useSiteText } from "@/lib/i18n/LocaleContext";

/**
 * 「マップをみる」。画面の右下に出る丸いボタン。
 * afterId の要素（最初の画面）が画面の上へ出ていったら出す。最初の画面には大きなボタンがあるので、重ねて出さない。
 * 地図のアイコンだけだと何のボタンか分かりにくいので、下に短い文字を添える。
 * 下の端末の余白（--safe-bottom）の分だけ上げる。IntersectionObserver が無い環境では、最初から出す
 */
export default function MapFab({ afterId }: { afterId: string }) {
  const { text } = useSiteText();
  const [shown, setShown] = useState(false);

  useEffect(() => {
    const target = document.getElementById(afterId);
    if (!target || typeof IntersectionObserver === "undefined") {
      setShown(true);
      return;
    }
    const observer = new IntersectionObserver(([entry]) => {
      // 見えなくなり、かつ上へ出ていったときだけ出す（ページの読み込み直後の「まだ見えていない」では出さない）
      setShown(!entry.isIntersecting && entry.boundingClientRect.bottom <= 0);
    });
    observer.observe(target);
    return () => observer.disconnect();
  }, [afterId]);

  return (
    <Link
      href="/map"
      aria-label={text("landing.fab.aria")}
      aria-hidden={!shown}
      tabIndex={shown ? 0 : -1}
      className={cn(
        "fixed inset-x-gutter z-30 mx-auto flex h-16 max-w-[24rem] items-center justify-center gap-2 rounded-chip bg-nicchyo-primary text-xl font-bold text-nicchyo-ink transition duration-300 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-nicchyo-ink motion-reduce:transition-none md:inset-x-auto md:right-8",
        shown ? "translate-y-0 opacity-100" : "pointer-events-none translate-y-4 opacity-0"
      )}
      style={{ bottom: "calc(1.25rem + var(--safe-bottom, 0px))" }}
    >
      <Map aria-hidden className="h-6 w-6" strokeWidth={2} />
      <span aria-hidden>
        {text("landing.fab.label")}
      </span>
    </Link>
  );
}
