"use client";

import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";

export interface ModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
  /** 小画面では下寄せ。見出しと操作ボタンは呼び出し側が描画する。 */
  compact?: boolean;
  widthClassName?: string;
}

export function Modal({ open, onClose, title, children, compact = false, widthClassName = "max-w-2xl" }: ModalProps) {
  const dialogRef = useRef<HTMLDivElement>(null);
  // 呼び出し側が毎回新しい onClose を渡しても、開いている間に effect を張り直さない
  // （張り直すとクリーンアップで元の要素にフォーカスが戻ってしまう）
  // 開く直前にフォーカスがあった要素（閉じたら戻す）。autoFocus の入力欄が先にフォーカスを取るので、描画中に控える
  const previouslyFocusedRef = useRef<HTMLElement | null>(null);
  const wasOpenRef = useRef(false);
  if (open && !wasOpenRef.current && typeof document !== "undefined") {
    previouslyFocusedRef.current = document.activeElement as HTMLElement | null;
  }
  wasOpenRef.current = open;
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  });

  useEffect(() => {
    if (!open) return;

    const previouslyFocused = previouslyFocusedRef.current;
    // 中の入力欄に autoFocus されているときは、フォーカスを奪わない
    if (!dialogRef.current?.contains(document.activeElement)) dialogRef.current?.focus();

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        onCloseRef.current();
        return;
      }
      if (event.key !== "Tab") return;
      const candidates = dialogRef.current?.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), [tabindex]:not([tabindex="-1"])'
      );
      const focusable = Array.from(candidates ?? []).filter((element) => {
        if (element.tabIndex < 0 || element.matches(":disabled")) return false;
        // 選択済みのラジオグループは選択中の項目だけが Tab の停止位置になる。
        if (!(element instanceof HTMLInputElement) || element.type !== "radio" || !element.name) return true;
        return element.checked || !Array.from(candidates ?? []).some((other) =>
          other instanceof HTMLInputElement && other.type === "radio" &&
          other.form === element.form && other.name === element.name && other.checked
        );
      });
      if (!focusable.length) {
        event.preventDefault();
        dialogRef.current?.focus();
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && (document.activeElement === first || document.activeElement === dialogRef.current)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }

    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      previouslyFocused?.focus();
    };
  }, [open]);

  if (!open) return null;

  return createPortal(
    <div className={`fixed inset-0 z-50 flex justify-center p-4 ${compact ? "items-end sm:items-center" : "items-center"}`}>
      <div className={`absolute inset-0 ${compact ? "bg-black/40" : "bg-nicchyo-ink/40"}`} onClick={onClose} aria-hidden="true" />
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        className={compact
          ? "relative w-full max-w-sm max-h-[85dvh] overflow-y-auto rounded-2xl bg-white p-6 shadow-xl focus:outline-none"
          : `relative w-full ${widthClassName} max-h-[85vh] overflow-y-auto rounded-panel bg-white p-6 shadow-float ring-1 ring-line focus:outline-none`}
      >
        {!compact && (
          <div className="mb-4 flex items-center justify-between gap-4">
            <h2 className="text-base font-bold text-nicchyo-ink">{title}</h2>
            <button
              type="button"
              onClick={onClose}
              className="rounded-btn px-2 py-1 text-sm text-nicchyo-ink/55 hover:bg-nicchyo-base hover:text-nicchyo-ink"
            >
              閉じる
            </button>
          </div>
        )}
        {children}
      </div>
    </div>,
    document.body
  );
}
