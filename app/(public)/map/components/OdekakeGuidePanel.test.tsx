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
  active: true, kinds: ['restroom'], selectKind: action,
  origin: null, outsideMarket: false, geoStatus: 'prompt', requestLocation: action,
  spots: [nearest.spot], visibleSpots: [nearest.spot], ranked: [nearest], nearest, selected: null,
  selectedId: null, select: action, routes: [], navigating: false,
  startNavigation: action, stopNavigation: action, arrived: false, progress: 0,
};

it('現在地の取得中もフォーカスを残し、失敗後はキーボードで再試行できる', () => {
  const requestLocation = vi.fn();
  const { rerender } = render(<OdekakeGuidePanel guide={{ ...baseGuide, requestLocation }} onOpenSpot={action} />);
  fireEvent.click(screen.getByRole('button', { name: '現在地を使う' }));
  expect(requestLocation).toHaveBeenCalledOnce();
  const message = screen.getByRole('status');
  expect(message).toHaveFocus();

  rerender(<OdekakeGuidePanel guide={{ ...baseGuide, geoStatus: 'error', requestLocation }} onOpenSpot={action} />);
  expect(message).toHaveFocus();
  fireEvent.click(screen.getByRole('button', { name: '現在地を取得し直す' }));
  expect(requestLocation).toHaveBeenCalledTimes(2);

  const origin = { type: 'geolocation' as const, point: { lat: 33.561, lng: 133.53 }, label: '現在地' };
  rerender(<OdekakeGuidePanel guide={{ ...baseGuide, origin, geoStatus: 'granted', requestLocation }} onOpenSpot={action} />);
  expect(screen.getByRole('button', { name: /テスト施設/ })).toHaveFocus();
});
