import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { Modal } from "./Modal";
import { DecorativeBackdrop, DismissBackdrop } from "./Backdrop";
import { FadeOverlay } from "./FadeOverlay";

it("小型ダイアログは内部クリックでは閉じず、背景と Escape で閉じる。無効な操作を飛ばしてフォーカスを循環する", () => {
  const close = vi.fn();
  render(
    <Modal compact open title="確認" onClose={close}>
      <input tabIndex={-1} aria-hidden="true" />
      <button type="button" disabled>処理中</button>
      <button type="button">先頭</button>
      <button type="button">末尾</button>
    </Modal>
  );
  const dialog = screen.getByRole("dialog", { name: "確認" });
  expect(dialog).toHaveFocus();
  fireEvent.keyDown(dialog, { key: "Tab", shiftKey: true });
  expect(screen.getByText("末尾")).toHaveFocus();
  fireEvent.keyDown(document, { key: "Tab" });
  expect(screen.getByText("先頭")).toHaveFocus();
  fireEvent.click(screen.getByText("先頭"));
  expect(close).not.toHaveBeenCalled();
  fireEvent.click(dialog.previousElementSibling!);
  expect(close).toHaveBeenCalledTimes(1);
  fireEvent.keyDown(document, { key: "Escape" });
  expect(close).toHaveBeenCalledTimes(2);
});

it("装飾は操作を遮らず、暗幕は指定した閉じる操作を呼ぶ", () => {
  const close = vi.fn();
  render(<>
    <DecorativeBackdrop className="z-0">背景</DecorativeBackdrop>
    <DismissBackdrop className="z-10" label="閉じる" onClose={close} />
    <FadeOverlay className="z-20" onClick={close}>履歴</FadeOverlay>
  </>);
  expect(screen.getByText("背景")).toHaveClass("pointer-events-none");
  expect(screen.getByText("背景")).toHaveAttribute("aria-hidden", "true");
  fireEvent.click(screen.getByRole("button", { name: "閉じる" }));
  fireEvent.click(screen.getByText("履歴"));
  expect(close).toHaveBeenCalledTimes(2);
});
