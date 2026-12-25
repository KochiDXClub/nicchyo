import React from 'react';
import { render, screen } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import { StatusBadge } from '../../../components/admin/StatusBadge';

// 管理画面の部品の統一（docs/ADMIN_UI.md）で、濃い塗り＋絵文字から状態トークンの札に変えた。
// 表の各行に置く札なので、読み上げの割り込み（role="status"）は付けない。
describe('StatusBadge', () => {
  it('良い状態は good の色で、ラベルだけを出す', () => {
    render(<StatusBadge status="active" />);
    const badge = screen.getByText('稼働中');
    expect(badge.textContent).toBe('稼働中');
    expect(badge).toHaveClass('bg-status-good-bg', 'text-status-good-fg');
    expect(badge).not.toHaveAttribute('role');
  });

  it('待ちの状態は warning の色', () => {
    render(<StatusBadge status="pending" />);
    expect(screen.getByText('承認待ち')).toHaveClass('text-status-warning-fg');
  });

  it('カスタムのラベルを使える', () => {
    render(<StatusBadge status="active" customLabel="カスタム稼働中" />);
    expect(screen.getByText('カスタム稼働中')).toBeInTheDocument();
  });

  it('すべての状態を表示できる', () => {
    const statuses: Array<"active" | "pending" | "suspended" | "rejected" | "approved" | "reported" | "published" | "flagged" | "hidden" | "deleted"> = [
      "active", "pending", "suspended", "rejected", "approved", "reported", "published", "flagged", "hidden", "deleted"
    ];
    statuses.forEach(status => {
      const { container, unmount } = render(<StatusBadge status={status} />);
      expect(container.textContent).not.toBe('');
      unmount();
    });
  });

  it('知らない状態でも落ちずに、そのまま出す', () => {
    // @ts-expect-error - deliberately testing runtime behavior with invalid input
    render(<StatusBadge status="unknown" />);
    expect(screen.getByText('unknown')).toHaveClass('text-nicchyo-ink/70');
  });
});
