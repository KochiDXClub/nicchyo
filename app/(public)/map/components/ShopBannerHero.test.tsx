import { render, screen } from '@testing-library/react';
import { expect, it } from 'vitest';
import { LocaleProvider } from '@/lib/i18n/LocaleContext';
import { ShopBannerHero, resolveBannerTheme } from './ShopBannerHero';
import type { ShopProfile as Shop } from '../types/shopData';

const shop = { id: 1001, name: '松の農園', category: '食材', categoryEn: 'Produce', products: [] } as unknown as Shop;

function renderHero(locale: 'ja' | 'en') {
  render(
    <LocaleProvider locale={locale}>
      <ShopBannerHero shop={shop} bannerImage="" theme={resolveBannerTheme(null)} heroImageError onImageError={() => {}} mode="info" />
    </LocaleProvider>,
  );
}

it('日本語の画面では、英語名があってもカテゴリーは日本語名で出す', () => {
  renderHero('ja');
  expect(screen.getByText('食材')).toBeVisible();
  expect(screen.queryByText('Produce')).toBeNull();
});

it('英語の画面では、カテゴリーは英語名で出す', () => {
  renderHero('en');
  expect(screen.getByText('Produce')).toBeVisible();
});
