/**
 * 「ここへ案内」で、閉じた状態からそのまま案内が始まることを守るテスト（#639）
 *
 * 閉じている状態から案内を始めると、呼び出し側が URL を ?guide=menu にするため
 * query が null → { kinds: [] } に変わる。フックには「閉じて開き直したときは
 * 選択・案内中をリセットする」処理があり、素直に走ると直前に始めた案内が消えて
 * 「おでかけサポートが開いただけ」になってしまう。
 *
 * 一方で、/facilities から種類を変えて開き直したときのリセットは効いてほしい。
 * その両方をここで確かめる。
 */

import { describe, expect, it, vi, beforeEach } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import { useOdekakeGuide } from './useOdekakeGuide';
import type { Landmark } from '../types/landmark';
import type { GuideQuery } from '@/lib/guide/query';

vi.mock('@/lib/analytics/sendEvent', () => ({ sendEvent: vi.fn() }));

const LANDMARKS: Landmark[] = [
  {
    key: 'restroom-a',
    name: 'テストのお手洗い',
    description: '',
    url: '',
    lat: 33.5605,
    lng: 133.5311,
    widthPx: 40,
    heightPx: 40,
    showAtMinZoom: false,
    category: 'restroom',
  },
];

/** 現在地を許可済みで即座に返す geolocation を用意する */
function mockGeolocation() {
  const position = (success: PositionCallback) => {
    success({
      coords: { latitude: 33.56, longitude: 133.5311, accuracy: 5 },
    } as GeolocationPosition);
  };
  const watchPosition = vi.fn((success: PositionCallback) => { position(success); return 1; });
  const getCurrentPosition = vi.fn(position);
  Object.defineProperty(navigator, 'geolocation', {
    configurable: true,
    value: { watchPosition, clearWatch: vi.fn(), getCurrentPosition },
  });
  Object.defineProperty(navigator, 'permissions', {
    configurable: true,
    value: { query: vi.fn().mockResolvedValue({ state: 'granted', onchange: null }) },
  });
}

describe('useOdekakeGuide の「ここへ案内」', () => {
  beforeEach(() => {
    mockGeolocation();
  });

  it('閉じた状態から案内を始めて開いても、案内が消えない', async () => {
    const { result, rerender } = renderHook(
      ({ query }: { query: GuideQuery | null }) =>
        useOdekakeGuide({ query, landmarks: LANDMARKS, mapRoute: undefined }),
      { initialProps: { query: null as GuideQuery | null } }
    );

    // 閉じている状態で「ここへ案内」を押す
    const spot = { id: 'restroom-a', kind: 'restroom' as const, lat: 33.5605, lng: 133.5311, name: 'テストのお手洗い' };
    await act(async () => {
      result.current.startNavigation(spot as Parameters<typeof result.current.startNavigation>[0]);
    });

    // 呼び出し側が URL を ?guide=menu にする（= query が開いた状態に変わる）
    await act(async () => {
      rerender({ query: { kinds: [] } });
    });

    expect(result.current.selectedId).toBe('restroom-a');
  });

  it('種類を変えて開き直したときは、これまでどおりリセットされる', async () => {
    const { result, rerender } = renderHook(
      ({ query }: { query: GuideQuery | null }) =>
        useOdekakeGuide({ query, landmarks: LANDMARKS, mapRoute: undefined }),
      { initialProps: { query: { kinds: ['restroom'] } as GuideQuery | null } }
    );

    const spot = { id: 'restroom-a', kind: 'restroom' as const, lat: 33.5605, lng: 133.5311, name: 'テストのお手洗い' };
    await act(async () => {
      result.current.startNavigation(spot as Parameters<typeof result.current.startNavigation>[0]);
    });
    expect(result.current.selectedId).toBe('restroom-a');

    // /facilities から別の種類で開き直す
    await act(async () => {
      rerender({ query: { kinds: ['rest'] } });
    });

    expect(result.current.selectedId).toBeNull();
  });
});

