"use client";

import { useLayoutEffect, useRef, type ReactNode } from "react";
import { useBodyScrollLock } from "@/lib/ui/bodyScrollLock";

/** 地図など、作業面を viewport 全体に広げる場合。背景の無効化とフォーカス制御はブラウザに任せる。 */
export function FullscreenDialog({ title, onCancel, children }: {
  title: string;
  onCancel: () => void;
  children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useBodyScrollLock();
  useLayoutEffect(() => {
    const el = dialog.current!;
    el.showModal();
    return () => el.close();
  }, []);

  return <dialog ref={dialog} aria-label={title}
    onCancel={event => { event.preventDefault(); onCancel(); }}
    className="!m-0 h-dvh !max-h-none w-full !max-w-none bg-white text-nicchyo-ink open:flex open:flex-col pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)]">
    {children}
  </dialog>;
}
