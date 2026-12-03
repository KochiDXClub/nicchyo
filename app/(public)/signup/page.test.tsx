import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";

const signUp = vi.fn();
const push = vi.fn();
const turnstileProps: { resetKey?: number; onVerify?: (token: string) => void }[] = [];

vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
vi.mock("@/utils/supabase/client", () => ({ createClient: () => ({ auth: { signUp } }) }));
vi.mock("../../components/NavigationBar", () => ({ default: () => null }));
vi.mock("@/components/navigation/NicchyoLogoLink", () => ({ NicchyoLogoLink: () => null }));
vi.mock("../../components/TurnstileWidget", () => ({
  default: (props: { resetKey?: number; onVerify: (token: string) => void }) => {
    turnstileProps.push(props);
    return null;
  },
}));

import SignupPage from "./page";

function fill() {
  fireEvent.change(screen.getByLabelText(/お名前/), { target: { value: "日曜 太郎" } });
  fireEvent.change(screen.getByLabelText("メールアドレス"), { target: { value: "taro@example.com" } });
  fireEvent.change(screen.getByLabelText("パスワード"), { target: { value: "pw" } });
  fireEvent.change(screen.getByLabelText("パスワード（確認）"), { target: { value: "pw" } });
}
const submit = async () => {
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: /登録してはじめる/ }));
  });
};
const lastTurnstile = () => turnstileProps[turnstileProps.length - 1];

beforeEach(() => {
  vi.clearAllMocks();
  turnstileProps.length = 0;
  vi.stubEnv("NEXT_PUBLIC_TURNSTILE_SITE_KEY", "site-key");
});

describe("SignupPage", () => {
  it("失敗したら日本語のエラーを出し、認証をやり直させる（使用済みのトークンで送り直さない）", async () => {
    signUp.mockResolvedValueOnce({ data: { user: null, session: null }, error: { code: "weak_password", message: "Password should be..." } });
    render(<SignupPage />);
    fill();
    act(() => lastTurnstile().onVerify?.("token-1"));
    const resetKeyBefore = lastTurnstile().resetKey;

    await submit();

    expect(screen.getByRole("alert")).toHaveTextContent("パスワードが短いか");
    expect(screen.queryByText(/Password should/)).not.toBeInTheDocument();
    expect(lastTurnstile().resetKey).toBe((resetKeyBefore ?? 0) + 1);

    // 認証し直す前に送ると、認証を求める
    await submit();
    expect(signUp).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("alert")).toHaveTextContent("認証を完了してください。");
  });

  it("signUp が例外を投げても「登録中...」のまま固まらない", async () => {
    signUp.mockRejectedValueOnce(new Error("network"));
    render(<SignupPage />);
    fill();
    act(() => lastTurnstile().onVerify?.("token-1"));

    await submit();

    expect(screen.getByRole("button", { name: /登録してはじめる/ })).toBeEnabled();
    expect(screen.getByRole("alert")).toHaveTextContent("アカウントを作成できませんでした");
  });

  it("メールの確認が必要なら、地図へ移らずに確認メールの案内を出す", async () => {
    signUp.mockResolvedValueOnce({ data: { user: { id: "u" }, session: null }, error: null });
    render(<SignupPage />);
    fill();
    act(() => lastTurnstile().onVerify?.("token-1"));

    await submit();

    expect(push).not.toHaveBeenCalled();
    expect(screen.getByRole("status")).toHaveTextContent("taro@example.com に確認のメールを送りました");
  });

  it("すぐログインできる設定なら、地図へ移る", async () => {
    signUp.mockResolvedValueOnce({ data: { user: { id: "u" }, session: { access_token: "t" } }, error: null });
    render(<SignupPage />);
    fill();
    act(() => lastTurnstile().onVerify?.("token-1"));

    await submit();

    expect(push).toHaveBeenCalledWith("/map");
  });
});