it('許可は明示操作後だけ。候補と徒歩経路は最初に表示し、追跡は案内開始後だけ', async () => {
  mockGeolocation();
  vi.mocked(navigator.permissions.query).mockResolvedValue({
    state: 'prompt',
    onchange: null,
  } as PermissionStatus);
  const { result } = renderHook(() => useOdekakeGuide({
    query: { kinds: [] }, landmarks: LANDMARKS, mapRoute: undefined,
  }));
  await act(async () => {});
  expect(navigator.geolocation.watchPosition).not.toHaveBeenCalled();
  expect(result.current.geoStatus).toBe('prompt');
  expect(result.current.kinds).toEqual(['restroom']);
  expect(navigator.geolocation.getCurrentPosition).not.toHaveBeenCalled();
  act(() => result.current.requestLocation());
  expect(navigator.geolocation.getCurrentPosition).toHaveBeenCalledTimes(1);
  expect(navigator.geolocation.watchPosition).not.toHaveBeenCalled();
  await act(async () => {});
  await waitFor(() => expect(result.current.loadingWalkNetwork).toBe(false));
  const entry = result.current.recommendation!;
  expect(entry?.spot.landmarkKey).toBe('restroom-a');
  expect(result.current.routes).toHaveLength(1);
  expect(result.current.navigating).toBe(false);
  act(() => result.current.startNavigation(entry.spot));
  expect(result.current.navigating).toBe(true);
  expect(navigator.geolocation.watchPosition).toHaveBeenCalledTimes(1);
  act(() => result.current.stopNavigation());
  expect(navigator.geolocation.clearWatch).toHaveBeenCalled();
  expect(result.current.navigating).toBe(false);
});

it('遠方では候補の徒歩経路を計算せず、お手洗いのピンは残す', async () => {
  mockGeolocation();
  vi.mocked(navigator.geolocation.getCurrentPosition).mockImplementation((success) => {
    success({ coords: { latitude: 33.76, longitude: 133.5311, accuracy: 5 } } as GeolocationPosition);
    return 1;
  });
  const { result } = renderHook(() => useOdekakeGuide({
    query: { kinds: [] }, landmarks: LANDMARKS, mapRoute: undefined,
  }));
  await act(async () => {});
  expect(result.current.outsideMarket).toBe(true);
  expect(result.current.nearest?.route).toBeNull();
  expect(result.current.visibleSpots).toHaveLength(1);
  expect(result.current.routes).toEqual([]);
  act(() => result.current.startNavigation(result.current.nearest!.spot));
  expect(result.current.navigating).toBe(false);
  expect(navigator.geolocation.watchPosition).not.toHaveBeenCalled();
});

it.each(['unsupported', 'query-rejected', 'denied'] as const)(
  '深いリンクでは許可状態 %s のとき自動測位しない',
  async (permission) => {
    mockGeolocation();
    if (permission === 'unsupported') {
      Object.defineProperty(navigator, 'permissions', { configurable: true, value: undefined });
    } else if (permission === 'query-rejected') {
      vi.mocked(navigator.permissions.query).mockRejectedValue(new Error('permissions unavailable'));
    } else {
      vi.mocked(navigator.permissions.query).mockResolvedValue({ state: 'denied', onchange: null } as PermissionStatus);
    }
    const { result } = renderHook(() => useOdekakeGuide({
      query: { kinds: ['restroom'] }, landmarks: LANDMARKS, mapRoute: undefined,
    }));
    await act(async () => {});
    expect(navigator.geolocation.watchPosition).not.toHaveBeenCalled();
    expect(result.current.geoStatus).toBe(permission === 'denied' ? 'denied' : 'prompt');
    expect(result.current.kinds).toEqual(['restroom']);
    if (permission !== 'denied') {
      act(() => result.current.requestLocation());
      expect(navigator.geolocation.getCurrentPosition).toHaveBeenCalledTimes(1);
      expect(navigator.geolocation.watchPosition).not.toHaveBeenCalled();
    }
  }
);

it('精度の低い位置からは徒歩経路を出さず、案内も開始しない', async () => {
  mockGeolocation();
  vi.mocked(navigator.geolocation.getCurrentPosition).mockImplementation((success) => {
    success({ coords: { latitude: 33.56, longitude: 133.5311, accuracy: 500 } } as GeolocationPosition);
  });
  const { result } = renderHook(() => useOdekakeGuide({
    query: { kinds: ['restroom'] }, landmarks: LANDMARKS, mapRoute: undefined,
  }));
  await waitFor(() => expect(result.current.inaccurateLocation).toBe(true));
  expect(result.current.recommendation).toBeNull();
  expect(result.current.visibleSpots).toHaveLength(1);
  act(() => result.current.startNavigation(result.current.nearest!.spot));
  expect(result.current.navigating).toBe(false);
  expect(navigator.geolocation.watchPosition).not.toHaveBeenCalled();
});

