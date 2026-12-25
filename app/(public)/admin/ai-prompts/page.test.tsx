import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { DEFAULT_AI_PROMPTS } from "@/lib/grandma/prompts/promptKeys";

let permissions = { isAdmin: true };

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/admin/ai-prompts",
}));
vi.mock("@/lib/auth/AuthContext", () => ({ useAuth: () => ({ permissions, isLoading: false }) }));
// 画面は本物の共通部品（AdminPage・AdminSection など）で描く。サイドバーを含む外枠（AdminLayout）だけ外す
vi.mock("@/components/admin/AdminLayout", () => ({ AdminLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock("@/lib/admin/toast", () => ({ showToast: { success: vi.fn(), error: vi.fn() } }));
// 文面の編集とは別の保存を持つまとまり。それぞれ自分で API を読むので、ここでは置き換える
vi.mock("./components/ModelSettings", () => ({ ModelSettings: () => <p>モデルの割り当て</p> }));
vi.mock("./components/ModelPlayground", () => ({ ModelPlayground: () => <p>モデルの対話テスト</p> }));
vi.mock("./components/ConversationSettings", () => ({ ConversationSettings: () => <p>会話の設定</p> }));

import AdminAiPromptsPage from "./page";

const fetchMock = vi.fn();

beforeEach(() => {
  permissions = { isAdmin: true };
  fetchMock.mockReset();
  fetchMock.mockImplementation(async (_url: string, init?: RequestInit) => {
    if (init?.method === "PUT") return new Response(JSON.stringify({ ok: true }), { status: 200 });
    return new Response(JSON.stringify({ prompts: DEFAULT_AI_PROMPTS }), { status: 200 });
  });
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("AIの設定のページ", () => {
  it("共通の外枠に見出しを出し、読み込んだあと文面の項目を並べる", async () => {
    render(<AdminAiPromptsPage />);
    expect(screen.getByRole("heading", { level: 1, name: "AIの設定" })).toBeTruthy();
    const field = await screen.findByLabelText("会話ルール");
    expect((field as HTMLTextAreaElement).value).toBe(DEFAULT_AI_PROMPTS["consult.conversation_rules"]);
    expect(screen.getByRole("heading", { level: 2, name: "会話のルール" })).toBeTruthy();
    expect(screen.getByText("モデルの割り当て")).toBeTruthy();
    expect(screen.getByText("会話の設定")).toBeTruthy();
    // 何も直していなければ保存できない
    expect((screen.getByRole("button", { name: "変更なし" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("直した項目だけを、理由と一緒に保存する", async () => {
    render(<AdminAiPromptsPage />);
    const field = await screen.findByLabelText("今週のメモ", { selector: "textarea" });
    fireEvent.change(field, { target: { value: "今週は雨の予報です" } });
    expect(screen.getByText("未保存")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("変更した理由（任意）"), { target: { value: " 雨のため " } });

    fireEvent.click(screen.getByRole("button", { name: "1件を保存" }));

    await waitFor(() => expect(fetchMock.mock.calls.some(([, init]) => init?.method === "PUT")).toBe(true));
    const [url, init] = fetchMock.mock.calls.find(([, i]) => i?.method === "PUT")!;
    expect(url).toBe("/api/admin/ai-prompts");
    expect(JSON.parse(init.body as string)).toEqual({
      prompts: { "consult.operator_note": "今週は雨の予報です" },
      note: "雨のため",
    });
  });

  it("管理者でなければ何も出さない", () => {
    permissions = { isAdmin: false };
    const { container } = render(<AdminAiPromptsPage />);
    expect(container.firstChild).toBeNull();
  });
});
