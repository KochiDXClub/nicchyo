"use client";

import { useId, useState, type ReactNode } from "react";

/**
 * 使い方の1手順。タイトルをタップすると、その下に見本の画面（children）が開く。
 * 閉じているあいだは見本を表示しない（画面の外では動きも止まる）。
 */
export default function HowToStep({
  no,
  title,
  art,
  bg,
  children,
}: {
  no: string;
  title: string;
  /** 絵（SVG）。関数ではなく要素で受け取る（サーバーからクライアントへ渡せるように） */
  art: ReactNode;
  bg: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const panelId = useId();

  return (
    <li className={`sticker overflow-hidden rounded-tile ${bg}`}>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((v) => !v)}
        className="flex min-h-[5.5rem] w-full items-center gap-4 px-4 py-3 text-left"
      >
        <span aria-hidden className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-nicchyo-ink text-lg font-black text-white">
          {no}
        </span>
        <span className="min-w-0 flex-1 text-xl font-black text-nicchyo-ink">{title}</span>
        {art}
        <span aria-hidden className="flex h-tap w-tap shrink-0 items-center justify-center rounded-full bg-white text-xl font-black text-nicchyo-ink">
          {open ? "−" : "＋"}
        </span>
      </button>
      <div id={panelId} hidden={!open} className="border-t-3 border-nicchyo-ink bg-white p-3">
        {children}
      </div>
    </li>
  );
}
