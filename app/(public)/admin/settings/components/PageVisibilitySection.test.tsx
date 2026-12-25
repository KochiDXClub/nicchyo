import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createContext, useContext, type ReactNode } from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { PageVisibilitySection } from "./PageVisibilitySection";

vi.mock("@/lib/auth/AuthContext", () => ({
  useAuth: () => ({ permissions: { isAdmin: true }, isLoading: false }),
}));

// Radix のドロップダウンは jsdom では開きにくいので、選択肢をそのままボタンとして描く代役にする
vi.mock("@radix-ui/react-dropdown-menu", () => {
  const ChangeContext = createContext<(value: string) => void>(() => {});
  const Pass = ({ children }: { children?: ReactNode }) => <>{children}</>;
  return {
    Root: Pass,
    Trigger: Pass,
    Portal: Pass,
    Content: Pass,
    ItemIndicator: () => null,
    RadioGroup: ({ children, onValueChange }: { children?: ReactNode; onValueChange: (value: string) => void }) => (
      <ChangeContext.Provider value={onValueChange}>{children}</ChangeContext.Provider>
    ),
    RadioItem: function RadioItem({ value, children }: { value: string; children?: ReactNode }) {
      const onChange = useContext(ChangeContext);
      return (
        <button type="button" data-testid={`choose-${value}`} onClick={() => onChange(value)}>
          {children}
        </button>
      );
    },
  };
});

/** 最初のページの公開状態を「非公開」に変える（保存ボタンが押せる条件の「変更あり」を作る） */
function changeFirstPageToPrivate() {
  fireEvent.click(screen.getAllByTestId("choose-private")[0]);
}

// 選択肢のボタンが数百個あり getByRole は遅いので、文言から探す
const saveButton = () => screen.getByText("設定を保存").closest("button") as HTMLButtonElement;

describe("PageVisibilitySection", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn());
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("設定の読み込みに失敗したら、変更しても保存できない（既定値で全ページの公開状態を上書きしないため）", async () => {
    vi.mocked(fetch).mockResolvedValue(new Response("error", { status: 500 }));

    render(<PageVisibilitySection />);
    await screen.findByText(/設定の取得に失敗しました/);
    changeFirstPageToPrivate();

    expect(saveButton()).toBeDisabled();
  });

  it("設定を読み込めたら、変更すると保存できる", async () => {
    vi.mocked(fetch).mockResolvedValue(
      new Response(JSON.stringify({ pageVisibility: { pages: {} } }), { status: 200 })
    );

    render(<PageVisibilitySection />);
    await waitFor(() => expect(fetch).toHaveBeenCalled());
    changeFirstPageToPrivate();

    await waitFor(() => expect(saveButton()).toBeEnabled());
  });
});
