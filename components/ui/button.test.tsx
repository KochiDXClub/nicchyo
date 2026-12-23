import React from "react";
import { render, screen, fireEvent } from "@testing-library/react";
import { describe, it, expect, vi } from "vitest";
import { Button, buttonClass } from "./button";

describe("buttonClass", () => {
  it("既定は primary / md / pill", () => {
    const c = buttonClass();
    expect(c).toContain("bg-citrus");
    expect(c).toContain("min-h-[3rem]");
    expect(c).toContain("rounded-chip");
  });

  it("variant ごとに面の指定が変わる", () => {
    expect(buttonClass({ variant: "primary" })).toContain("bg-citrus");
    expect(buttonClass({ variant: "ink" })).toContain("bg-nicchyo-ink");
    expect(buttonClass({ variant: "secondary" })).toContain("bg-sun-soft");
    expect(buttonClass({ variant: "quiet" })).toContain("bg-white");
    expect(buttonClass({ variant: "ghost" })).toContain("hover:bg-nicchyo-ink/[0.06]");
  });

  it("主操作だけにシールの影を残し、副操作も枠でボタンだと分かる", () => {
    expect(buttonClass().split(" ")).toContain("sticker");
    for (const variant of ["secondary", "quiet"] as const) {
      const classes = buttonClass({ variant }).split(" ");
      expect(classes).not.toContain("sticker");
      expect(classes).toContain("border-nicchyo-ink/65");
    }
  });

  it("すべての種類で影と独立したフォーカスの輪郭を出す", () => {
    for (const variant of ["primary", "ink", "secondary", "quiet", "ghost"] as const) {
      expect(buttonClass({ variant })).toContain("focus-visible:outline-nicchyo-ink");
    }
  });

  it("size ごとに高さが変わる", () => {
    expect(buttonClass({ size: "sm" })).toContain("min-h-tap");
    expect(buttonClass({ size: "md" })).toContain("min-h-[3rem]");
    expect(buttonClass({ size: "lg" })).toContain("min-h-[3.5rem]");
    expect(buttonClass({ size: "icon" })).toContain("h-tap");
  });

  it("shape=soft のときだけ角丸が rounded-btn になる", () => {
    expect(buttonClass({ shape: "pill" })).toContain("rounded-chip");
    const soft = buttonClass({ shape: "soft" });
    expect(soft).toContain("rounded-btn");
    expect(soft).not.toContain("rounded-chip");
  });

  it("指で押せる大きさ(44px)を満たすのは md 以上", () => {
    // 画面の主な操作を sm にしないための歯止め。md は 48px、lg は 56px
    expect(buttonClass({ size: "md" })).toContain("min-h-[3rem]");
    expect(buttonClass({ size: "lg" })).toContain("min-h-[3.5rem]");
  });

  it("reduced motion では拡大縮小を打ち消す", () => {
    const c = buttonClass();
    expect(c).toContain("active:scale-95");
    expect(c).toContain("motion-reduce:active:scale-100");
  });

  it("className は twMerge で後勝ちになる（呼び出し側が面を上書きできる）", () => {
    // 部分一致だと hover:bg-… を拾ってしまうのでクラス単位で見る
    const classes = buttonClass({ variant: "primary", className: "bg-white" }).split(/\s+/);
    expect(classes).toContain("bg-white");
    expect(classes).not.toContain("bg-citrus");
    // 状態つきの指定（hover:）は別物なので残る
    expect(classes).toContain("hover:brightness-105");
  });
});

describe("Button", () => {
  it("送信中は二重操作を防ぎ、ラベルと読み上げ状態を切り替える", () => {
    const onClick = vi.fn();
    const { rerender } = render(
      <Button type="submit" loading loadingText="送信しています…" onClick={onClick}>送信する</Button>
    );
    const busy = screen.getByRole("button", { name: "送信しています…", busy: true });
    expect(busy).toBeDisabled();
    expect(busy).toHaveAttribute("type", "submit");
    expect(busy.querySelector("svg")).toHaveClass("motion-reduce:animate-none");
    fireEvent.click(busy);
    expect(onClick).not.toHaveBeenCalled();
    rerender(<Button type="submit" onClick={onClick}>送信する</Button>);
    const ready = screen.getByRole("button", { name: "送信する", busy: false });
    expect(ready).toBeEnabled();
    fireEvent.click(ready);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("専用の送信中ラベルがないときは操作名と処理中の説明を保つ", () => {
    render(<Button loading>保存</Button>);
    expect(screen.getByRole("button", { name: /保存.*処理中/, busy: true })).toBeDisabled();
  });

  it("type を指定しなければ button になる（form の中で submit しない）", () => {
    render(<Button>送信しない</Button>);
    expect(screen.getByRole("button")).toHaveAttribute("type", "button");
  });

  it("type は上書きできる", () => {
    render(<Button type="submit">送信</Button>);
    expect(screen.getByRole("button")).toHaveAttribute("type", "submit");
  });

  it("onClick が呼ばれる", () => {
    const onClick = vi.fn();
    render(<Button onClick={onClick}>押す</Button>);
    fireEvent.click(screen.getByRole("button"));
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("disabled のとき click が伝わらない", () => {
    const onClick = vi.fn();
    render(
      <Button onClick={onClick} disabled>
        押せない
      </Button>
    );
    fireEvent.click(screen.getByRole("button"));
    expect(onClick).not.toHaveBeenCalled();
  });

  it("ref を転送する", () => {
    const ref = React.createRef<HTMLButtonElement>();
    render(<Button ref={ref}>参照</Button>);
    expect(ref.current).toBeInstanceOf(HTMLButtonElement);
  });
});
