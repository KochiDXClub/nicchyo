import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import OdekakeGuidePanel from './OdekakeGuidePanel';
import type { OdekakeGuide } from '../hooks/useOdekakeGuide';

const action = () => {};
const nearest: OdekakeGuide['nearest'] = {
  spot: { id: 'test-spot', kind: 'restroom', name: 'テスト施設', description: '', lat: 33.561, lng: 133.53, accentColor: '' },
  route: null, score: 0, isOpen: null, reasons: [],
};
const baseGuide: OdekakeGuide = {
  active: true, kinds: ['restroom'],
  origin: null, inaccurateLocation: false, loadingWalkNetwork: false, recommendation: null, preview: null, canNavigateTo: () => false, outsideMarket: false, geoStatus: 'prompt', requestLocation: action,
  spots: [nearest.spot], visibleSpots: [nearest.spot], ranked: [nearest], nearest, selected: null,
  selectedId: null, select: action, selectForPreview: action, routes: [], navigating: false,
  navigationPauseReason: null, startNavigation: action, stopNavigation: action, arrived: false, progress: 0,
};

it('現在地の取得中もフォーカスを残し、失敗後はキーボードで再試行できる', () => {
  const requestLocation = vi.fn();
  const { rerender } = render(<OdekakeGuidePanel guide={{ ...baseGuide, requestLocation }} onOpenSpot={action} onClose={action} />);
  fireEvent.click(screen.getByRole('button', { name: '現在地から探す' }));
  expect(requestLocation).toHaveBeenCalledOnce();
  const message = screen.getByRole('status');
  expect(message).toHaveFocus();

  rerender(<OdekakeGuidePanel guide={{ ...baseGuide, geoStatus: 'error', requestLocation }} onOpenSpot={action} onClose={action} />);
  expect(message).toHaveFocus();
  fireEvent.click(screen.getByRole('button', { name: '現在地を取得し直す' }));
  expect(requestLocation).toHaveBeenCalledTimes(2);

  const origin = { type: 'geolocation' as const, point: { lat: 33.561, lng: 133.53 }, label: '現在地' };
  rerender(<OdekakeGuidePanel guide={{ ...baseGuide, origin, geoStatus: 'granted', requestLocation }} onOpenSpot={action} onClose={action} />);
  expect(screen.getByRole('button', { name: /テスト施設/ })).toHaveFocus();
});

it('お手洗いだけを表示し、場所確認・案内開始・閉じるを分ける', () => {
  const onOpenSpot = vi.fn();
  const onNavigateSpot = vi.fn();
  const onClose = vi.fn();
  const requestLocation = vi.fn();
  const rest = { ...nearest, spot: { ...nearest.spot, id: 'bench', name: '試験用のベンチ', kind: 'rest' as const } };
  render(<OdekakeGuidePanel
    guide={{ ...baseGuide, ranked: [rest, nearest], selected: rest, requestLocation }}
    onOpenSpot={onOpenSpot} onNavigateSpot={onNavigateSpot} onClose={onClose} />);

  expect(screen.queryByText('試験用のベンチ')).not.toBeInTheDocument();
  expect(screen.queryByRole('group', { name: '施設の種類' })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: /テスト施設.*詳しい場所/ }));
  expect(onOpenSpot).toHaveBeenCalledWith(nearest.spot);
  expect(requestLocation).not.toHaveBeenCalled();
  expect(onNavigateSpot).not.toHaveBeenCalled();
  expect(screen.queryByRole('button', { name: '現在地を追いながら案内' })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'お手洗いパネルを閉じる' }));
  expect(onClose).toHaveBeenCalledTimes(1);
});
