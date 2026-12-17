"use client";

import { createContext, useContext, useId, type ReactNode } from "react";
import { Surface } from "@/components/ui";
import { cn } from "@/lib/utils/cn";

type SectionHeadProps = {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  headingId?: string;
  /** h2（ページの中のまとまり）か h3（パネルの中） */
  level?: 2 | 3;
};

/**
 * いまの見出しの段。ページ直下は 2、AdminSection の中は 3。
 * AdminPanel を AdminSection の中に置くと、見出しが自動で h3 になる（h2 が並ばない）。
 */
const HeadingLevelContext = createContext<2 | 3>(2);

/** まとまりの見出し行（見出し・一行説明・右の操作）。AdminSection と AdminPanel が共通で使う */
function SectionHead({ title, description, actions, headingId, level = 2 }: SectionHeadProps) {
  const Heading = level === 2 ? "h2" : "h3";
  return (
    <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
      <div className="min-w-0">
        <Heading
          id={headingId}
          className={cn("font-bold text-nicchyo-ink", level === 2 ? "text-lg" : "text-base")}
        >
          {title}
        </Heading>
        {description ? <p className="mt-0.5 text-xs text-nicchyo-ink/70">{description}</p> : null}
      </div>
      {actions ? <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}

type AdminSectionProps = {
  title: ReactNode;
  description?: ReactNode;
  /** 見出しの右（「すべて見る」リンク・追加ボタンなど） */
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
};

/**
 * ページの中のひとまとまり（docs/ADMIN_UI.md）。見出しは面の外に出し、中身は自由に並べる。
 * まとまりどうしの間隔は AdminPage が持つので、ここでは margin を付けない。
 */
export function AdminSection({ title, description, actions, children, className }: AdminSectionProps) {
  const headingId = useId();
  const level = useContext(HeadingLevelContext);
  return (
    <section aria-labelledby={headingId} className={cn("space-y-3", className)}>
      <SectionHead title={title} description={description} actions={actions} headingId={headingId} level={level} />
      <HeadingLevelContext.Provider value={3}>{children}</HeadingLevelContext.Provider>
    </section>
  );
}

type AdminPanelProps = {
  /** 面の中の見出し。無ければ見出し行を出さない */
  title?: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  /** 面の下端に区切って置く操作（保存ボタンなど） */
  footer?: ReactNode;
  /**
   * 中身の余白。md が既定。
   * none は一覧（AdminList）や表を端まで出すとき
   */
  padding?: "none" | "md";
  /** 見出しの段。省略すると置いた場所で決まる（ページ直下は 2、AdminSection の中は 3） */
  headingLevel?: 2 | 3;
  as?: "div" | "section" | "article" | "li";
  className?: string;
  children?: ReactNode;
};

/**
 * 白い面（docs/ADMIN_UI.md）。設定のまとまり・一覧・1件のカードはすべてこれに載せる。
 * 白地・角丸・枠をページの中で書かない。
 */
export function AdminPanel({
  title,
  description,
  actions,
  footer,
  padding = "md",
  headingLevel,
  as = "div",
  className,
  children,
}: AdminPanelProps) {
  const headingId = useId();
  const contextLevel = useContext(HeadingLevelContext);
  const hasHead = title !== undefined && title !== null;
  return (
    <Surface
      as={as}
      elevation="flat"
      padding="none"
      aria-labelledby={hasHead && as === "section" ? headingId : undefined}
      className={cn("overflow-hidden", className)}
    >
      {hasHead ? (
        <div className="border-b border-line px-5 py-4">
          <SectionHead
            title={title}
            description={description}
            actions={actions}
            headingId={headingId}
            level={headingLevel ?? contextLevel}
          />
        </div>
      ) : null}
      {children !== undefined && children !== null ? (
        <div className={padding === "md" ? "p-5" : undefined}>{children}</div>
      ) : null}
      {footer ? (
        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-line bg-nicchyo-ink/[0.02] px-5 py-3">
          {footer}
        </div>
      ) : null}
    </Surface>
  );
}

/**
 * ボタンを横に並べる行（フォームの下・ダイアログの下・パネルの中）。
 * スマホでは折り返す。主ボタンは最後（右端）に置く。
 */
export function AdminActions({
  children,
  align = "end",
  className,
}: {
  children: ReactNode;
  align?: "start" | "end" | "between";
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex flex-wrap items-center gap-2",
        align === "end" && "justify-end",
        align === "between" && "justify-between",
        className
      )}
    >
      {children}
    </div>
  );
}

/**
 * 絞り込み・検索・並び替えを横に並べる帯。一覧の上に置く。
 * 状態のピルと検索が両方ある受信トレイは ReviewToolbar を使う。
 */
export function AdminToolbar({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <Surface elevation="flat" padding="sm" className={cn("flex flex-wrap items-end gap-3", className)}>
      {children}
    </Surface>
  );
}
