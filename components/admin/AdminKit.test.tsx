import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { vi } from "vitest";
import {
  AdminButton,
  AdminCheckbox,
  AdminField,
  AdminInput,
  AdminNotice,
  AdminPage,
  AdminPanel,
  AdminSection,
  AdminSelect,
  AdminTabs,
  StatusBadge,
} from "./index";

let currentPathname = "/admin/reports";

vi.mock("next/navigation", () => ({
  usePathname: () => currentPathname,
  useRouter: () => ({ push: vi.fn() }),
}));

vi.mock("@/lib/hooks/useAdminInboxCounts", () => ({
  useAdminInboxCounts: () => ({ total: 0, counts: {} }),
}));

vi.mock("@/lib/auth/AuthContext", () => ({
  useAuth: () => ({
    user: { name: "高知太郎", role: "admin" },
    logout: vi.fn(),
    permissions: { isAdmin: true, isModerator: true, canModerateContent: true },
  }),
}));

describe("管理画面の画面部品（docs/ADMIN_UI.md）", () => {
  describe("AdminPage", () => {
    it("小さな見出しと説明を、ナビの定義（adminNav）から引く", () => {
      currentPathname = "/admin/shops/12";
      render(
        <AdminPage title="店舗の詳細">
          <p>中身</p>
        </AdminPage>
      );
      const heading = screen.getByRole("heading", { level: 1, name: "店舗の詳細" });
      expect(heading.previousElementSibling).toHaveTextContent("データ管理");
      expect(screen.getByText("店舗情報の確認と編集を行う")).toBeInTheDocument();
      expect(screen.getByText("中身")).toBeInTheDocument();
    });

    it("渡した説明はナビの説明より優先する", () => {
      currentPathname = "/admin/dashboard";
      render(
        <AdminPage title="ダッシュボード" description="今日の対応状況です。" eyebrow="ホーム">
          <p>中身</p>
        </AdminPage>
      );
      expect(screen.getByText("今日の対応状況です。")).toBeInTheDocument();
      expect(screen.queryByText("未対応の件数と今週の状況をまとめて確認する")).not.toBeInTheDocument();
    });
  });

  describe("AdminButton", () => {
    it("送信中は押しても動かず、フォーカスは残る（disabled にしない）", () => {
      const onClick = vi.fn();
      render(
        <AdminButton variant="primary" loading loadingText="保存中…" onClick={onClick}>
          保存する
        </AdminButton>
      );
      const button = screen.getByRole("button", { name: "保存中…" });
      expect(button).not.toBeDisabled();
      expect(button).toHaveAttribute("aria-disabled", "true");
      expect(button).toHaveAttribute("aria-busy", "true");
      fireEvent.click(button);
      expect(onClick).not.toHaveBeenCalled();
    });

    it("既定は type=button（フォームの中で意図せず送信しない）で、高さは指で押せる大きさ", () => {
      render(<AdminButton size="sm">あとで</AdminButton>);
      const button = screen.getByRole("button", { name: "あとで" });
      expect(button).toHaveAttribute("type", "button");
      expect(button.className).toContain("min-h-tap");
    });
  });

  describe("AdminField", () => {
    it("見出し・補足・エラーを入力欄につなぐ", () => {
      render(
        <AdminField label="店名" hint="看板の表記どおりに" error="店名を入れてください" required>
          <AdminInput value="" onChange={() => {}} />
        </AdminField>
      );
      const input = screen.getByLabelText(/店名/);
      expect(input).toHaveAttribute("aria-invalid", "true");
      expect(input).toBeRequired();
      expect(input).toHaveAccessibleDescription("看板の表記どおりに 店名を入れてください");
    });

    it("セレクトも同じようにつながる", () => {
      render(
        <AdminField label="状態">
          <AdminSelect value="open" onChange={() => {}}>
            <option value="open">未対応</option>
          </AdminSelect>
        </AdminField>
      );
      expect(screen.getByLabelText("状態").tagName).toBe("SELECT");
    });

    it("チェックボックスは行ごと押せて、補足が説明になる", () => {
      const onChange = vi.fn();
      render(<AdminCheckbox label="公開する" hint="地図に表示されます" onChange={onChange} />);
      const box = screen.getByRole("checkbox", { name: "公開する" });
      expect(box).toHaveAccessibleDescription("地図に表示されます");
      fireEvent.click(screen.getByText("公開する"));
      expect(onChange).toHaveBeenCalled();
    });
  });

  describe("AdminNotice", () => {
    it("開いたときからある補足は読み上げの対象にしない", () => {
      render(<AdminNotice tone="warning">未設定です</AdminNotice>);
      expect(screen.queryByRole("status")).not.toBeInTheDocument();
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    });

    it("操作の結果は announce で知らせる（失敗は割り込む）", () => {
      const { rerender } = render(
        <AdminNotice tone="critical" announce="assertive">
          保存できませんでした
        </AdminNotice>
      );
      expect(screen.getByRole("alert")).toHaveTextContent("保存できませんでした");
      rerender(
        <AdminNotice tone="success" announce="polite">
          保存しました
        </AdminNotice>
      );
      expect(screen.getByRole("status")).toHaveTextContent("保存しました");
    });
  });

  describe("AdminSection / AdminPanel", () => {
    it("まとまりの見出しで section に名前が付く", () => {
      render(
        <AdminSection title="最近の動き">
          <p>a</p>
        </AdminSection>
      );
      expect(screen.getByRole("region", { name: "最近の動き" })).toBeInTheDocument();
    });

    it("パネルは見出しの段を選べ、下端に操作を置ける", () => {
      render(
        <AdminPanel title="公開設定" headingLevel={3} footer={<AdminButton>保存</AdminButton>}>
          <p>中身</p>
        </AdminPanel>
      );
      expect(screen.getByRole("heading", { level: 3, name: "公開設定" })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "保存" })).toBeInTheDocument();
    });
  });

  describe("見出しの段と幅", () => {
    it("AdminSection の中のパネルは自動で h3 になる", () => {
      render(
        <AdminSection title="公開設定">
          <AdminPanel title="地図">
            <p>a</p>
          </AdminPanel>
        </AdminSection>
      );
      expect(screen.getByRole("heading", { level: 2, name: "公開設定" })).toBeInTheDocument();
      expect(screen.getByRole("heading", { level: 3, name: "地図" })).toBeInTheDocument();
    });

    it("AdminPage の中のタブは本文と同じ幅にそろう", () => {
      currentPathname = "/admin/settings";
      render(
        <AdminPage
          title="設定"
          width="form"
          tabs={<AdminTabs tabs={[{ key: "a", label: "一般" }]} value="a" onChange={() => {}} />}
        >
          <p>中身</p>
        </AdminPage>
      );
      expect(screen.getByRole("tablist").className).toContain("max-w-3xl");
    });
  });

  describe("AdminTabs", () => {
    it("左右の矢印でタブを移り、Tab キーは選ばれたタブにだけ止まる", () => {
      const onChange = vi.fn();
      render(
        <AdminTabs
          tabs={[
            { key: "a", label: "一般" },
            { key: "b", label: "公開" },
          ]}
          value="a"
          onChange={onChange}
        />
      );
      const first = screen.getByRole("tab", { name: "一般" });
      expect(first).toHaveAttribute("tabindex", "0");
      expect(screen.getByRole("tab", { name: "公開" })).toHaveAttribute("tabindex", "-1");
      fireEvent.keyDown(first, { key: "ArrowRight" });
      expect(onChange).toHaveBeenCalledWith("b");
      expect(screen.getByRole("tab", { name: "公開" })).toHaveFocus();
    });
  });

  describe("StatusBadge", () => {
    it("良否の3段の色で、絵文字を付けずに出す", () => {
      render(<StatusBadge status="suspended" />);
      const badge = screen.getByText("停止中");
      expect(badge.className).toContain("text-status-critical-fg");
      expect(badge.textContent).toBe("停止中");
    });
  });
});
