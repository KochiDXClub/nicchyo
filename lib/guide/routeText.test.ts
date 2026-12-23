import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import enUi from '@/content/i18n/ui.en.json';
import walkData from './data/kochi-walk-network.json';
import { MARKET_PATH_NAME } from './paths';
import { describeRouteStep } from './routeText';
import { buildRouteSteps } from './steps';
import { getSpotKindMeta } from '@/lib/spots';

const west = { lat: 33.561, lng: 133.534 };
const corner = { lat: 33.561, lng: 133.538 };
const south = { lat: 33.56, lng: 133.538 };
const steps = buildRouteSteps(
  [{ from: west, to: corner, pathName: '追手筋' }, { from: corner, to: south, pathName: '帯屋町' }],
  { destinationName: '中央公園' },
);

describe('describeRouteStep', () => {
  it('英語では、向き・道の名前・距離を英語の一文にする', () => {
    expect(steps.map((step) => describeRouteStep(step, 'en'))).toEqual([
      'Start walking',
      expect.stringMatching(/^Walk east along Otesuji for about \d+ m$/),
      'Turn right onto Obiyamachi',
      expect.stringMatching(/^Walk south along Obiyamachi for about \d+ m$/),
      'Arrive at your destination',
    ]);
  });
  it('日本語では、経路を作ったときの文をそのまま使う', () => {
    expect(steps.map((step) => describeRouteStep(step, 'ja'))).toEqual(steps.map((step) => step.instruction));
  });
});

/** t(変数) で訳す文言は lib/i18n/translate.test.ts の検査に掛からないので、ここで確かめる */
describe('徒歩案内の英語の辞書', () => {
  const missing = (texts: string[]) => [...new Set(texts)].filter((text) => !(text in enUi));
  const japanese = (path: string, block: RegExp) =>
    [...(readFileSync(path, 'utf8').match(block)?.[0] ?? '').matchAll(/'([^']*[ぁ-んァ-ン一-龥][^']*)'/g)].map((match) => match[1]);

  it('道の名前がすべて英訳されている', () => {
    const names = (JSON.stringify(walkData).match(/"[^"]*[ぁ-んァ-ン一-龥][^"]*"/g) ?? []).map((name) => name.slice(1, -1));
    expect(names.length).toBeGreaterThan(10);
    expect(missing([...names, MARKET_PATH_NAME, '横道', '小道', '通り'])).toEqual([]);
  });
  it('位置情報の状態・案内を止めている理由・スポットの種類がすべて英訳されている', () => {
    const location = japanese('app/(public)/map/components/OdekakeGuidePanel.tsx', /const locationMessages[\s\S]*?\n};/);
    const paused = japanese('app/(public)/map/hooks/useOdekakeGuide.ts', /geoStatus === 'denied' \? [\s\S]*?;/);
    const kinds = [
      ...(['transit', 'landmark', 'restroom', 'rest', 'shop'] as const).map((kind) => getSpotKindMeta(kind).label),
    ];
    expect(location).toHaveLength(6);
    expect(paused).toHaveLength(5);
    expect(missing([...location, ...paused, ...kinds])).toEqual([]);
  });
});