it('地図の個別ピンから開いたときも測位許可を自動では求めない', async () => {
  mockGeolocation();
  vi.mocked(navigator.permissions.query).mockResolvedValue({ state: 'prompt', onchange: null } as PermissionStatus);
  const { result, rerender } = renderHook(({ query }: { query: GuideQuery | null }) =>
    useOdekakeGuide({ query, landmarks: LANDMARKS, mapRoute: undefined }), { initialProps: { query: null as GuideQuery | null } });
  await act(async () => {
    result.current.selectForPreview({ id: 'landmark:restroom-a' } as Parameters<typeof result.current.selectForPreview>[0]);
    rerender({ query: { kinds: [] } });
  });
  expect(result.current.selectedId).toBe('landmark:restroom-a');
  expect(result.current.geoStatus).toBe('prompt');
  expect(navigator.geolocation.getCurrentPosition).not.toHaveBeenCalled();
  expect(result.current.routes).toEqual([]);
});

it('お手洗い以外の案内を止めると、お手洗いの候補と徒歩ルートに戻る', async () => {
  mockGeolocation();
  const { result } = renderHook(() => useOdekakeGuide({
    query: { kinds: [] }, landmarks: LANDMARKS, mapRoute: undefined,
  }));
  await waitFor(() => expect(result.current.preview?.route).toBeTruthy());
  const shop = { id: 'shop:1001', kind: 'shop' as const, lat: 33.5605, lng: 133.5311, name: '試験店舗', description: '', accentColor: '#333' };
  act(() => result.current.startNavigation(shop));
  expect(result.current.navigating).toBe(true);
  expect(result.current.selectedId).toBe(shop.id);
  act(() => result.current.stopNavigation());
  expect(result.current.navigating).toBe(false);
  expect(result.current.selectedId).toBeNull();
  expect(result.current.preview?.spot.landmarkKey).toBe('restroom-a');
  expect(result.current.routes).toHaveLength(1);
});

it('案内中の細かな精度の変化では経路を維持し、精度不足・遠方は一時停止から復帰する', async () => {
  mockGeolocation();
  let updatePosition: PositionCallback = () => { throw new Error('watchPosition has not started'); };
  vi.mocked(navigator.geolocation.watchPosition).mockImplementation((success) => {
    updatePosition = success;
    return 42;
  });
  const { result } = renderHook(() => useOdekakeGuide({
    query: { kinds: [] }, landmarks: LANDMARKS, mapRoute: undefined,
  }));
  await waitFor(() => expect(result.current.preview?.route).toBeTruthy());
  act(() => result.current.startNavigation(result.current.preview!.spot));
  const initialOrigin = result.current.origin;
  const initialRoute = result.current.routes;
  const emit = (latitude: number, accuracy: number) => act(() => updatePosition({
    coords: { latitude, longitude: 133.5311, accuracy },
  } as GeolocationPosition));
  emit(33.56001, 5.3);
  expect(result.current.origin).toBe(initialOrigin);
  expect(result.current.routes).toBe(initialRoute);

  emit(33.56001, 100);
  expect(result.current.navigationPauseReason).toContain('現在地を正確に確認できるまで');
  expect(result.current.navigating).toBe(true);
  expect(result.current.arrived).toBe(false);
  expect(result.current.routes).toEqual([]);
  expect(navigator.geolocation.clearWatch).not.toHaveBeenCalled();

  emit(33.76, 5);
  expect(result.current.navigationPauseReason).toContain('日曜市の周辺から離れた');
  expect(result.current.routes).toEqual([]);
  emit(33.56002, 5.6);
  expect(result.current.navigationPauseReason).toBeNull();
  expect(result.current.routes).toHaveLength(1);
  expect(navigator.geolocation.watchPosition).toHaveBeenCalledOnce();
  act(() => result.current.stopNavigation());
  expect(navigator.geolocation.clearWatch).toHaveBeenCalledWith(42);
});
