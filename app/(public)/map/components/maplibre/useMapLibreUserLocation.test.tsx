import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useMapLibreUserLocation } from './useMapLibreUserLocation';

const controls = vi.hoisted(() => ({ trigger: vi.fn() }));

vi.mock('./smoothGeolocateControl', () => ({
  SmoothGeolocateControl: class {
    on = vi.fn();
    off = vi.fn();
    trigger = controls.trigger;
  },
}));

vi.mock('../../hooks/useLocationPermissionGate', () => ({
  useLocationPermissionGate: () => true,
}));

vi.mock('@/lib/analytics/locationPermissionCount', () => ({
  createLocationChoiceReporter: () => ({ readPriorState: vi.fn() }),
}));

function fixture(ready: boolean) {
  const container = document.createElement('div');
  const button = document.createElement('button');
  button.className = 'maplibregl-ctrl-geolocate';
  button.disabled = !ready;
  container.append(button);
  const map = {
    addControl: vi.fn(),
    removeControl: vi.fn(),
    hasControl: () => true,
    getContainer: () => container,
  } as unknown as Parameters<typeof useMapLibreUserLocation>[0]['map'];
  return { map, button };
}

describe('ガイドを開いたときの地図側の測位', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    controls.trigger.mockClear();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('直接開いたガイドでは地図から許可を求めず、現在地ボタンは押せる', () => {
    const { map } = fixture(true);
    const { result } = renderHook(() => useMapLibreUserLocation({
      map, zoomOffset: 0, suppressAutomaticLocation: true,
    }));
    expect(controls.trigger).not.toHaveBeenCalled();
    act(() => result.current.toggleTracking());
    expect(controls.trigger).toHaveBeenCalledTimes(1);
  });

  it('地図側が準備待ちの途中でガイドを開いても、その後に勝手に測位しない', () => {
    const { map, button } = fixture(false);
    const { rerender } = renderHook(
      ({ guard }) => useMapLibreUserLocation({ map, zoomOffset: 0, suppressAutomaticLocation: guard }),
      { initialProps: { guard: false } },
    );
    rerender({ guard: true });
    button.disabled = false;
    act(() => vi.advanceTimersByTime(100));
    expect(controls.trigger).not.toHaveBeenCalled();
    rerender({ guard: false });
    expect(controls.trigger).toHaveBeenCalledTimes(1);
  });
});
