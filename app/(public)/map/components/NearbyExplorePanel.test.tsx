import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import NearbyExplorePanel, { type NearbyAreaShop } from './NearbyExplorePanel';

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

  expect(screen.getByRole('heading', { name: 'カテゴリからお店を探す' })).toBeVisible();
  expect(screen.queryByRole('button', { name: '竹のかご' })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: /雑貨\s*2店/ }));

  expect(screen.getByRole('heading', { name: /雑貨\s*2店/ })).toHaveFocus();
  expect(onGenreFilter).toHaveBeenLastCalledWith('雑貨', [3, 4]);
  expect(screen.queryByRole('button', { name: '閉じる' })).toBeNull();
  expect(screen.queryByRole('button', { name: '松の農園' })).toBeNull();
  expect(screen.getByRole('button', { name: '木の小物' })).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: '竹のかご' }));
  expect(onSelectShop).toHaveBeenCalledWith(3);

  fireEvent.click(screen.getByRole('button', { name: 'カテゴリに戻る' }));
  expect(screen.getByRole('button', { name: /雑貨\s*2店/ })).toHaveFocus();
  expect(onGenreFilter).toHaveBeenLastCalledWith(null, []);
  expect(screen.queryByRole('button', { name: '竹のかご' })).toBeNull();
  expect(close).not.toHaveBeenCalled();
});

it('円弧からも同じ一覧を開けて、Escで一段ずつ戻る', () => {
  const close = vi.fn();
  const { container } = render(<NearbyExplorePanel summary={summary} areaShops={areaShops}
    onSelectShop={vi.fn()} onClose={close} />);
  fireEvent.click(container.querySelectorAll('circle')[1]);
  expect(screen.getByRole('button', { name: '梅の苗' })).toBeVisible();
  expect(container.querySelectorAll('circle')).toHaveLength(0);
  fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
  expect(screen.getByRole('button', { name: /植物\s*1店/ })).toHaveFocus();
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
