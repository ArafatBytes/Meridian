import {
  bandCounts,
  greetingFor,
  guardianRows,
  guardianTitle,
  isBangla,
  plotBox,
  worstFlag,
  type GuardianState,
} from './dashboard';
import { DEFAULT_MAP_REGION } from '../../constants';
import type { RiskFlag } from '../../types/contracts/risk';

jest.mock('../../services/risk.service', () => ({ riskService: { getFlagsInRegion: jest.fn() } }));

const flag = (flagId: string, severityNow: number, lat = 23.8, lon = 90.4) =>
  ({ flagId, severityNow, lat, lon, mobilityStatement: `flag ${flagId}` }) as RiskFlag;

const guardian = (over: Partial<GuardianState> = {}): GuardianState => ({
  zones: null,
  zoneAlertsEnabled: false,
  voiceArmed: false,
  shakeEnabled: false,
  ...over,
});

describe('risk summary', () => {
  it('counts flags per band, worst band first, and drops empty bands', () => {
    const counts = bandCounts([flag('a', 80), flag('b', 35), flag('c', 31), flag('d', 5)]);
    expect(counts.map((c) => [c.label, c.count])).toEqual([
      ['Severe', 1],
      ['Moderate', 2],
      ['Low', 1],
    ]);
  });

  it('picks the most severe flag, and nothing when there are none', () => {
    expect(worstFlag([flag('a', 12), flag('b', 47.5), flag('c', 30)])?.flagId).toBe('b');
    expect(worstFlag([])).toBeUndefined();
  });
});

describe('plotBox', () => {
  it('keeps every flag and the crosshair inside the padded box', () => {
    const flags = [flag('a', 10, 23.73, 90.35), flag('b', 10, 23.86, 90.5)];
    const box = plotBox(flags);
    const points = [
      ...flags.map((f) => [box.x(f.lon), box.y(f.lat)]),
      [box.x(DEFAULT_MAP_REGION.longitude), box.y(DEFAULT_MAP_REGION.latitude)],
    ];
    for (const [x, y] of points) {
      expect(x).toBeGreaterThanOrEqual(10 - 1e-9);
      expect(x).toBeLessThanOrEqual(90 + 1e-9);
      expect(y).toBeGreaterThanOrEqual(10 - 1e-9);
      expect(y).toBeLessThanOrEqual(90 + 1e-9);
    }
  });

  it('puts north at the top', () => {
    const box = plotBox([flag('s', 10, 23.7, 90.4), flag('n', 10, 23.9, 90.4)]);
    expect(box.y(23.9)).toBeLessThan(box.y(23.7));
  });

  it('never divides by zero when there are no flags or all sit on one spot', () => {
    for (const flags of [[], [flag('a', 10, DEFAULT_MAP_REGION.latitude, DEFAULT_MAP_REGION.longitude)]]) {
      const box = plotBox(flags);
      expect(Number.isFinite(box.x(DEFAULT_MAP_REGION.longitude))).toBe(true);
      expect(Number.isFinite(box.y(DEFAULT_MAP_REGION.latitude))).toBe(true);
    }
  });
});

describe('guardian', () => {
  it('reports nothing armed when everything is off', () => {
    const rows = guardianRows(guardian());
    expect(rows.map((r) => r.on)).toEqual([false, false, false]);
    expect(guardianTitle(rows)).toBe('Nothing is armed');
  });

  it('warns when zone alerts are switched on but the OS is not monitoring', () => {
    const rows = guardianRows(guardian({ zoneAlertsEnabled: true, zones: { monitoring: false, regionCount: 0 } as any }));
    expect(rows[0]).toMatchObject({ on: false, warn: true, detail: 'Switched on, but not running' });
  });

  it('counts zones the OS is actually watching', () => {
    const rows = guardianRows(guardian({ zones: { monitoring: true, regionCount: 1 } as any }));
    expect(rows[0]).toMatchObject({ on: true, warn: false, detail: 'Watching 1 zone nearby' });
  });

  it('titles partial and full protection', () => {
    expect(guardianTitle(guardianRows(guardian({ voiceArmed: true })))).toBe('1 of 3 armed');
    expect(
      guardianTitle(
        guardianRows(guardian({ voiceArmed: true, shakeEnabled: true, zones: { monitoring: true, regionCount: 4 } as any })),
      ),
    ).toBe('Fully protected');
  });
});

describe('text helpers', () => {
  it('greets by the hour, with the small hours still evening', () => {
    expect([2, 9, 14, 20].map(greetingFor)).toEqual([
      'Good evening',
      'Good morning',
      'Good afternoon',
      'Good evening',
    ]);
  });

  it('spots Bangla headlines', () => {
    expect(isBangla('ঢাকায় কোন কোন রাস্তায় যানজট')).toBe(true);
    expect(isBangla('Traffic in Dhaka')).toBe(false);
  });
});
