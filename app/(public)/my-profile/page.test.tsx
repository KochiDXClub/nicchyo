import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { User } from "@/lib/auth/types";

const uploadAccountAvatar = vi.fn();
const deleteAccountAvatars = vi.fn();
const keepOnlyAvatar = vi.fn();
const discardAvatar = vi.fn();
const canDecodeImage = vi.fn();
const updateProfile = vi.fn();
let currentUser: User | null;
let authLoading = false;

vi.mock("@/lib/auth/accountAvatar", () => ({
  AVATAR_PICK_MAX_BYTES: 10 * 1024 * 1024,
  uploadAccountAvatar: (...args: unknown[]) => uploadAccountAvatar(...args),
  deleteAccountAvatars: (...args: unknown[]) => deleteAccountAvatars(...args),
  keepOnlyAvatar: (...args: unknown[]) => keepOnlyAvatar(...args),
  discardAvatar: (...args: unknown[]) => discardAvatar(...args),
}));
vi.mock("@/lib/image/clientCompression", () => ({
  canDecodeImage: (...args: unknown[]) => canDecodeImage(...args),
  IMAGE_DECODE_ERROR_MESSAGE: "この形式の写真は読み込めませんでした。",
}));
vi.mock("../../../lib/auth/AuthContext", () => ({
  useAuth: () => ({ isLoggedIn: !!currentUser, isLoading: authLoading, user: currentUser, updateProfile, logout: vi.fn() }),
}));
vi.mock("../../components/NavigationBar", () => ({ default: () => null }));

import MyProfilePage from "./page";

const AVATAR_URL = "https://x.supabase.co/storage/v1/object/public/user-avatars/u-1/avatar-1.webp";
const user = (over: Partial<User> = {}): User =>
  ({ id: "u-1", name: "山田 太郎", email: "taro@example.com", phone: "090", role: "user", ...over }) as User;
const pick = (file: File) => fireEvent.change(screen.getByLabelText("写真を選ぶ"), { target: { files: [file] } });
const imageFile = () => new File([new Uint8Array(1000)], "me.png", { type: "image/png" });
const saveButton = () => screen.getByRole("button", { name: "変更を保存" });

beforeEach(() => {
  vi.clearAllMocks();
  currentUser = user();
  authLoading = false;
  canDecodeImage.mockResolvedValue(true);
  uploadAccountAvatar.mockResolvedValue({ url: AVATAR_URL, path: "u-1/avatar-1.webp" });
  updateProfile.mockResolvedValue(true);
  URL.createObjectURL = vi.fn(() => "blob:preview");
  URL.revokeObjectURL = vi.fn();
});

describe("MyProfilePage の写真", () => {
  it("選んだ写真は Storage に上げ、data URL ではなく公開 URL だけを保存する", async () => {
    render(<MyProfilePage />);
    pick(imageFile());
    await waitFor(() => expect(saveButton()).toBeEnabled());
    expect(uploadAccountAvatar).not.toHaveBeenCalled(); // 選んだだけでは上げない

    fireEvent.click(saveButton());

    await waitFor(() => expect(keepOnlyAvatar).toHaveBeenCalledWith("u-1", "u-1/avatar-1.webp"));
    expect(updateProfile).toHaveBeenCalledWith({ name: "山田 太郎", email: "taro@example.com", phone: "090", avatarUrl: AVATAR_URL });
    expect(discardAvatar).not.toHaveBeenCalled();
    expect(await screen.findByText("保存しました。")).toBeInTheDocument();
  });

  it("プロフィールの保存に失敗したら、上げた写真を消して失敗を伝える", async () => {
    updateProfile.mockResolvedValue(false);
    render(<MyProfilePage />);
    pick(imageFile());
    await waitFor(() => expect(saveButton()).toBeEnabled());
    fireEvent.click(saveButton());

    expect(await screen.findByRole("alert")).toHaveTextContent("保存できませんでした");
    expect(discardAvatar).toHaveBeenCalledWith("u-1/avatar-1.webp");
    expect(keepOnlyAvatar).not.toHaveBeenCalled();
    expect(screen.queryByText("保存しました。")).not.toBeInTheDocument();
  });

  it("写真を削除して保存すると、URL を空にしてから Storage の写真を消す", async () => {
    currentUser = user({ avatarUrl: AVATAR_URL });
    render(<MyProfilePage />);
    fireEvent.click(screen.getByRole("button", { name: "画像を削除" }));
    fireEvent.click(saveButton());

    await waitFor(() => expect(deleteAccountAvatars).toHaveBeenCalledWith("u-1"));
    expect(updateProfile).toHaveBeenCalledWith(expect.objectContaining({ avatarUrl: "" }));
  });

  it("画像として読めないファイルは選べない", async () => {
    canDecodeImage.mockResolvedValue(false);
    render(<MyProfilePage />);
    pick(imageFile());

    expect(await screen.findByText("この形式の写真は読み込めませんでした。")).toBeInTheDocument();
    expect(saveButton()).toBeDisabled();
  });
});

describe("MyProfilePage のログイン状態とメールアドレス", () => {
  it("ログイン状態を確かめている間は「ログインが必要です」を出さない", () => {
    currentUser = null;
    authLoading = true;
    render(<MyProfilePage />);

    expect(screen.queryByText(/ログインが必要です/)).not.toBeInTheDocument();
  });

  it("メールアドレスを変えて保存すると、確認メールの案内を出す", async () => {
    render(<MyProfilePage />);
    fireEvent.change(screen.getByLabelText("メールアドレス"), { target: { value: "new@example.com" } });
    fireEvent.click(saveButton());

    expect(await screen.findByRole("status")).toHaveTextContent("new@example.com に確認のメールを送りました");
    expect(updateProfile).toHaveBeenCalledWith(expect.objectContaining({ email: "new@example.com" }));
    expect(screen.getByLabelText("メールアドレス")).toHaveValue("taro@example.com");
  });
});
