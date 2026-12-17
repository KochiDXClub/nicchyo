"use client";

import * as React from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils/cn";

/**
 * 管理画面の入力欄（docs/ADMIN_UI.md）。
 *
 * 見出し・補足・エラーの並びと、入力欄の枠・フォーカスの見た目を1か所で決める。
 * ページの中で <input className="rounded-lg border px-3 py-2"> のように書かない。
 */

const controlBase = cn(
  "block w-full rounded-btn bg-white text-sm text-nicchyo-ink",
  "ring-1 ring-inset ring-nicchyo-ink/55 placeholder:text-nicchyo-ink/45",
  "transition-shadow focus:outline-none focus:ring-2 focus:ring-nicchyo-ink",
  "disabled:cursor-not-allowed disabled:bg-nicchyo-ink/[0.03] disabled:text-nicchyo-ink/70",
  "aria-[invalid=true]:ring-2 aria-[invalid=true]:ring-status-critical-fg/70"
);

/** 素の入力欄のクラスが欲しいとき用（日付・色など、下の部品で包めない入力）。写経しない */
export function adminInputClass(className?: string) {
  return cn(controlBase, "min-h-tap px-3", className);
}

export const AdminInput = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(
  function AdminInput({ className, ...props }, ref) {
    return <input ref={ref} className={adminInputClass(className)} {...props} />;
  }
);

export const AdminTextarea = React.forwardRef<
  HTMLTextAreaElement,
  React.TextareaHTMLAttributes<HTMLTextAreaElement>
>(function AdminTextarea({ className, rows = 4, ...props }, ref) {
  return <textarea ref={ref} rows={rows} className={cn(controlBase, "px-3 py-2.5 leading-relaxed", className)} {...props} />;
});

export const AdminSelect = React.forwardRef<HTMLSelectElement, React.SelectHTMLAttributes<HTMLSelectElement>>(
  function AdminSelect({ className, children, ...props }, ref) {
    return (
      <div className={cn("relative", className)}>
        <select ref={ref} className={cn(controlBase, "min-h-tap appearance-none pl-3 pr-9")} {...props}>
          {children}
        </select>
        <ChevronDown
          className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-nicchyo-ink/70"
          aria-hidden="true"
        />
      </div>
    );
  }
);

type AdminCheckboxProps = Omit<React.InputHTMLAttributes<HTMLInputElement>, "type"> & {
  label: React.ReactNode;
  /** ラベルの下に添える補足 */
  hint?: React.ReactNode;
};

/**
 * チェックボックス（とラベル）。行全体が押せる大きさ（44px）になる。
 * 自分でラベルを持つので AdminField の中には入れない
 */
export const AdminCheckbox = React.forwardRef<HTMLInputElement, AdminCheckboxProps>(function AdminCheckbox(
  { label, hint, className, id, "aria-describedby": describedByProp, ...props },
  ref
) {
  const autoId = React.useId();
  const inputId = id ?? autoId;
  const hintId = hint ? `${inputId}-hint` : undefined;
  const labelId = `${inputId}-label`;
  return (
    <label htmlFor={inputId} className={cn("flex min-h-tap cursor-pointer items-start gap-3 py-2.5", className)}>
      <input
        ref={ref}
        id={inputId}
        type="checkbox"
        aria-labelledby={labelId}
        aria-describedby={[describedByProp, hintId].filter(Boolean).join(" ") || undefined}
        className="mt-0.5 h-5 w-5 shrink-0 cursor-pointer accent-nicchyo-ink disabled:cursor-not-allowed"
        {...props}
      />
      <span className="min-w-0">
        <span id={labelId} className="block text-sm text-nicchyo-ink">
          {label}
        </span>
        {hint ? (
          <span id={hintId} className="mt-0.5 block text-xs text-nicchyo-ink/70">
            {hint}
          </span>
        ) : null}
      </span>
    </label>
  );
});

type AdminRadioProps = Omit<React.InputHTMLAttributes<HTMLInputElement>, "type"> & {
  label: React.ReactNode;
  /** ラベルの下に添える補足 */
  hint?: React.ReactNode;
};

