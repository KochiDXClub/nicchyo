import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import faqEn from "@/content/i18n/faq.en.json";
import { DEFAULT_SITE_COPY } from "@/lib/site-copy/content";
import SiteCopyAdminPage from "./page";
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }), usePathname: () => "/admin/site-copy" }));
// 画面は本物の共通部品（AdminPage など）で描く。サイドバーを含む外枠（AdminLayout）だけ外す
vi.mock("@/components/admin/AdminLayout", () => ({ AdminLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });
it("下書きを編集し、差分確認を経て公開する", async () => {
  const fetchMock = vi.fn().mockImplementation(async (_url: string, options?: RequestInit) => {
    if (options?.method === "PUT") return { ok: true, json: async () => ({ revision: 1 }) };
    return { ok: true, json: async () => ({ draft: DEFAULT_SITE_COPY, published: DEFAULT_SITE_COPY, revision: 0, history: [] }) };
  });
  vi.stubGlobal("fetch", fetchMock);
  vi.spyOn(window, "confirm").mockReturnValue(true);
  render(<SiteCopyAdminPage />);
  const title = await screen.findByDisplayValue(DEFAULT_SITE_COPY.texts["faq.title"]);
  fireEvent.change(title, { target: { value: "新しい見出し" } });
  fireEvent.click(screen.getByRole("button", { name: "公開前の差分を確認" }));
  expect(screen.getByText("変更後：新しい見出し")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "この内容を公開" }));
  await waitFor(() => expect(fetchMock).toHaveBeenCalledWith("/api/admin/site-copy", expect.objectContaining({ method: "PUT", body: expect.stringContaining('"publish":true') })));
});

it("English で質問と回答の英訳を編集し、日本語の原文と一緒に保存する", async () => {
  const [item] = DEFAULT_SITE_COPY.faq;
  const fetchMock = vi.fn().mockImplementation(async (_url: string, options?: RequestInit) => ({
    ok: true,
    json: async () => (options?.method === "PUT" ? { revision: 1 } : { draft: DEFAULT_SITE_COPY, published: DEFAULT_SITE_COPY, revision: 0, history: [] }),
  }));
  vi.stubGlobal("fetch", fetchMock);
  render(<SiteCopyAdminPage />);
  fireEvent.click(await screen.findByRole("button", { name: "English" }));
  fireEvent.click(screen.getByRole("button", { name: "質問と回答" }));
  fireEvent.change(screen.getByPlaceholderText(faqEn["map-free"].q), { target: { value: "Free?" } });
  fireEvent.click(screen.getByRole("button", { name: "公開前の差分を確認" }));
  expect(screen.getByText("変更後：Free?")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "下書き保存" }));
  await waitFor(() => expect(fetchMock).toHaveBeenCalledWith("/api/admin/site-copy", expect.objectContaining({ method: "PUT" })));
  const put = fetchMock.mock.calls.find(([, options]) => options?.method === "PUT");
  expect(JSON.parse(put?.[1]?.body as string).content.en.texts).toEqual({ "faq-items.map-free.q": { text: "Free?", source: item.q } });
});

it("質問の日本語を変えると、英語の欄に英訳が使われていないと出す", async () => {
  const [item] = DEFAULT_SITE_COPY.faq;
  const draft = { ...DEFAULT_SITE_COPY, en: { texts: { "faq-items.map-free.q": { text: "Free?", source: item.q } } } };
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: async () => ({ draft, published: draft, revision: 0, history: [] }) }));
  render(<SiteCopyAdminPage />);
  fireEvent.click(await screen.findByRole("button", { name: "質問と回答" }));
  fireEvent.change(screen.getByDisplayValue(item.q), { target: { value: "変更後の質問" } });
  fireEvent.click(screen.getByRole("button", { name: "English" }));
  expect(screen.getByText(/この英訳は使われていません/)).toBeInTheDocument();
});
