import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import NearbyExplorePanel, { type NearbyAreaShop } from './NearbyExplorePanel';
import { LocaleProvider } from '@/lib/i18n/LocaleContext';

vi.mock('framer-motion', async (importOriginal) => ({
  ...await importOriginal<typeof import('framer-motion')>(),
  useReducedMotion: () => true,
}));

const areaShops: NearbyAreaShop[] = [
  { shopId: 1, name: '松の農園', category: '食材' },
  { shopId: 2, name: '梅の苗', category: '植物' },
  { shopId: 3, name: '竹のかご', category: '雑貨' },
  { shopId: 4, name: '木の小物', category: '雑貨' },
];
const genres = [
  { category: '食材', count: 1, shopIds: [1] },
  { category: '植物', count: 1, shopIds: [2] },
  { category: '雑貨', count: 2, shopIds: [3, 4] },
];
const summary = { totalCount: 4, chomeLabels: ['一丁目'], genres, shopIds: [1, 2, 3, 4] };

it('最初はカテゴリだけを表示し、選ぶとそのカテゴリのお店だけを表示する', () => {
  const onGenreFilter = vi.fn();
  const onSelectShop = vi.fn();
  const close = vi.fn();
  render(<NearbyExplorePanel summary={summary} areaShops={areaShops}
    onGenreFilter={onGenreFilter} onSelectShop={onSelectShop} onClose={close} />);

  const dialog = screen.getByRole('dialog');
  const scrollArea = screen.getByRole('heading', { name: 'カテゴリからお店を探す' }).parentElement!;
  const chart = scrollArea.querySelector('circle')?.closest('svg');
  expect(chart).toBeTruthy();
  scrollArea.scrollTop = 36;
  vi.spyOn(dialog, 'getBoundingClientRect').mockReturnValue(DOMRect.fromRect({ height: 360 }));
  expect(screen.getByRole('heading', { name: 'カテゴリからお店を探す' })).toBeVisible();
  expect(screen.getByText('すべて', { exact: true }).parentElement).toHaveTextContent('すべて4店');
  expect(screen.queryByRole('button', { name: '竹のかご' })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: /雑貨\s*2店/ }));

  expect(screen.getByRole('heading', { name: /雑貨\s*2店/ })).toHaveFocus();
  expect(dialog).toHaveStyle({ height: '360px' });
  expect(screen.getByRole('list', { name: '雑貨のお店' }).parentElement).toBe(scrollArea);
  expect(scrollArea.querySelector('circle')?.closest('svg')).toBe(chart);
  expect(scrollArea.scrollTop).toBe(36);
  expect(onGenreFilter).toHaveBeenLastCalledWith('雑貨', [3, 4]);
  expect(screen.getByText('雑貨', { exact: true, selector: 'span' }).parentElement).toHaveTextContent('雑貨2店');
  expect(screen.queryByText('すべて', { exact: true })).toBeNull();
  expect(screen.queryByRole('button', { name: '閉じる' })).toBeNull();
  expect(screen.queryByRole('button', { name: '松の農園' })).toBeNull();
  expect(screen.getByRole('button', { name: '木の小物' })).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: '竹のかご' }));
  expect(onSelectShop).toHaveBeenCalledWith(3);

  scrollArea.scrollTop = 82;
  fireEvent.click(screen.getByRole('button', { name: 'カテゴリに戻る' }));
  expect(scrollArea.scrollTop).toBe(36);
  expect(screen.getByRole('button', { name: /雑貨\s*2店/ })).toHaveFocus();
  expect(onGenreFilter).toHaveBeenLastCalledWith(null, []);
  expect(dialog.style.height).toBe('');
  expect(screen.getByText('すべて', { exact: true }).parentElement).toHaveTextContent('すべて4店');
  expect(screen.queryByRole('button', { name: '竹のかご' })).toBeNull();
  expect(close).not.toHaveBeenCalled();
});

