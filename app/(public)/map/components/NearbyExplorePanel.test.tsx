import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import NearbyExplorePanel, { type NearbyRecommendedShop } from './NearbyExplorePanel';

vi.mock("framer-motion", async (importOriginal) => ({
  ...await importOriginal<typeof import("framer-motion")>(),
  useReducedMotion: () => true,
}));

const areaShops: NearbyRecommendedShop[] = [
  { shopId: 1, name: '松の農園', category: '食材', reason: 'discovery' },
  { shopId: 2, name: '梅の苗', category: '植物', reason: 'discovery' },
  { shopId: 3, name: '竹のかご', category: '雑貨', reason: 'discovery' },
];
const genres = areaShops.map((shop) => ({ category: shop.category!, count: 1, shopIds: [shop.shopId] }));
const summary = { totalCount: 3, chomeLabels: ['一丁目'], genres, shopIds: [1, 2, 3] };

it('先頭は推薦順、残りは重複なく表示し、円と文字ボタンが同じ絞り込みを操作する', () => {
  const onGenreFilter = vi.fn();
  const { container } = render(<NearbyExplorePanel summary={summary} recommendations={[areaShops[1]]}
    areaShops={areaShops} onGenreFilter={onGenreFilter} onSelectShop={vi.fn()} onClose={vi.fn()} />);
  expect(screen.getByRole('button', { name: /梅の苗/ })).toBeVisible();
  expect(screen.queryByRole('button', { name: /松の農園/ })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: /もっと見る/ }));
  expect(screen.getByRole('button', { name: /松の農園/ })).toHaveFocus();
  expect(screen.getAllByRole('button', { name: /梅の苗/ })).toHaveLength(1);
  fireEvent.click(container.querySelectorAll('circle')[2]);
  expect(screen.getByRole('button', { name: /雑貨\s*1店/ })).toHaveAttribute('aria-pressed', 'true');
  expect(onGenreFilter).toHaveBeenLastCalledWith('雑貨', [3]);
  expect(screen.queryByRole('button', { name: /もっと見る/ })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: /雑貨\s*1店/ }));
  expect(screen.getByRole('button', { name: /すべて\s*3店/ })).toHaveAttribute('aria-pressed', 'true');
  expect(onGenreFilter).toHaveBeenLastCalledWith(null, []);
});

it.each([0, 1])('%i店で不要な展開ボタンを出さず、Escで閉じる', (count) => {
  const close = vi.fn();
  render(<NearbyExplorePanel summary={{ ...summary, totalCount: count, genres: genres.slice(0, count), shopIds: [1].slice(0, count) }}
    recommendations={[]} areaShops={areaShops.slice(0, count)} onSelectShop={vi.fn()} onClose={close} />);
  expect(screen.queryByRole('button', { name: /もっと見る/ })).toBeNull();
  expect(screen.getByRole('button', { name: '閉じる' })).toHaveFocus();
  fireEvent.keyDown(screen.getByRole('button', { name: '閉じる' }), { key: 'Escape' });
  expect(close).toHaveBeenCalledOnce();
});
