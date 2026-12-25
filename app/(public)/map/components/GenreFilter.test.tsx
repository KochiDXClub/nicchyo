import { useState } from "react";
import { describe, expect, test, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { GenreFilter } from "./GenreFilter";

const baseProps = {
  selected: null,
  favoritesActive: false,
  favoriteCount: 0,
  onToggleFavorites: () => {},
};

describe("GenreFilter", () => {
  test("labelFor を渡さなければ、チップは値（日本語の名前）をそのまま出す", () => {
    render(<GenreFilter {...baseProps} categories={["野菜・果物", "食べ物"]} onSelect={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "カテゴリーで絞る" }));
    expect(screen.getByRole("button", { name: "野菜・果物" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "食べ物" })).toBeTruthy();
  });

  test("labelFor の表示名を出すが、選んだときに渡る値は日本語の名前のまま", () => {
    const onSelect = vi.fn();
    const labels: Record<string, string> = { "野菜・果物": "Vegetables and fruit", "食べ物": "Food and snacks" };
    render(
      <GenreFilter
        {...baseProps}
        categories={["野菜・果物", "食べ物"]}
        labelFor={(cat) => labels[cat] ?? cat}
        onSelect={onSelect}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "カテゴリーで絞る" }));
    fireEvent.click(screen.getByRole("button", { name: "Vegetables and fruit" }));
    expect(onSelect).toHaveBeenCalledWith("野菜・果物");
  });

  test("項目へ移動し、選択と解除のあともフォーカスが残る", () => {
    function StatefulFilter() {
      const [selected, setSelected] = useState<string | null>(null);
      return <GenreFilter {...baseProps} selected={selected} categories={["食べ物", "植物"]}
        onSelect={(category) => setSelected(category === selected ? null : category)} />;
    }
    render(<StatefulFilter />);
    const trigger = () => screen.getByRole("button", { name: "カテゴリーで絞る" });
    trigger().focus();
    fireEvent.click(trigger());
    const choice = screen.getByRole("button", { name: "食べ物" });
    expect(choice).toHaveFocus();
    fireEvent.keyDown(choice, { key: "Escape" });
    expect(trigger()).toHaveFocus();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    fireEvent.click(trigger());
    fireEvent.click(screen.getByRole("button", { name: "食べ物" }));
    const clear = screen.getByRole("button", { name: "食べ物の絞り込みを解除" });
    expect(clear).toHaveFocus();
    fireEvent.click(clear);
    expect(trigger()).toHaveFocus();
  });

  test("カテゴリーが未取得のときは空のダイアログを表示しない", () => {
    render(<GenreFilter {...baseProps} categories={[]} onSelect={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "カテゴリーで絞る" }));
    expect(screen.getByRole("status")).toHaveTextContent("表示できるカテゴリーはありません。");
  });
});
