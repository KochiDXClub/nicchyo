import { act, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  createClient: vi.fn(),
  getUser: vi.fn(),
  signOut: vi.fn(),
  signInWithPassword: vi.fn(),
  refresh: vi.fn(),
  membership: vi.fn(),
  authListener: null as null | ((event: string, session: unknown) => void),
}));

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: mocks.refresh }) }));
vi.mock("@/utils/supabase/client", () => ({ createClient: mocks.createClient }));

import { AuthProvider, useAuth } from "./AuthContext";

function fakeClient() {
  return {
    auth: {
      getUser: mocks.getUser,
      signOut: mocks.signOut,
      signInWithPassword: mocks.signInWithPassword,
      onAuthStateChange: (listener: (event: string, session: unknown) => void) => {
        mocks.authListener = listener;
        return { data: { subscription: { unsubscribe: vi.fn() } } };
      },
    },
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: () => mocks.membership() }) }) }),
  };
}

let auth: ReturnType<typeof useAuth>;
function Probe() {
  auth = useAuth();
  return <p>{auth.isLoading ? "loading" : auth.isLoggedIn ? `in:${auth.user?.name}` : "out"}</p>;
}

describe("AuthProvider", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.createClient.mockImplementation(fakeClient);
    mocks.authListener = null;
    mocks.membership.mockResolvedValue({ data: null, error: null });
  });

  it("Supabase を読み込んでからログイン状態を反映する", async () => {
    mocks.getUser.mockResolvedValue({
      data: { user: { id: "u1", email: "taro@example.com", app_metadata: {}, user_metadata: { name: "太郎" } } },
      error: null,
    });
    render(<AuthProvider><Probe /></AuthProvider>);
    expect(screen.getByText("loading")).toBeTruthy();
    await waitFor(() => expect(screen.getByText("in:太郎")).toBeTruthy());
    expect(mocks.createClient).toHaveBeenCalledTimes(1);
  });

  it("未ログインなら読み込み後に未ログインになる", async () => {
    mocks.getUser.mockResolvedValue({ data: { user: null }, error: { name: "AuthSessionMissingError", message: "" } });
    render(<AuthProvider><Probe /></AuthProvider>);
    await waitFor(() => expect(screen.getByText("out")).toBeTruthy());
  });

  it("ログインとログアウトは同じクライアントを使い回す", async () => {
    mocks.getUser.mockResolvedValue({ data: { user: null }, error: null });
    mocks.signInWithPassword.mockResolvedValue({
      data: { user: { id: "u2", email: "hanako@example.com", app_metadata: {}, user_metadata: {} } },
      error: null,
    });
    mocks.signOut.mockResolvedValue({ error: null });
    render(<AuthProvider><Probe /></AuthProvider>);
    await waitFor(() => expect(screen.getByText("out")).toBeTruthy());
    // クライアントはページ全体で1つ。ログイン・ログアウトで作り直さない
    const created = mocks.createClient.mock.calls.length;

    await act(async () => {
      await auth.loginWithCredentials("hanako@example.com", "pw");
    });
    expect(screen.getByText("in:hanako")).toBeTruthy();

    await act(async () => {
      await auth.logout();
    });
    expect(screen.getByText("out")).toBeTruthy();
    expect(mocks.refresh).toHaveBeenCalled();
    expect(mocks.createClient.mock.calls.length).toBe(created);
  });

  const VENDOR = {
    id: "v1",
    email: "shop@example.com",
    app_metadata: { role: "vendor" },
    user_metadata: { name: "山田" },
  };

  it("タブに戻ったときの SIGNED_IN では、所属店舗を読み直さず、User も差し替えない", async () => {
    mocks.getUser.mockResolvedValue({ data: { user: VENDOR }, error: null });
    mocks.membership.mockResolvedValue({ data: { vendor_id: "shop-1", role: "owner", permissions: [], created_at: null }, error: null });
    render(<AuthProvider><Probe /></AuthProvider>);
    await waitFor(() => expect(screen.getByText("in:山田")).toBeTruthy());
    const before = auth.user;
    expect(before?.vendorId).toBe("shop-1");

    // 次に読み直すと失敗する状態でも、前の所属店舗が残る
    mocks.membership.mockResolvedValue({ data: null, error: { message: "offline" } });
    await act(async () => {
      mocks.authListener?.("SIGNED_IN", { user: VENDOR });
      await Promise.resolve();
    });

    expect(mocks.membership).toHaveBeenCalledTimes(1);
    expect(auth.user).toBe(before);
    expect(auth.user?.shopMembershipLookupFailed).toBeUndefined();
  });

  it("SIGNED_IN の処理中に SIGNED_OUT が来たら、遅れて終わった処理でログイン状態に戻さない", async () => {
    mocks.getUser.mockResolvedValue({ data: { user: null }, error: null });
    render(<AuthProvider><Probe /></AuthProvider>);
    await waitFor(() => expect(screen.getByText("out")).toBeTruthy());

    let resolveMembership!: (value: unknown) => void;
    mocks.membership.mockReturnValue(new Promise((resolve) => (resolveMembership = resolve)));
    act(() => mocks.authListener?.("SIGNED_IN", { user: VENDOR }));
    act(() => mocks.authListener?.("SIGNED_OUT", null));
    await act(async () => {
      resolveMembership({ data: null, error: null });
      await Promise.resolve();
    });

    expect(screen.getByText("out")).toBeTruthy();
  });

  it("最初の確認で例外が起きても、ログイン状態の変化は購読する", async () => {
    mocks.getUser.mockRejectedValue(new Error("network"));
    vi.spyOn(console, "error").mockImplementation(() => {});
    render(<AuthProvider><Probe /></AuthProvider>);
    await waitFor(() => expect(screen.getByText("out")).toBeTruthy());
    expect(mocks.authListener).not.toBeNull();

    await act(async () => {
      mocks.authListener?.("SIGNED_IN", { user: { id: "u3", email: "jiro@example.com", app_metadata: {}, user_metadata: { name: "次郎" } } });
      await Promise.resolve();
    });
    await waitFor(() => expect(screen.getByText("in:次郎")).toBeTruthy());
  });
});
