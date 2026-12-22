import { formatDistance } from '@/lib/facilities/nearest';
import { translate } from '@/lib/i18n/translate';
import type { Locale } from '@/lib/i18n/config';
import type { RouteStep } from './types';

const ENGLISH_COMPASS = ['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest'];

/**
 * 徒歩案内の1ステップを、画面の言語の一文にする。
 * 日本語は経路を作ったときの文（lib/guide/steps.ts）をそのまま使う。
 */
export function describeRouteStep(step: RouteStep, locale: Locale): string {
  if (locale !== 'en') return step.instruction;
  const path = step.pathName ? translate(locale, step.pathName) : null;
  switch (step.kind) {
    case 'straight': {
      const direction = step.bearing === undefined ? '' : ` ${ENGLISH_COMPASS[Math.round(step.bearing / 45) % 8]}`;
      return `Walk${direction}${path ? ` along ${path}` : ''} for ${formatDistance(step.distanceMeters, locale)}`;
    }
    case 'turn-left':
    case 'turn-right':
      return `Turn ${step.kind === 'turn-left' ? 'left' : 'right'}${path ? ` onto ${path}` : ''}`;
    case 'arrive':
      return 'Arrive at your destination';
    case 'depart':
      return 'Start walking';
  }
}