/**
 * ラジオボタン（とラベル）。AdminCheckbox と同じ形で、行全体が押せる大きさ（44px）になる。
 * 同じ name のものを <fieldset> と <legend> で囲んで1つの選択にする。AdminField の中には入れない
 */
export const AdminRadio = React.forwardRef<HTMLInputElement, AdminRadioProps>(function AdminRadio(
  { label, hint, className, id, "aria-describedby": describedByProp, ...props },
  ref
) {
  const autoId = React.useId();
  const inputId = id ?? autoId;
  const hintId = hint ? `${inputId}-hint` : undefined;
  const labelId = `${inputId}-label`;
  return (
    <label htmlFor={inputId} className={cn("flex min-h-tap cursor-pointer items-start gap-3 py-2.5", className)}>
      <input
        ref={ref}
        id={inputId}
        type="radio"
        aria-labelledby={labelId}
        aria-describedby={[describedByProp, hintId].filter(Boolean).join(" ") || undefined}
        className="mt-0.5 h-5 w-5 shrink-0 cursor-pointer accent-nicchyo-ink disabled:cursor-not-allowed"
        {...props}
      />
      <span className="min-w-0">
        <span id={labelId} className="block text-sm text-nicchyo-ink">
          {label}
        </span>
        {hint ? (
          <span id={hintId} className="mt-0.5 block text-xs text-nicchyo-ink/70">
            {hint}
          </span>
        ) : null}
      </span>
    </label>
  );
});

/**
 * チェックボックス・ラジオボタンの組の見出し。<fieldset> と <legend> で囲み、組に名前を付ける。
 * 見出しの見た目は AdminField のラベルと同じ
 */
export function AdminFieldset({
  legend,
  hint,
  className,
  children,
}: {
  legend: React.ReactNode;
  hint?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}) {
  const hintId = React.useId();
  return (
    <fieldset className={cn("min-w-0", className)} aria-describedby={hint ? hintId : undefined}>
      <legend className="text-xs font-semibold text-nicchyo-ink/80">{legend}</legend>
      {hint ? (
        <p id={hintId} className="mt-0.5 text-xs text-nicchyo-ink/70">
          {hint}
        </p>
      ) : null}
      <div className="mt-1">{children}</div>
    </fieldset>
  );
}

type AdminFieldProps = {
  label: React.ReactNode;
  /** 入力の目安・書き方（エラーが無いときも出す） */
  hint?: React.ReactNode;
  /** エラーの文。あると入力欄が赤枠になり、読み上げにもつながる */
  error?: React.ReactNode;
  required?: boolean;
  /** 入力欄に付ける id。省略すると自動で付ける */
  id?: string;
  className?: string;
  /** 入力欄は1つだけ渡す（AdminInput / AdminSelect / AdminTextarea など） */
  children: React.ReactElement<{
    id?: string;
    "aria-describedby"?: string;
    "aria-invalid"?: boolean;
    required?: boolean;
  }>;
};

/**
 * 見出し・入力欄・補足・エラーを縦に並べる1項目。
 * label と入力欄を id でつなぎ、補足とエラーを aria-describedby でつなぐ（子に自動で付ける）。
 */
export function AdminField({ label, hint, error, required = false, id, className, children }: AdminFieldProps) {
  const autoId = React.useId();
  const inputId = children.props.id ?? id ?? autoId;
  const hintId = hint ? `${inputId}-hint` : undefined;
  const errorId = error ? `${inputId}-error` : undefined;
  const describedBy =
    [children.props["aria-describedby"], hintId, errorId].filter(Boolean).join(" ") || undefined;

  const control = React.cloneElement(children, {
    id: inputId,
    "aria-describedby": describedBy,
    "aria-invalid": error ? true : children.props["aria-invalid"],
    required: required || children.props.required,
  });

  return (
    <div className={cn("space-y-1.5", className)}>
      <label htmlFor={inputId} className="block text-xs font-semibold text-nicchyo-ink/80">
        {label}
        {required ? (
          <span className="ml-1 text-status-critical-fg" aria-hidden="true">
            *
          </span>
        ) : null}
      </label>
      {control}
      {hint ? (
        <p id={hintId} className="text-xs text-nicchyo-ink/70">
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={errorId} className="text-xs font-medium text-status-critical-fg">
          {error}
        </p>
      ) : null}
    </div>
  );
}
