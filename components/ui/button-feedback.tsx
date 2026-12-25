import type { ReactNode } from "react";
import { Loader2 } from "lucide-react";

/** 共通ボタンの処理中表示。クリック・フォーム・フォーカスの制御はボタン本体で行う。 */
export function ButtonFeedback({
  loading = false,
  loadingText,
  icon,
  children,
}: {
  loading?: boolean;
  loadingText?: ReactNode;
  icon?: ReactNode;
  children?: ReactNode;
}) {
  if (!loading) return <>{icon}{children}</>;
  return (
    <>
      <Loader2 className="h-4 w-4 shrink-0 animate-spin motion-reduce:animate-none" aria-hidden="true" />
      {loadingText ?? children}
      {loadingText == null && <span className="sr-only">（処理中）</span>}
    </>
  );
}
