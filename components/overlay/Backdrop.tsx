import type { ReactNode } from "react";

/** 背後の画面を操作させず、枠外のクリックで閉じる。 */
export function DismissBackdrop({ label, onClose, className }: {
  label: string;
  onClose: () => void;
  className: string;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClose}
      className={`fixed inset-0 ${className}`}
    />
  );
}

/** 装飾専用。読み上げとポインター操作の対象にしない。 */
export function DecorativeBackdrop({ children, className }: {
  children?: ReactNode;
  className: string;
}) {
  return (
    <div aria-hidden="true" className={`pointer-events-none fixed inset-0 ${className}`}>
      {children}
    </div>
  );
}
