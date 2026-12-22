import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import OdekakeSpotDetail from './OdekakeSpotDetail';
import type { MapSpot } from '@/lib/spots';

const spot: MapSpot = {
  id: 'facility:test', kind: 'restroom', name: '公衆お手洗い', lat: 33.56, lng: 133.53,
  description: '会場の西のはし・追手門のそば', notes: '西の入口から歩いてすぐです。',
  accentColor: '#0088bb', tags: ['多目的あり'], verified: false,
};
const action = () => {};
const options = { canStart: false, hasOrigin: true, outsideMarket: true, locationRequestLabel: '現在地を使う' };

it('お手洗いは場所の紹介文を省き、状態・設備の情報を案内ボタンの前に置く', () => {
  const onNavigate = vi.fn();
  const { rerender } = render(<OdekakeSpotDetail spot={spot} venueNote="日曜市の通り沿い" icon={<span />} guideDetail={options}
    onClose={action} onNavigate={onNavigate} />);
  const button = screen.getByRole('button', { name: 'ここへ案内' });
  expect(button).toBeDisabled();
  expect(screen.queryByText(spot.description)).not.toBeInTheDocument();
  expect(screen.queryByText(spot.notes!)).not.toBeInTheDocument();
  expect(screen.getByText('日曜市周辺での利用を想定した徒歩案内です。').compareDocumentPosition(button) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(screen.getByText('多目的あり').compareDocumentPosition(button) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(screen.getByText(/ピンはおおよその位置/)).toBeInTheDocument();
  rerender(<OdekakeSpotDetail spot={spot} venueNote="日曜市の通り沿い" icon={<span />}
    guideDetail={{ ...options, canStart: true, outsideMarket: false }} onClose={action} onNavigate={onNavigate} />);
  fireEvent.click(screen.getByRole('button', { name: 'ここへ案内' }));
  expect(onNavigate).toHaveBeenCalledOnce();
});

it('案内開始と他種別の施設の説明は従来どおり', () => {
  const onNavigate = vi.fn();
  render(<OdekakeSpotDetail spot={{ ...spot, kind: 'rest' }} venueNote="会場周辺" icon={<span />}
    guideDetail={{ ...options, canStart: true, outsideMarket: false }} onClose={action} onNavigate={onNavigate} />);
  expect(screen.getByText(spot.description)).toBeInTheDocument();
  expect(screen.getByText(spot.notes!)).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'ここへ案内' }));
  expect(onNavigate).toHaveBeenCalledOnce();
});