it('円弧からもお店一覧を開けて、選択中の弧を強調したまま切り替えられる', () => {
  const close = vi.fn();
  const onGenreFilter = vi.fn();
  const { container } = render(<NearbyExplorePanel summary={summary} areaShops={areaShops}
    onSelectShop={vi.fn()} onGenreFilter={onGenreFilter} onClose={close} />);
  fireEvent.click(container.querySelectorAll('circle')[1]);
  expect(screen.getByRole('button', { name: '梅の苗' })).toBeVisible();
  expect(container.querySelectorAll('circle')).toHaveLength(3);
  expect(container.querySelectorAll('circle')[1]).toHaveAttribute('stroke-width', '19');
  expect(container.querySelectorAll('circle')[0]).toHaveAttribute('stroke-opacity', '0.3');
  expect(screen.queryByRole('heading', { name: 'カテゴリからお店を探す' })).toBeNull();

  fireEvent.click(container.querySelectorAll('circle')[2]);
  expect(onGenreFilter).toHaveBeenLastCalledWith('雑貨', [3, 4]);
  expect(screen.getByRole('button', { name: '竹のかご' })).toBeVisible();
  expect(screen.queryByRole('button', { name: '梅の苗' })).toBeNull();
  expect(container.querySelectorAll('circle')[2]).toHaveAttribute('stroke-width', '19');
  expect(container.querySelectorAll('circle')[1]).toHaveAttribute('stroke-opacity', '0.3');

  fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
  expect(screen.getByRole('button', { name: /雑貨\s*2店/ })).toHaveFocus();
  expect([...container.querySelectorAll('circle')].every(segment => segment.getAttribute('stroke-opacity') === '1')).toBe(true);
  expect(close).not.toHaveBeenCalled();
  fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
  expect(close).toHaveBeenCalledOnce();
});

it('0店では空メッセージと閉じる操作を見せる', () => {
  render(<NearbyExplorePanel summary={{ ...summary, totalCount: 0, genres: [], shopIds: [] }}
    areaShops={[]} onSelectShop={vi.fn()} onClose={vi.fn()} />);
  expect(screen.getByText('この範囲にお店はありません。')).toBeVisible();
  expect(screen.queryByRole('heading', { name: 'カテゴリからお店を探す' })).toBeNull();
  expect(screen.getByRole('button', { name: '閉じる' })).toHaveFocus();
});

it('閉じたときに元のボタンが消えていたら、代わりの操作にフォーカスを戻す', () => {
  const fallback = vi.fn();
  function Shell({ show, hidden = false }: { show: boolean; hidden?: boolean }) {
    return <>
      <div aria-hidden={hidden}><button type="button" tabIndex={hidden ? -1 : 0}>このへんを開く</button></div>
      {show && <NearbyExplorePanel summary={summary} areaShops={areaShops}
        onSelectShop={vi.fn()} onClose={vi.fn()} onFocusFallback={fallback} />}
    </>;
  }
  const { rerender } = render(<Shell show={false} />);
  screen.getByRole('button', { name: 'このへんを開く' }).focus();
  rerender(<Shell show />);
  expect(screen.getByRole('button', { name: '閉じる' })).toHaveFocus();
  rerender(<Shell show={false} hidden />);
  expect(fallback).toHaveBeenCalledOnce();
});

it('英語では、見出し・案内文・丁目・ボタンが英語で出る', () => {
  render(
    <LocaleProvider locale="en">
      <NearbyExplorePanel summary={summary} areaShops={areaShops} onSelectShop={vi.fn()} onClose={vi.fn()} />
    </LocaleProvider>,
  );

  expect(screen.getByRole('heading', { name: 'Around Block 1' })).toBeVisible();
  expect(screen.getByRole('heading', { name: 'Find shops by category' })).toBeVisible();
  expect(screen.getByRole('button', { name: 'Close' })).toBeVisible();
  expect(screen.getByRole('button', { name: /2 shops/ })).toBeVisible();
  expect(screen.queryByText('丁目', { exact: false })).toBeNull();
});
